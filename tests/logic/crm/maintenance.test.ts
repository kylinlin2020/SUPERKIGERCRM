import { parseAssistantSetting } from '../../../server/providers/crm-agents/assistant-models.js';
import { jsonTextLike } from '../../../server/providers/crm/json-text.js';
import { toText } from '../../../server/providers/crm/schema.js';
import { describe, expect, it, onTestFinished, vi } from 'vitest';
import {
  GRACE_MS,
  sweepFiles,
} from '../../../server/providers/crm/file-sweep.js';
import {
  discardSearchAnswer,
  keepSearchAnswer,
  sweepSearchAnswers,
} from '../../../server/providers/crm-agents/search-answers.js';
import {
  actor,
  database,
  deletedMedia,
  service,
  whatsapp,
  startCrmServer,
} from '../../helpers/crm-server.js';

startCrmServer();

type SweepDrive = Parameters<typeof sweepFiles>[1];

// The drive manager's `use(disk)`, named so as not to read as a hook.
const diskDrive = (disk: {
  exists?: (key: string) => Promise<boolean>;
  delete?: (key: string) => Promise<void>;
}): SweepDrive => {
  const pick = 'use';
  return { [pick]: () => disk } as unknown as SweepDrive;
};

const addSweepFiles = async (ids: string[], at: Date): Promise<void> => {
  const query = database.query();
  for (const id of ids) {
    await query
      .insertInto('crmFiles')
      .values({
        id,
        disk: 'local',
        key: `${id}.txt`,
        filename: `${id}.txt`,
        createdAt: at,
        updatedAt: at,
      })
      .execute();
    await query
      .insertInto('crmFileUploads')
      .values({ id, ownerId: 'admin' })
      .execute();
  }
  onTestFinished(async () => {
    await query.deleteFrom('crmFileUploads').where('id', 'in', ids).execute();
    await query.deleteFrom('crmFiles').where('id', 'in', ids).execute();
  });
};

// The rows the sweep may delete, by table, so a kept row is seen as kept.
const sweepRows = async (
  ids: string[],
): Promise<{ files: string[]; uploads: string[] }> => {
  const query = database.query();
  const sorted = (rows: { id: unknown }[]) =>
    rows.map((row) => toText(row.id)).sort();
  return {
    files: sorted(
      await query
        .selectFrom('crmFiles')
        .select('id')
        .where('id', 'in', ids)
        .execute(),
    ),
    uploads: sorted(
      await query
        .selectFrom('crmFileUploads')
        .select('id')
        .where('id', 'in', ids)
        .execute(),
    ),
  };
};

