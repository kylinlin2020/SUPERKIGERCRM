import CrmProvider from '../../../server/providers/crm/index.js';
import { notificationServiceToken } from '@nocobase/app-plugin-notification/server';
import { toText } from '../../../server/providers/crm/schema.js';
import { describe, expect, it, vi } from 'vitest';
import { ServiceContainer } from '@nocobase/service-provider';
import { CrmService } from '../../../server/providers/crm/service.js';
import { crmToken } from '../../../server/providers/crm/index.js';
import type { Application } from '@nocobase/app-server/application';
import { noticesOf } from '../../../server/providers/crm/notices.js';
import {
  actor,
  authorization,
  database,
  sentAbout,
  sentMessages,
  service,
  startCrmServer,
} from '../../helpers/crm-server.js';

startCrmServer();

describe('CRM API security and domain rules', () => {
  it('sends each message once through notify(), to whoever may still read its record', async () => {
    const lead = await service.save(actor('rep'), 'leads', {
      name: '提醒测试',
      company: '提醒公司',
    });
    const meeting = await service.save(actor('rep'), 'tasks', {
      name: '即将开始的会议',
      leadId: lead.id,
      dueAt: new Date(Date.now() + 60000).toISOString(),
    });
    // The Notification plugin: notify() sends, a key it has seen is known.
    const sent = new Set<string>();
    const notify = vi.fn(
      (_kind: string, input: { idempotencyKey?: string }) => {
        sent.add(toText(input.idempotencyKey));
        return Promise.resolve({ kind: _kind, skipped: [] });
      },
    );
    const getByIdempotencyKey = vi.fn((key: string) =>
      Promise.resolve(sent.has(key) ? { notificationId: key } : undefined),
    );
    const container = new ServiceContainer();
    // The pass reminds through this service, which sends through the
    // provider as the application's does.
    const reminding = new CrmService(database, authorization);
    container.instance(crmToken, reminding);
    container.instance(notificationServiceToken, {
      notify,
      getByIdempotencyKey,
    } as unknown as ReturnType<
      typeof container.resolve<typeof notificationServiceToken>
    >);
    const provider = new CrmProvider({
      container,
      publicBasePath: '/test',
    } as Application);
    reminding.deliver = (message) => provider.deliver(message);
    const scan = Reflect.get(provider, 'scan') as () => Promise<void>;
    await scan.call(provider);
    const reminders = notify.mock.calls.filter(
      ([kind]) => kind === 'crm.task-starting',
    );
    expect(reminders).toHaveLength(1);
    expect(reminders[0]![1]).toEqual({
      to: ['rep'],
      // The kind renders it in the recipient's language.
      data: { entity: 'tasks', name: '即将开始的会议' },
      // A route without the deployment prefix, which the router adds.
      target: { type: 'route', path: `/tasks/${toText(meeting.id)}` },
      source: { type: 'crm.tasks', referenceId: meeting.id },
      idempotencyKey: `crm:task:${toText(meeting.id)}:${toText(meeting.dueAt)}:rep`,
    });
    // The next pass sees the same reminder and sends nothing more.
    const count = notify.mock.calls.length;
    await scan.call(provider);
    expect(notify).toHaveBeenCalledTimes(count);
    // Someone who may not read the record is told nothing.
    expect(
      await provider.deliver({
        entity: 'leads',
        recordId: toText(lead.id),
        recipientId: 'outsider',
        event: 'assigned',
        key: 'unpermitted-recipient',
      }),
    ).toBe(false);
    expect(notify).toHaveBeenCalledTimes(count);
  });
});