describe('the attachment cleanup', () => {
  it('deletes a file nothing uses a week after it was found unused, and keeps one used', async () => {
    const query = database.query();
    const at = new Date();
    const ids = ['sweep-used', 'sweep-unused', 'sweep-comment'];
    await addSweepFiles(ids, at);
    // A record using one, and a comment carrying another.
    await query
      .insertInto('crmTasks')
      .values({
        id: 'sweep-task',
        name: 'Sweep task',
        ownerId: 'admin',
        createdById: 'admin',
        status: 'open',
        attachments: JSON.stringify(['sweep-used']),
        createdAt: at.toISOString(),
        updatedAt: at.toISOString(),
      })
      .execute();
    await query
      .insertInto('crmHistory')
      .values({
        id: 'sweep-note',
        entity: 'tasks',
        recordId: 'sweep-task',
        actorId: 'admin',
        action: 'comment',
        changes: JSON.stringify({
          text: 'with a file',
          attachments: ['sweep-comment'],
        }),
        createdAt: at.toISOString(),
      })
      .execute();
    onTestFinished(async () => {
      await query
        .deleteFrom('crmHistory')
        .where('id', '=', 'sweep-note')
        .execute();
      await query
        .deleteFrom('crmTasks')
        .where('id', '=', 'sweep-task')
        .execute();
    });
    const deleted: string[] = [];
    const drive = diskDrive({
      exists: async () => true,
      delete: async (key: string) => {
        deleted.push(key);
      },
    });
    // Demo cleanup must also keep a file now used outside the dataset.
    await whatsapp.removeDemoFiles(['sweep-used', 'sweep-comment']);
    expect(deletedMedia).not.toHaveBeenCalledWith('sweep-used.txt');
    expect(deletedMedia).not.toHaveBeenCalledWith('sweep-comment.txt');
    // Found unused, kept for now.
    const first = await sweepFiles(service, drive, at);
    expect(first.removed).toBe(0);
    expect(first.failed).toBe(0);
    expect(await sweepRows(ids)).toEqual({
      files: [...ids].sort(),
      uploads: [...ids].sort(),
    });
    // A week later: the unused one goes, its stored file and both rows with
    // it, while the used ones stay.
    const second = await sweepFiles(
      service,
      drive,
      new Date(at.getTime() + GRACE_MS + 1000),
    );
    expect(second.removed).toBe(1);
    expect(second.failed).toBe(0);
    expect(await sweepRows(ids)).toEqual({
      files: ['sweep-comment', 'sweep-used'],
      uploads: ['sweep-comment', 'sweep-used'],
    });
    expect(deleted).toContain('sweep-unused.txt');
  });
  it('keeps a file whose stored object cannot be removed, and removes it on a later pass', async () => {
    const at = new Date();
    const ids = ['sweep-retry'];
    await addSweepFiles(ids, at);
    const working = diskDrive({
      exists: async () => true,
      delete: async () => {},
    });
    await sweepFiles(service, working, at);
    // The disk refuses: the rows stay, and so does the notice, so the next
    // pass finds the file due again.
    const refusing = diskDrive({
      exists: async () => true,
      delete: async () => {
        throw new Error('Storage unavailable');
      },
    });
    const failed = await sweepFiles(
      service,
      refusing,
      new Date(at.getTime() + GRACE_MS + 1000),
    );
    expect(failed.failed).toBe(1);
    expect(failed.removed).toBe(0);
    expect(await sweepRows(ids)).toEqual({ files: ids, uploads: ids });
    // The disk works again: the file goes without another week's wait.
    const retried = await sweepFiles(
      service,
      working,
      new Date(at.getTime() + GRACE_MS + 2000),
    );
    expect(retried.removed).toBe(1);
    expect(retried.failed).toBe(0);
    expect(await sweepRows(ids)).toEqual({ files: [], uploads: [] });
  });
  it('keeps a file when no disk can be used', async () => {
    const at = new Date();
    const ids = ['sweep-nodrive'];
    await addSweepFiles(ids, at);
    const working = diskDrive({
      exists: async () => true,
      delete: async () => {},
    });
    await sweepFiles(service, working, at);
    // No drive manager at all.
    const missing = await sweepFiles(
      service,
      undefined,
      new Date(at.getTime() + GRACE_MS + 1000),
    );
    expect(missing.failed).toBe(1);
    expect(missing.removed).toBe(0);
    expect(await sweepRows(ids)).toEqual({ files: ids, uploads: ids });
    // The drive manager, but the file's disk is no longer configured.
    const unknownDisk = {
      use: () => {
        throw new Error('Unknown disk');
      },
    } as unknown as SweepDrive;
    const unavailable = await sweepFiles(
      service,
      unknownDisk,
      new Date(at.getTime() + GRACE_MS + 2000),
    );
    expect(unavailable.failed).toBe(1);
    expect(unavailable.removed).toBe(0);
    expect(await sweepRows(ids)).toEqual({ files: ids, uploads: ids });
  });
  it('removes a file whose stored object is already gone', async () => {
    const at = new Date();
    const ids = ['sweep-gone'];
    await addSweepFiles(ids, at);
    await sweepFiles(service, diskDrive({ exists: async () => true }), at);
    const remove = vi.fn(async () => {});
    const pass = await sweepFiles(
      service,
      diskDrive({ exists: async () => false, delete: remove }),
      new Date(at.getTime() + GRACE_MS + 1000),
    );
    expect(pass.removed).toBe(1);
    expect(pass.failed).toBe(0);
    expect(remove).not.toHaveBeenCalled();
    expect(await sweepRows(ids)).toEqual({ files: [], uploads: [] });
  });
  it("finds a deal and a contact by their company's name, word by word", async () => {
    const company = await service.save(actor('rep'), 'companies', {
      name: 'Haoyang Energy',
    });
    const deal = await service.save(actor('rep'), 'opportunities', {
      name: 'Safety training system',
      companyId: company.id,
    });
    const contact = await service.save(actor('rep'), 'contacts', {
      name: 'Gu Lan',
      companyId: company.id,
    });
    const found = async (
      entity: 'opportunities' | 'contacts',
      search: string,
    ) =>
      (
        await service.list(actor('rep'), entity, { search, pageSize: 100 })
      ).data.map((row) => row.id);
    expect(await found('opportunities', 'Haoyang')).toContain(deal.id);
    expect(await found('opportunities', 'haoyang safety')).toContain(deal.id);
    expect(await found('opportunities', 'Haoyang nothing')).not.toContain(
      deal.id,
    );
    expect(await found('contacts', 'Haoyang')).toContain(contact.id);
  });
  it('matches no stored settings for an empty JSON pattern list', async () => {
    const matches = await jsonTextLike(
      database.connection(),
      'crmSettings',
      'value',
      [],
    );
    const settings = database.query().selectFrom('crmSettings').select('id');
    expect(await settings.executeTakeFirst()).toBeDefined();
    expect(await settings.where(matches).execute()).toEqual([]);
  });

  it('falls back to available models for malformed settings', () => {
    expect(parseAssistantSetting('{')).toEqual({
      models: [],
      defaultModel: null,
    });
    const setting = { models: ['example/chat'], defaultModel: 'example/chat' };
    expect(parseAssistantSetting(JSON.stringify(setting))).toEqual(setting);
    expect(parseAssistantSetting(setting)).toEqual(setting);
  });

  it("keeps a search's AI answer as a conversation, deletes one left and sweeps those left behind", async () => {
    const query = service.database.query();
    const at = new Date('2026-10-01T09:00:00.000Z');
    const answer = async (
      id: string,
      userId: string,
      source = 'crm-search',
    ) => {
      await query
        .insertInto('agConversations')
        .values({ id, userId, source, createdAt: at.toISOString() })
        .execute();
      await query
        .insertInto('agConversationMessages')
        .values({ id: `${id}-m`, conversationId: id })
        .execute();
    };
    const conversations = {
      delete: vi.fn(async (userId: string, id: string) => {
        await query
          .deleteFrom('agConversationMessages')
          .where('conversationId', '=', id)
          .execute();
        await query
          .deleteFrom('agConversations')
          .where('id', '=', id)
          .where('userId', '=', userId)
          .execute();
      }),
    };
    await answer('sa-kept', 'rep');
    await answer('sa-left', 'rep');
    await answer('sa-closed', 'manager');
    await answer('sa-recent', 'rep');
    await answer('sa-chat', 'rep', 'crm');
    // Going on asking makes it one of the CRM's conversations; not another's.
    expect(await keepSearchAnswer(service, 'manager', 'sa-kept')).toBe(false);
    expect(await keepSearchAnswer(service, 'rep', 'sa-kept')).toBe(true);
    // Leaving it deletes it, but never another's or one kept.
    await discardSearchAnswer(service, conversations, 'manager', 'sa-left');
    await discardSearchAnswer(service, conversations, 'rep', 'sa-kept');
    expect(conversations.delete).not.toHaveBeenCalled();
    await discardSearchAnswer(service, conversations, 'rep', 'sa-left');
    expect(conversations.delete).toHaveBeenCalledWith('rep', 'sa-left');
    const sources = async () =>
      Object.fromEntries(
        (
          await query
            .selectFrom('agConversations')
            .select(['id', 'source'])
            .where('id', 'like', 'sa-%')
            .execute()
        ).map((row) => [toText(row.id), toText(row.source)]),
      );
    expect(await sources()).toEqual({
      'sa-kept': 'crm',
      'sa-closed': 'crm-search',
      'sa-recent': 'crm-search',
      'sa-chat': 'crm',
    });
    // The daily sweep takes those left an hour or more, messages and all.
    await query
      .updateTable('agConversations')
      .set({ createdAt: new Date().toISOString() })
      .where('id', '=', 'sa-recent')
      .execute();
    expect((await sweepSearchAnswers(service, conversations)).deleted).toBe(1);
    expect(conversations.delete).toHaveBeenLastCalledWith(
      'manager',
      'sa-closed',
    );
    expect(Object.keys(await sources()).sort()).toEqual([
      'sa-chat',
      'sa-kept',
      'sa-recent',
    ]);
    expect(
      await query
        .selectFrom('agConversationMessages')
        .select('id')
        .where('conversationId', '=', 'sa-closed')
        .execute(),
    ).toEqual([]);
  });

  it('treats a search answer already gone as discarded and sweeps the rest past one that fails', async () => {
    const query = service.database.query();
    const old = new Date(Date.now() - 2 * 60 * 60 * 1000).toISOString();
    for (const id of ['sg-gone', 'sg-stuck', 'sg-next'])
      await query
        .insertInto('agConversations')
        .values({ id, userId: 'rep', source: 'crm-search', createdAt: old })
        .execute();
    const notFound = Object.assign(new Error('Conversation not found.'), {
      code: 'CONVERSATION_NOT_FOUND',
    });
    const deleted: string[] = [];
    const conversations = {
      delete: vi.fn(async (userId: string, id: string) => {
        // Deleted meanwhile by another request: its row still read here.
        if (id === 'sg-gone') throw notFound;
        if (id === 'sg-stuck') throw new Error('Storage unavailable');
        deleted.push(id);
        await query
          .deleteFrom('agConversations')
          .where('id', '=', id)
          .where('userId', '=', userId)
          .execute();
      }),
    };
    // Leaving one already gone is done, not an error.
    await expect(
      discardSearchAnswer(service, conversations, 'rep', 'sg-gone'),
    ).resolves.toBeUndefined();
    // Any other failure still reaches whoever discarded it.
    await expect(
      discardSearchAnswer(service, conversations, 'rep', 'sg-stuck'),
    ).rejects.toThrow('Storage unavailable');
    // The sweep reports the one it cannot delete and goes on.
    const failures: string[] = [];
    const pass = await sweepSearchAnswers(
      service,
      conversations,
      new Date(),
      (_error, id) => failures.push(id),
    );
    expect(failures).toEqual(['sg-stuck']);
    expect(deleted).toEqual(['sg-next']);
    expect(pass).toEqual({ deleted: 1, failed: 1 });
    await query
      .deleteFrom('agConversations')
      .where('id', 'in', ['sg-gone', 'sg-stuck'])
      .execute();
  });
});