describe("a record's timeline and its tasks", () => {
  it('tells when a task is planned, done or moved, to who may see it', async () => {
    const lead = await service.save(actor('rep'), 'leads', {
      name: '动态里的活动',
      source: 'website',
    });
    const start = '2026-10-05T02:00:00.000Z';
    const call = await service.save(actor('rep'), 'tasks', {
      name: '需求摸底电话',
      status: 'open',
      dueAt: start,
      leadId: lead.id,
    });
    // Moved, described and renamed (which the lead does not hear of), then
    // done.
    await service.save(
      actor('rep'),
      'tasks',
      {
        dueAt: '2026-10-06T02:00:00.000Z',
      },
      toText(call.id),
    );
    await service.save(
      actor('rep'),
      'tasks',
      { description: '准备案例' },
      toText(call.id),
    );
    await service.save(
      actor('rep'),
      'tasks',
      { name: '需求摸底电话（二）', description: '准备两个案例' },
      toText(call.id),
    );
    await service.save(
      actor('rep'),
      'tasks',
      { status: 'completed', result: '下周给方案' },
      toText(call.id),
    );
    const feed = (await service.historyOf(actor('rep'), 'leads', lead.id)).data;
    const told = feed
      .filter((entry) => entry.entity === 'tasks')
      .map((entry) => [entry.action, entry.toValue ?? null]);
    expect(told).toEqual([
      ['status', 'completed'],
      ['updated', null],
      ['created', null],
    ]);
    const moved = feed.find(
      (entry) =>
        entry.entity === 'tasks' &&
        entry.action === 'updated' &&
        'dueAt' in (entry.changes as object),
    );
    expect(moved).toMatchObject({
      changes: { dueAt: '2026-10-06T02:00:00.000Z' },
      previous: { dueAt: start },
      task: {
        name: '需求摸底电话（二）',
        status: 'completed',
        result: '下周给方案',
      },
    });
    // The lead's own entries stay, and the count covers both.
    expect(feed.some((entry) => entry.entity === 'leads')).toBe(true);
    // Someone who may read the lead but not the task hears nothing of
    // it.
    const hidden = await service.save(actor('manager'), 'tasks', {
      name: '经理自己的会议',
      status: 'open',
      ownerId: 'manager',
      dueAt: start,
      leadId: lead.id,
    });
    const reps = (await service.historyOf(actor('rep'), 'leads', lead.id)).data;
    const managers = (
      await service.historyOf(actor('manager'), 'leads', lead.id)
    ).data;
    expect(managers.some((e) => e.recordId === hidden.id)).toBe(true);
    const repSees = (
      await service.list(actor('rep'), 'tasks', { leadId: lead.id })
    ).data.some((a) => a.id === hidden.id);
    expect(reps.some((e) => e.recordId === hidden.id)).toBe(repSees);
    // The task's own history is its own entries, as before.
    const own = (
      await service.historyOf(actor('rep'), 'tasks', toText(call.id))
    ).data;
    expect(own.map((entry) => entry.action)).toEqual([
      'status',
      'updated',
      'updated',
      'updated',
      'created',
    ]);
    expect(own.every((entry) => !('task' in entry))).toBe(true);
    // Handed to another owner, it is told with the owner alone.
    await service.save(
      actor('admin'),
      'tasks',
      { ownerId: 'manager', description: '经理接手' },
      toText(call.id),
    );
    expect(
      (await service.historyOf(actor('admin'), 'leads', lead.id)).data[0],
    ).toMatchObject({
      entity: 'tasks',
      action: 'updated',
      changes: { ownerId: 'manager' },
      previous: { ownerId: 'rep' },
    });
    // Deleted, it is told on the lead by name.
    await service.remove(actor('admin'), 'tasks', toText(call.id));
    expect(
      (await service.historyOf(actor('rep'), 'leads', lead.id)).data[0],
    ).toMatchObject({
      entity: 'leads',
      action: 'taskDeleted',
      actorId: 'admin',
      changes: {
        taskId: call.id,
        name: '需求摸底电话（二）',
      },
    });
    // The comments tab stays the comments alone.
    expect(
      (
        await service.historyOf(actor('rep'), 'leads', lead.id, {
          action: 'comment',
        })
      ).data,
    ).toEqual([]);
  });
});

describe('record notifications', () => {
  const queued = (recordId: unknown) => Promise.resolve(sentAbout(recordId));

  it('tells the colleagues a comment mentions, each once', async () => {
    const lead = await service.save(actor('rep'), 'leads', {
      name: 'Mentioned lead',
      ownerId: 'rep',
    });
    // The writer and an unknown account are dropped; the manager is kept.
    const comment = await service.addComment(
      actor('rep'),
      'leads',
      toText(lead.id),
      '@Manager please look',
      ['manager', 'rep', 'nobody', 'manager'],
    );
    expect(comment.changes).toEqual({
      text: '@Manager please look',
      mentions: ['manager'],
    });
    await vi.waitFor(async () =>
      expect(await queued(lead.id)).toEqual([
        [
          'mentioned',
          'manager',
          `record-notification:leads:${toText(lead.id)}:mentioned:manager:${toText(comment.id)}`,
        ],
      ]),
    );
    // An edit tells only whom it adds.
    const edited = await service.editComment(
      actor('rep'),
      toText(comment.id),
      '@Manager @Other please look',
      ['manager', 'other'],
    );
    expect(edited.changes).toEqual({
      text: '@Manager @Other please look',
      mentions: ['manager', 'other'],
    });
    await vi.waitFor(async () =>
      expect(
        (await queued(lead.id)).map(([event, recipient]) => [event, recipient]),
      ).toEqual([
        ['mentioned', 'manager'],
        ['mentioned', 'other'],
      ]),
    );
  });

  it('tells of mentions under their own switch, not the record changes one', async () => {
    const lead = await service.save(actor('rep'), 'leads', {
      name: 'Quietly mentioned lead',
      ownerId: 'rep',
    });
    // Record changes off: a mention is still told.
    await service.saveSettings(actor('admin'), { notifyRecordChanges: false });
    try {
      await service.addComment(
        actor('rep'),
        'leads',
        toText(lead.id),
        '@Manager a look',
        ['manager'],
      );
      await vi.waitFor(async () =>
        expect(
          (await queued(lead.id)).map(([event, recipient]) => [
            event,
            recipient,
          ]),
        ).toEqual([['mentioned', 'manager']]),
      );
    } finally {
      await service.saveSettings(actor('admin'), {
        notifyRecordChanges: true,
      });
    }
    // Comments off: the next mention is not.
    await service.saveSettings(actor('admin'), { notifyComments: false });
    try {
      await service.addComment(
        actor('rep'),
        'leads',
        toText(lead.id),
        '@Other another look',
        ['other'],
      );
      await new Promise((resolve) => setTimeout(resolve, 50));
      expect(
        (await queued(lead.id)).map(([event, recipient]) => [event, recipient]),
      ).toEqual([['mentioned', 'manager']]);
    } finally {
      await service.saveSettings(actor('admin'), { notifyComments: true });
    }
  });

  it('attaches files to a comment, which the readers of its record may then open', async () => {
    const lead = await service.save(actor('rep'), 'leads', {
      name: 'Comment file lead',
      ownerId: 'rep',
    });
    const id = toText(lead.id);
    const query = database.query();
    for (const [file, owner] of [
      ['comment-file', 'rep'],
      ['someone-elses-file', 'other'],
    ]) {
      await query
        .insertInto('crmFiles')
        .values({
          id: file,
          disk: 'local',
          key: file,
          filename: `${file}.pdf`,
          createdAt: new Date(),
          updatedAt: new Date(),
        })
        .execute();
      await query
        .insertInto('crmFileUploads')
        .values({ id: file, ownerId: owner })
        .execute();
    }
    expect(await service.canReadFile(actor('manager'), 'comment-file')).toBe(
      false,
    );
    // Files alone say something; a file the writer may not read is refused.
    await expect(
      service.addComment(actor('rep'), 'leads', id, '', [], undefined, [
        'someone-elses-file',
      ]),
    ).rejects.toMatchObject({ code: 'notFound' });
    const comment = await service.addComment(
      actor('rep'),
      'leads',
      id,
      '',
      [],
      undefined,
      ['comment-file', 'comment-file'],
    );
    expect(comment.changes).toEqual({
      text: '',
      attachments: ['comment-file'],
    });
    expect(await service.canReadFile(actor('manager'), 'comment-file')).toBe(
      true,
    );
    expect(await service.commentFiles(actor('manager'), 'leads', id)).toEqual([
      { fileId: 'comment-file', commentId: comment.id, actorId: 'rep' },
    ]);
    // An edit that leaves the files out keeps them; one that takes them
    // away leaves the file to its uploader again, and with no text either
    // says nothing.
    await service.editComment(actor('rep'), toText(comment.id), 'The quote');
    expect(await service.commentFiles(actor('rep'), 'leads', id)).toHaveLength(
      1,
    );
    await expect(
      service.editComment(actor('rep'), toText(comment.id), ' ', [], []),
    ).rejects.toMatchObject({ code: 'invalidInput' });
    await service.editComment(
      actor('rep'),
      toText(comment.id),
      'The quote',
      [],
      [],
    );
    expect(await service.canReadFile(actor('manager'), 'comment-file')).toBe(
      false,
    );
    expect(await service.canReadFile(actor('rep'), 'comment-file')).toBe(true);
  });

  it('threads replies under a comment, tells the thread, and keeps it when the comment goes', async () => {
    const lead = await service.save(actor('rep'), 'leads', {
      name: 'Thread lead',
      ownerId: 'rep',
    });
    const id = toText(lead.id);
    const comment = await service.addComment(
      actor('rep'),
      'leads',
      id,
      'Called.',
    );
    const first = await service.addComment(
      actor('manager'),
      'leads',
      id,
      'What did they say?',
      [],
      comment.id,
    );
    // A reply to a reply hangs under that reply, in the same thread.
    const second = await service.addComment(
      actor('other'),
      'leads',
      id,
      '@Rep they want a demo',
      ['rep'],
      first.id,
    );
    expect(second.replyToId).toBe(first.id);
    // The mention and reply notifications run independently. Check who was
    // told about each comment, regardless of which delivery finished first.
    await vi.waitFor(() =>
      expect(
        sentMessages
          .filter((message) => message.recordId === id)
          .map(({ event, recipientId, commentId }) => [
            event,
            recipientId,
            commentId,
          ])
          .sort(),
      ).toEqual([
        ['mentioned', 'rep', second.id],
        ['replied', 'manager', second.id],
        ['replied', 'rep', first.id],
      ]),
    );
    // The timeline reads the thread as one entry, its replies oldest first.
    const timeline = (await service.historyOf(actor('rep'), 'leads', id)).data;
    const entry = timeline.find((row) => row.id === comment.id);
    expect(timeline.filter((row) => row.action === 'comment')).toHaveLength(1);
    expect(
      ((entry?.replies ?? []) as { id: string }[]).map((reply) => reply.id),
    ).toEqual([first.id, second.id]);
    // A comment of another record is no thread to join.
    const elsewhere = await service.save(actor('rep'), 'leads', {
      name: 'Other lead',
      ownerId: 'rep',
    });
    await expect(
      service.addComment(
        actor('rep'),
        'leads',
        toText(elsewhere.id),
        'x',
        [],
        comment.id,
      ),
    ).rejects.toMatchObject({ code: 'notFound' });
    // The comment goes, the thread stays under its empty place; a reply with
    // one under it does the same; the last reply going takes every empty
    // place above it with it.
    await service.removeComment(actor('rep'), toText(comment.id));
    const kept = (await service.historyOf(actor('rep'), 'leads', id)).data.find(
      (row) => row.id === comment.id,
    );
    expect(kept?.changes).toEqual({ text: '', deleted: true });
    expect(kept?.replies).toHaveLength(2);
    await expect(
      service.editComment(actor('rep'), toText(comment.id), 'Back', []),
    ).rejects.toMatchObject({ code: 'notFound' });
    await service.removeComment(actor('manager'), toText(first.id));
    await service.removeComment(actor('other'), toText(second.id));
    expect(
      (await service.historyOf(actor('rep'), 'leads', id)).data.some(
        (row) => row.action === 'comment' || row.action === 'commentDeleted',
      ),
    ).toBe(false);
  });

  it('queues a message for a change of hands and for participant changes, once committed', async () => {
    const lead = await service.save(actor('manager'), 'leads', {
      name: 'Handoff lead',
      ownerId: 'rep',
    });
    // The new owner is told; the manager who did it is not.
    expect(await queued(lead.id)).toEqual([
      [
        'assigned',
        'rep',
        `record-notification:leads:${toText(lead.id)}:assigned:rep:${toText(lead.updatedAt)}`,
      ],
    ]);
    const meeting = await service.save(actor('rep'), 'tasks', {
      name: 'Handoff meeting',
      leadId: lead.id,
      dueAt: '2026-10-01T02:00:00.000Z',
      internalParticipants: ['other'],
    });
    await service.save(
      actor('rep'),
      'tasks',
      { dueAt: '2026-10-01T04:00:00.000Z' },
      meeting.id,
    );
    await service.save(
      actor('rep'),
      'tasks',
      { internalParticipants: [] },
      meeting.id,
    );
    expect(
      (await queued(meeting.id)).map(([event, recipient]) => [
        event,
        recipient,
      ]),
    ).toEqual([
      ['invited', 'other'],
      ['rescheduled', 'other'],
      ['removed', 'other'],
    ]);
  });

  it('notifies participants once on cancellation, even if the canceled task is edited or moved', async () => {
    const owner = actor('rep');
    const task = await service.save(owner, 'tasks', {
      name: 'Planning meeting',
      internalParticipants: ['other'],
      dueAt: '2026-10-01T02:00:00.000Z',
    });
    await service.save(owner, 'tasks', { status: 'cancelled' }, task.id);
    const messages = sentAbout(task.id);
    expect(messages.map(([event, recipient]) => [event, recipient])).toEqual([
      ['invited', 'other'],
      ['cancelled', 'other'],
    ]);
    await service.save(owner, 'tasks', { name: 'Updated meeting' }, task.id);
    await service.save(
      owner,
      'tasks',
      { dueAt: '2026-10-02T02:00:00.000Z' },
      task.id,
    );
    expect(sentAbout(task.id)).toEqual(messages);
  });

  it('queues nothing when the change is rolled back, or while switched off', async () => {
    const before = sentMessages.length;
    await expect(
      service.save(actor('manager'), 'leads', {
        name: 'Rolled back',
        ownerId: 'no-such-user',
      }),
    ).rejects.toBeDefined();
    expect(sentMessages.length).toBe(before);
    await service.saveSettings(actor('admin'), { notifyRecordChanges: false });
    try {
      const lead = await service.save(actor('manager'), 'leads', {
        name: 'Quiet handoff',
        ownerId: 'rep',
      });
      expect(await queued(lead.id)).toEqual([]);
    } finally {
      await service.saveSettings(actor('admin'), {
        notifyRecordChanges: true,
      });
    }
  });
});
describe('the notifications the inbox describes', () => {
  it('tells its recipient alone what a notification of notify() is about, and in what comment', async () => {
    const lead = await service.save(actor('rep'), 'leads', {
      name: 'Notice Person',
      company: 'Notice Works',
      ownerId: 'rep',
    });
    const comment = await service.addComment(
      actor('rep'),
      'leads',
      toText(lead.id),
      'Please call them, @manager',
      ['manager'],
    );
    // Sent once the comment is saved, about the comment.
    await vi.waitFor(() =>
      expect(
        sentMessages.find(
          (message) =>
            message.recordId === lead.id && message.event === 'mentioned',
        ),
      ).toMatchObject({ recipientId: 'manager', commentId: comment.id }),
    );
    // The in-app plugin's item, as notify() leaves it (CrmProvider's
    // deliver): its kind, its source the comment, its target the record.
    const at = new Date();
    await database
      .query()
      .insertInto('notificationInAppItems')
      .values({
        id: 'notice-item-1',
        userId: 'manager',
        deliveryId: 'notice-delivery-1',
        notificationId: 'notice-test-1',
        title: 'Mentioned',
        body: 'Notice Person / Notice Works',
        target: JSON.stringify({
          type: 'route',
          path: `/leads/${toText(lead.id)}`,
        }),
        kind: 'crm.comment-mentioned',
        category: 'comments',
        sourceType: 'crm.comment',
        sourceId: toText(comment.id),
        createdAt: at,
        updatedAt: at,
      })
      .execute();
    const [notice] = await noticesOf(service, actor('manager'), [
      'notice-test-1',
    ]);
    expect(notice).toMatchObject({
      notificationId: 'notice-test-1',
      source: 'crm',
      type: 'mentioned',
      subject: { type: 'leads', id: lead.id },
      data: {
        actorId: 'rep',
        comment: { text: 'Please call them, @manager', reply: false },
      },
    });
    // Someone else's notification is not theirs to describe.
    expect(await noticesOf(service, actor('other'), ['notice-test-1'])).toEqual(
      [],
    );
  });

  it('knows a notification sent before notify() by its record alone', async () => {
    const lead = await service.save(actor('rep'), 'leads', {
      name: 'Older Person',
      ownerId: 'rep',
    });
    // The in-app plugin's item of a notification the CRM's former outbox
    // sent: no kind, no source.
    const at = new Date();
    await database
      .query()
      .insertInto('notificationInAppItems')
      .values({
        id: 'notice-item-old',
        userId: 'manager',
        deliveryId: 'notice-delivery-old',
        notificationId: 'notice-old-1',
        title: 'Lead assigned to you',
        body: 'Older Person',
        target: JSON.stringify({
          type: 'route',
          path: `/leads/${toText(lead.id)}`,
        }),
        createdAt: at,
        updatedAt: at,
      })
      .execute();
    expect(
      await noticesOf(service, actor('manager'), ['notice-old-1']),
    ).toMatchObject([
      {
        type: '',
        subject: { type: 'leads', id: lead.id },
        data: { actorId: null, comment: null },
      },
    ]);
  });

  it('names who caused a notification that is no comment, and nobody for a reminder', async () => {
    // The manager hands a lead to the rep: the rep's notification names the
    // manager; a reminder of the same record names nobody.
    const lead = await service.save(actor('manager'), 'leads', {
      name: 'Handed Person',
      ownerId: 'rep',
    });
    const at = new Date();
    for (const [id, kind] of [
      ['notice-assigned', 'crm.record-assigned'],
      ['notice-starting', 'crm.task-starting'],
    ])
      await database
        .query()
        .insertInto('notificationInAppItems')
        .values({
          id: `${id}-item`,
          userId: 'rep',
          deliveryId: `${id}-delivery`,
          notificationId: id,
          title: 'Assigned',
          body: 'Handed Person',
          target: JSON.stringify({
            type: 'route',
            path: `/leads/${toText(lead.id)}`,
          }),
          kind,
          createdAt: at,
          updatedAt: at,
        })
        .execute();
    const notices = await noticesOf(service, actor('rep'), [
      'notice-assigned',
      'notice-starting',
    ]);
    expect(
      Object.fromEntries(
        notices.map((notice) => [notice.notificationId, notice.data.actorId]),
      ),
    ).toEqual({ 'notice-assigned': 'manager', 'notice-starting': null });
  });
});
