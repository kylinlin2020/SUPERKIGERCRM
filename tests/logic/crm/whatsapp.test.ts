import { randomUUID } from 'node:crypto';
import {
  toText,
  type CrmRecord,
} from '../../../server/providers/crm/schema.js';
import { beforeAll, describe, expect, it } from 'vitest';
import { type Row } from '@nocobase/db';
import { lastExchanges } from '../../../server/providers/crm/exchanges.js';
import { convertLead } from '../../../server/providers/crm/conversion.js';
import { QUIET_MS } from '../../../server/providers/crm/whatsapp/service.js';
import { createHmac } from 'node:crypto';
import {
  actor,
  database,
  request,
  router,
  sentMessages,
  service,
  waMedia,
  refuseNextWhatsAppSend,
  waSent,
  webhooks,
  whatsapp,
  startCrmServer,
} from '../../helpers/crm-server.js';

startCrmServer();

describe('WhatsApp', () => {
  const NUMBER = '1234567890';
  const sign = (body: string): string =>
    `sha256=${createHmac('sha256', 'app-secret').update(body).digest('hex')}`;
  const deliver = (body: unknown, signature?: string): Promise<Response> => {
    const text = JSON.stringify(body);
    return webhooks.request('/webhooks/whatsapp', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        ...(signature === undefined
          ? { 'x-hub-signature-256': sign(text) }
          : signature
            ? { 'x-hub-signature-256': signature }
            : {}),
      },
      body: text,
    });
  };
  // A delivery of one customer's messages, in Meta's shape.
  const delivery = (
    from: { waId?: string; userId?: string; name?: string },
    messages: Record<string, unknown>[],
    statuses: Record<string, unknown>[] = [],
  ) => ({
    object: 'whatsapp_business_account',
    entry: [
      {
        id: 'waba-1',
        changes: [
          {
            field: 'messages',
            value: {
              messaging_product: 'whatsapp',
              metadata: {
                display_phone_number: '15550001111',
                phone_number_id: NUMBER,
              },
              contacts: [
                {
                  profile: { name: from.name ?? 'Customer' },
                  ...(from.waId ? { wa_id: from.waId } : {}),
                  ...(from.userId ? { user_id: from.userId } : {}),
                },
              ],
              messages: messages.map((m) => ({
                ...(from.waId ? { from: from.waId } : {}),
                ...(from.userId ? { from_user_id: from.userId } : {}),
                ...m,
              })),
              statuses,
            },
          },
        ],
      },
    ],
  });
  const seconds = (at: Date): string => String(Math.floor(at.getTime() / 1000));
  const text = (id: string, body: string, at = new Date()) => ({
    id,
    timestamp: seconds(at),
    type: 'text',
    text: { body },
  });
  const outbox = (recipientId: string, event: string) =>
    Promise.resolve(
      sentMessages.filter(
        (message) =>
          message.recipientId === recipientId && message.event === event,
      ),
    );

  beforeAll(async () => {
    await whatsapp.saveApp({ appSecret: 'app-secret' });
    await whatsapp.addNumber({
      phoneNumberId: NUMBER,
      wabaId: 'waba-1',
      mode: 'coexistence',
      accessToken: 'token',
    });
  });

  it('answers Meta’s subscription check only with the verify token it made', async () => {
    const { verifyToken } = await whatsapp.connection();
    expect(verifyToken).toBeTruthy();
    const check = (token: string) =>
      webhooks.request(
        `/webhooks/whatsapp?hub.mode=subscribe&hub.verify_token=${encodeURIComponent(token)}&hub.challenge=4242`,
      );
    const ok = await check(toText(verifyToken));
    expect(ok.status).toBe(200);
    expect(await ok.text()).toBe('4242');
    expect((await check('wrong')).status).toBe(403);
    // The credentials are never returned, only that they are set.
    const view = await request('/whatsapp/connection', 'admin');
    expect(view.status).toBe(200);
    const { data } = (await view.json()) as { data: Row & { numbers: Row[] } };
    expect(data).toMatchObject({ configured: true, hasAppSecret: true });
    // Its own number, whatever the tests of numbers added beside it.
    expect(
      data.numbers.find((number) => number.phoneNumberId === NUMBER),
    ).toMatchObject({ mode: 'coexistence', hasAccessToken: true });
    expect(JSON.stringify(data)).not.toContain('app-secret');
    expect(JSON.stringify(data)).not.toContain('"token"');
    expect((await request('/whatsapp/connection', 'rep')).status).toBe(403);
    expect((await request('/whatsapp/connection')).status).toBe(401);
  });

  it('adds, changes and removes numbers for the managers, and lists conversations by number', async () => {
    const OTHER = '2223334445';
    const add = {
      phoneNumberId: OTHER,
      mode: 'api',
      accessToken: 't2',
    };
    expect(
      (await request('/whatsapp/numbers', 'rep', 'POST', add)).status,
    ).toBe(403);
    expect(
      (await request('/whatsapp/numbers', undefined, 'POST', add)).status,
    ).toBe(401);
    await expect(
      whatsapp.addNumber({
        phoneNumberId: NUMBER,
        accessToken: 'x',
      }),
    ).rejects.toMatchObject({ code: 'numberExists' });
    // The CRM assigns no one to reply: a receptionist is no field of it.
    expect(
      (
        await request('/whatsapp/numbers', 'admin', 'POST', {
          ...add,
          defaultHandlerId: 'admin',
        })
      ).status,
    ).toBe(400);
    await expect(
      whatsapp.addNumber({ phoneNumberId: 'abc', accessToken: 'x' }),
    ).rejects.toMatchObject({ code: 'invalidInput' });
    await expect(
      whatsapp.addNumber({ phoneNumberId: '99988877766' }),
    ).rejects.toMatchObject({ code: 'required' });
    expect((await request('/whatsapp/numbers', 'admin', 'POST', add)).ok).toBe(
      true,
    );
    const other = (await whatsapp.numbers()).find(
      (n) => toText(n.phoneNumberId) === OTHER,
    );
    expect(other).toMatchObject({ mode: 'api' });
    const otherId = toText(other?.id);
    for (const duplicate of [
      await request('/whatsapp/numbers', 'admin', 'POST', add),
      await request(`/whatsapp/numbers/${otherId}`, 'admin', 'PUT', {
        phoneNumberId: NUMBER,
      }),
    ]) {
      expect(duplicate.status).toBe(409);
      expect(await duplicate.json()).toMatchObject({
        error: { status: 'ALREADY_EXISTS', reason: 'NUMBER_EXISTS' },
      });
    }
    expect(
      (
        await request(`/whatsapp/numbers/${otherId}`, 'admin', 'PUT', {
          wabaId: 'waba-2',
        })
      ).ok,
    ).toBe(true);
    expect(
      (await whatsapp.numbers()).find((n) => toText(n.id) === otherId),
    ).toMatchObject({ wabaId: 'waba-2', mode: 'api' });
    expect(
      (await request(`/whatsapp/numbers/${otherId}`, 'rep', 'PUT', {})).status,
    ).toBe(403);
    // A customer writes to it: the conversation is that number's, and only
    // it shows under that number.
    const body = JSON.parse(
      JSON.stringify(
        delivery({ waId: '4930999000111', name: 'Two' }, [
          text('wamid.two-1', 'Hello there'),
        ]),
      ).replace(NUMBER, OTHER),
    ) as unknown;
    expect((await deliver(body)).status).toBe(200);
    await whatsapp.process();
    const listed = await request(
      `/whatsapp/conversations?view=all&numberId=${otherId}`,
      'manager',
    );
    const { data: rows } = (await listed.json()) as { data: Row[] };
    expect(rows).toHaveLength(1);
    expect(rows[0]).not.toHaveProperty('handlerId');
    expect(rows[0]).toMatchObject({
      unreadCount: 1,
      number: { id: otherId, mode: 'api' },
    });
    const labels = (await (
      await request('/whatsapp/numbers', 'manager')
    ).json()) as { data: Row[] };
    expect(labels.data.map((n) => n.id)).toContain(otherId);
    // On a number on the API alone, opening it stops it awaiting a reply.
    expect(
      (
        await request(
          `/whatsapp/conversations/${toText(rows[0].id)}/read`,
          'manager',
          'POST',
        )
      ).ok,
    ).toBe(true);
    expect(
      (
        await database
          .query()
          .selectFrom('crmWaConversations')
          .select('unreadCount')
          .where('id', '=', toText(rows[0].id))
          .executeTakeFirstOrThrow()
      ).unreadCount,
    ).toBe(0);
    // A number with conversations stays; one without goes.
    await expect(whatsapp.removeNumber(otherId)).rejects.toMatchObject({
      code: 'numberInUse',
    });
    const inUse = await request(
      `/whatsapp/numbers/${otherId}`,
      'admin',
      'DELETE',
    );
    expect(inUse.status).toBe(400);
    expect(await inUse.json()).toMatchObject({
      error: { status: 'FAILED_PRECONDITION', reason: 'NUMBER_IN_USE' },
    });
    await whatsapp.addNumber({
      phoneNumberId: '5556667778',
      accessToken: 't3',
    });
    const spare = (await whatsapp.numbers()).find(
      (n) => toText(n.phoneNumberId) === '5556667778',
    );
    expect(
      (await request(`/whatsapp/numbers/${toText(spare?.id)}`, 'rep', 'DELETE'))
        .status,
    ).toBe(403);
    expect(
      (
        await request(
          `/whatsapp/numbers/${toText(spare?.id)}`,
          'admin',
          'DELETE',
        )
      ).ok,
    ).toBe(true);
    expect(
      (await whatsapp.numbers()).map((n) => toText(n.phoneNumberId)),
    ).toEqual([NUMBER, OTHER]);
  });

  it('keeps only deliveries signed with the app secret, and a redelivered message once', async () => {
    const body = delivery({ waId: '4930123456789' }, [
      text('wamid.sig-1', 'Hallo'),
    ]);
    expect((await deliver(body, '')).status).toBe(401);
    expect((await deliver(body, 'sha256=00ff')).status).toBe(401);
    expect((await deliver(body)).status).toBe(200);
    expect((await deliver(body)).status).toBe(200);
    await whatsapp.process();
    const stored = await database
      .query()
      .selectFrom('crmWaMessages')
      .select('id')
      .where('waMessageId', '=', 'wamid.sig-1')
      .execute();
    expect(stored).toHaveLength(1);
    const health = await whatsapp.health();
    expect(health.failed).toBe(0);
    expect(health.pending).toBe(0);
  });

  it('links a customer to the one lead with their number, and writes the lead’s timeline', async () => {
    const lead = await service.save(actor('rep'), 'leads', {
      name: 'Olivia Grant',
      company: 'Grant Optics',
      phone: '+44 7700 900123',
      source: 'website',
    });
    const now = new Date();
    await deliver(
      delivery({ waId: '447700900123', userId: 'GB.1001', name: 'Olivia' }, [
        // A second apart: messages of the same instant have no order.
        text(
          'wamid.lead-1',
          'Is the on-premises edition available?',
          new Date(now.getTime() - 1000),
        ),
        text('wamid.lead-2', 'We are 40 people.', now),
      ]),
    );
    await whatsapp.process(now);
    const customer = await database
      .query()
      .selectFrom('crmWaContacts')
      .selectAll()
      .where('waId', '=', '447700900123')
      .executeTakeFirstOrThrow();
    expect(customer).toMatchObject({
      leadId: lead.id,
      state: 'linked',
      matchedBy: 'phone',
    });
    const history = await database
      .query()
      .selectFrom('crmHistory')
      .selectAll()
      .where('entity', '=', 'leads')
      .where('recordId', '=', lead.id)
      .where('action', '=', 'whatsapp')
      .execute();
    expect(history).toHaveLength(1);
    expect(JSON.parse(toText(history[0].changes))).toMatchObject({
      inbound: 2,
      outbound: 0,
      lastFrom: 'customer',
    });
    // Contact made: the lead is being worked, and counts as reached.
    expect((await service.get(actor('rep'), 'leads', lead.id)).status).toBe(
      'working',
    );
    expect((await lastExchanges(database, 'leads')).has(lead.id)).toBe(true);
    // Nobody is told: replies are made on WhatsApp.
    expect(
      (await outbox('rep', 'whatsapp')).filter((r) => r.recordId === lead.id),
    ).toHaveLength(0);
    // No one's own list: the CRM assigns no one.
    expect(
      (await request('/whatsapp/conversations?view=mine', 'rep')).status,
    ).toBe(400);
    // Its messages on the lead, for whoever may read it.
    const messages = await request(`/leads/${lead.id}/whatsappMessages`, 'rep');
    expect(messages.status).toBe(200);
    const { data } = (await messages.json()) as {
      data: { messages: Row[] };
    };
    expect(data.messages.map((m) => m.text)).toEqual([
      'Is the on-premises edition available?',
      'We are 40 people.',
    ]);
    expect(
      (await request(`/leads/${lead.id}/whatsappMessages`, 'outsider')).status,
    ).not.toBe(200);
  });

  it('reads a customer’s messages as stretches of conversation on the timeline, a message joining the stretches it bridges', async () => {
    const lead = await service.save(actor('rep'), 'leads', {
      name: 'Stretch Lee',
      company: 'Stretch Co',
      phone: '+44 7700 900790',
      source: 'website',
    });
    const now = Date.now();
    const daysAgo = (days: number) => new Date(now - days * 86_400_000);
    const lines = async () =>
      (
        await database
          .query()
          .selectFrom('crmHistory')
          .select(['changes', 'occurredAt'])
          .where('entity', '=', 'leads')
          .where('recordId', '=', lead.id)
          .where('action', '=', 'whatsapp')
          .orderBy('occurredAt')
          .execute()
      ).map((row) => JSON.parse(toText(row.changes)) as Row);
    const from = { waId: '447700900790', name: 'Stretch' };
    await deliver(
      delivery(from, [
        text('wamid.st-1', 'First', daysAgo(10)),
        text('wamid.st-2', 'Next day', daysAgo(9)),
        text('wamid.st-3', 'After five quiet days', daysAgo(4)),
      ]),
    );
    await whatsapp.process();
    // Five quiet days: two stretches.
    expect((await lines()).map((line) => line.inbound)).toEqual([2, 1]);
    // A message between them, under three days from each: one stretch.
    await deliver(delivery(from, [text('wamid.st-4', 'Between', daysAgo(7))]));
    await whatsapp.process();
    const [line, ...rest] = await lines();
    expect(rest).toEqual([]);
    expect(line).toMatchObject({
      inbound: 4,
      outbound: 0,
      lastFrom: 'customer',
    });
    expect(toText(line?.from).slice(0, 16)).toBe(
      daysAgo(10).toISOString().slice(0, 16),
    );
    // A line a day, as there were until 2026-10-16, is written again as
    // the stretches at start.
    const customerId = toText(line?.waContactId);
    await database
      .query()
      .insertInto('crmHistory')
      .values({
        id: randomUUID(),
        entity: 'leads',
        recordId: lead.id,
        actorId: 'system',
        action: 'whatsapp',
        changes: JSON.stringify({ waContactId: customerId, inbound: 1 }),
        source: 'whatsapp',
        sourceKey: `${customerId}:2026-01-01`,
        occurredAt: daysAgo(30).toISOString(),
        createdAt: daysAgo(30).toISOString(),
      })
      .execute();
    expect(await lines()).toHaveLength(2);
    await whatsapp.upgradeTimeline();
    expect((await lines()).map((l) => l.inbound)).toEqual([4]);
  });

  it('starts the follow-up once the customer has been quiet, not at every message', async () => {
    const calls: { entity: string; id: string }[] = [];
    whatsapp.customerReplied = (target) => calls.push(target);
    try {
      const lead = await service.save(actor('rep'), 'leads', {
        name: 'Quiet Customer',
        company: 'Quiet Co',
        phone: '+44 7700 900456',
        source: 'website',
      });
      const now = new Date();
      await deliver(
        delivery({ waId: '447700900456' }, [text('wamid.q-1', 'Hi', now)]),
      );
      await whatsapp.process(now);
      expect(calls).toEqual([]);
      await whatsapp.process(new Date(now.getTime() + QUIET_MS + 1000));
      const mine = () => calls.filter((call) => call.id === lead.id);
      expect(mine()).toEqual([{ entity: 'leads', id: lead.id }]);
      // Once only.
      await whatsapp.process(new Date(now.getTime() + 2 * QUIET_MS));
      expect(mine()).toHaveLength(1);
    } finally {
      whatsapp.customerReplied = undefined;
    }
  });

  it('keeps a stranger without a number unlinked, for the WhatsApp page, until someone links them', async () => {
    const now = new Date();
    await deliver(
      delivery({ userId: 'US.2002', name: 'Stranger' }, [
        text('wamid.s-1', 'Do you ship to Brazil?', now),
      ]),
    );
    await whatsapp.process(now);
    const list = await request('/whatsapp/conversations?view=unlinked', 'rep');
    expect(list.status).toBe(200);
    const { data } = (await list.json()) as { data: Row[] };
    const row = data.find((r) => r.name === 'Stranger');
    expect(row).toMatchObject({
      state: 'unlinked',
      last: { text: 'Do you ship to Brazil?' },
    });
    const body = new FormData();
    body.append('text', 'Yes');
    const reply = await router.request(
      `/whatsapp/conversations/${toText(row?.id)}/messages`,
      { method: 'POST', headers: { 'x-test-user': 'rep' }, body },
    );
    expect(reply.status).toBe(400);
    expect(await reply.json()).toMatchObject({
      error: { status: 'FAILED_PRECONDITION', reason: 'NO_RECIPIENT' },
    });
    const first = await request(
      '/whatsapp/conversations?view=unlinked&pageSize=1',
      'rep',
    );
    expect(await first.json()).toMatchObject({ data: [data[0]] });
    // Nobody is told; it waits under Unlinked.
    expect(
      (await outbox('manager', 'whatsappNew')).some(
        (r) => r.recordId === row?.id,
      ),
    ).toBe(false);
    // Without the page, nothing.
    expect((await request('/whatsapp/conversations', 'outsider')).status).toBe(
      403,
    );
    // Linked to a contact the reader may edit: the contact's and its
    // company's timelines have the day's line.
    const company = await service.save(actor('rep'), 'companies', {
      name: 'Brasil Ltda',
      source: 'website',
    });
    const contact = await service.save(actor('rep'), 'contacts', {
      name: 'Ana Souza',
      companyId: company.id,
      gender: 'female',
    });
    const linked = await request(
      `/whatsapp/conversations/${toText(row?.id)}/link`,
      'rep',
      'POST',
      { contactId: contact.id },
    );
    expect(linked.status).toBe(200);
    for (const [entity, id] of [
      ['contacts', contact.id],
      ['companies', company.id],
    ])
      expect(
        await database
          .query()
          .selectFrom('crmHistory')
          .select('id')
          .where('entity', '=', entity)
          .where('recordId', '=', id)
          .where('action', '=', 'whatsapp')
          .execute(),
      ).toHaveLength(1);
    // A new id for the same customer (they changed their number) is theirs.
    await deliver(
      delivery({ userId: 'US.2002' }, [
        {
          id: 'wamid.s-2',
          timestamp: seconds(now),
          type: 'system',
          system: {
            type: 'user_changed_number',
            body: 'User changed number',
            new_user_id: 'US.3003',
            new_wa_id: '5511999990000',
          },
        },
      ]),
    );
    await deliver(
      delivery({ userId: 'US.3003', waId: '5511999990000' }, [
        text('wamid.s-3', 'New number, same Ana', now),
      ]),
    );
    await whatsapp.process(now);
    const customers = await database
      .query()
      .selectFrom('crmWaContacts')
      .selectAll()
      .where('contactId', '=', contact.id)
      .execute();
    expect(customers).toHaveLength(1);
    expect(customers[0].waId).toBe('5511999990000');
  });

  it('moves a customer\u2019s messages off a lead they are linked away from, and guards changes by the linked record', async () => {
    const lead = await service.save(actor('rep'), 'leads', {
      name: 'Relink Lead',
      company: 'Relink Co',
      phone: '+44 7700 900654',
      source: 'website',
    });
    const now = new Date();
    await deliver(
      delivery({ waId: '447700900654' }, [text('wamid.r-1', 'Hello', now)]),
    );
    await whatsapp.process(now);
    const conversation = await database
      .query()
      .selectFrom('crmWaConversations as c')
      .innerJoin('crmWaContacts as w', 'w.id', 'c.waContactId')
      .select(['c.id as id'])
      .where('w.waId', '=', '447700900654')
      .executeTakeFirstOrThrow();
    const id = toText(conversation.id);
    // Without the WhatsApp page, the conversation is not there.
    expect(
      (await request(`/whatsapp/conversations/${id}`, 'outsider')).status,
    ).toBe(403);
    // Another salesperson may not set aside a customer linked to a record
    // they may not edit.
    expect(
      (
        await request(`/whatsapp/conversations/${id}/link`, 'other', 'POST', {
          state: 'dismissed',
        })
      ).status,
    ).not.toBe(200);
    const company = await service.save(actor('rep'), 'companies', {
      name: 'Relink Company',
      source: 'website',
    });
    const contact = await service.save(actor('rep'), 'contacts', {
      name: 'Relink Person',
      companyId: company.id,
      gender: 'female',
    });
    expect(
      (
        await request(`/whatsapp/conversations/${id}/link`, 'rep', 'POST', {
          contactId: contact.id,
        })
      ).status,
    ).toBe(200);
    // The lead no longer shows them; the contact does.
    const messagesOf = async (path: string) =>
      (
        (await (await request(path, 'rep')).json()) as {
          data: { messages: unknown[] };
        }
      ).data.messages.length;
    expect(await messagesOf(`/leads/${lead.id}/whatsappMessages`)).toBe(0);
    expect(await messagesOf(`/contacts/${contact.id}/whatsappMessages`)).toBe(
      1,
    );
  });

  it('stores media within Meta’s minutes, readable by whoever reads the conversation', async () => {
    const lead = await service.save(actor('rep'), 'leads', {
      name: 'Media Sender',
      company: 'Pixels',
      phone: '+44 7700 900789',
      source: 'website',
    });
    waMedia.set('media-1', 'jpeg-bytes');
    const now = new Date();
    await deliver(
      delivery({ waId: '447700900789' }, [
        {
          id: 'wamid.m-1',
          timestamp: seconds(now),
          type: 'image',
          image: {
            id: 'media-1',
            mime_type: 'image/jpeg',
            caption: 'Our line',
          },
        },
        {
          id: 'wamid.m-2',
          timestamp: seconds(now),
          type: 'document',
          document: { id: 'gone', filename: 'spec.pdf' },
        },
      ]),
    );
    await whatsapp.process(now);
    const rows = await database
      .query()
      .selectFrom('crmWaMessages')
      .selectAll()
      .where('waMessageId', 'in', ['wamid.m-1', 'wamid.m-2'])
      .orderBy('waMessageId')
      .execute();
    expect(rows.map((r) => r.mediaStatus)).toEqual(['stored', 'unavailable']);
    const fileId = toText(rows[0].mediaFileId);
    expect(await service.canReadFile(actor('rep'), fileId)).toBe(true);
    expect(await service.canReadFile(actor('outsider'), fileId)).toBe(false);
    void lead;
  });

  it('moves a lead’s customer to the contact its conversion creates', async () => {
    const lead = await service.save(actor('rep'), 'leads', {
      name: 'Convert Me',
      company: 'Convert Co',
      phone: '+44 7700 900321',
      source: 'website',
    });
    const now = new Date();
    await deliver(
      delivery({ waId: '447700900321' }, [
        text('wamid.c-1', 'Ready to buy', now),
      ]),
    );
    await whatsapp.process(now);
    const converted = await convertLead(service, actor('rep'), lead.id, {});
    const customer = await database
      .query()
      .selectFrom('crmWaContacts')
      .selectAll()
      .where('waId', '=', '447700900321')
      .executeTakeFirstOrThrow();
    expect(customer.contactId).toBe(converted.convertedContactId);
    expect(
      await database
        .query()
        .selectFrom('crmHistory')
        .select('id')
        .where('entity', '=', 'contacts')
        .where('recordId', '=', toText(converted.convertedContactId))
        .where('action', '=', 'whatsapp')
        .execute(),
    ).toHaveLength(1);
  });

  it('carries the WhatsApp conversation to the new deal and only deals naming the converted contact', async () => {
    const rep = actor('rep');
    const lead = await service.save(rep, 'leads', {
      name: 'Alex Rivera',
      company: 'Rivera Tools',
      phone: '+44 7700 900328',
    });
    await deliver(
      delivery({ waId: '447700900328' }, [
        text('wamid.convert-deal', 'Can we start a pilot?'),
      ]),
    );
    await whatsapp.process();
    const conversation = (
      await service.historyOf(rep, 'leads', lead.id)
    ).data.find((event) => event.action === 'whatsapp')?.changes;
    expect(conversation).toMatchObject({ inbound: 1 });

    const company = await service.save(rep, 'companies', {
      name: lead.company,
    });
    const contact = await service.save(rep, 'contacts', {
      name: lead.name,
      companyId: company.id,
    });
    const existing = await service.save(rep, 'opportunities', {
      name: 'Renewal',
      companyId: company.id,
      contacts: [{ contactId: contact.id, role: 'other' }],
    });
    const other = await service.save(rep, 'contacts', {
      name: 'Jamie Rivera',
      companyId: company.id,
    });
    const unrelated = await service.save(rep, 'opportunities', {
      name: 'Other department',
      companyId: company.id,
      contacts: [{ contactId: other.id, role: 'other' }],
    });
    const response = await request(`/leads/${lead.id}/convert`, 'rep', 'POST', {
      companyId: company.id,
      contactId: contact.id,
      createOpportunity: true,
      followUp: false,
    });
    expect(response.status).toBe(200);
    const { data } = (await response.json()) as { data: CrmRecord };
    const timeline = async (id: string) => {
      const history = await request(`/opportunities/${id}/history`, 'rep');
      expect(history.status).toBe(200);
      const page = (await history.json()) as { data: Row[] };
      return page.data
        .filter((event) => event.action === 'whatsapp')
        .map((event) => event.changes);
    };
    expect(await timeline(unrelated.id)).toEqual([]);
    expect(await timeline(existing.id)).toEqual([conversation]);
    expect(await timeline(toText(data.convertedOpportunityId))).toEqual([
      conversation,
    ]);
  });

  it("keeps coexistence's echoes and history as the conversation's, counting only the customer's live messages as awaiting a reply", async () => {
    const waId = '4930555000111';
    const coexistence = (name: string, inner: Record<string, unknown>) => ({
      object: 'whatsapp_business_account',
      entry: [
        {
          id: 'waba-1',
          changes: [
            {
              field: name,
              value: {
                messaging_product: 'whatsapp',
                metadata: {
                  display_phone_number: '15550001111',
                  phone_number_id: NUMBER,
                },
                ...inner,
              },
            },
          ],
        },
      ],
    });
    const messageOf = async (waMessageId: string) =>
      database
        .query()
        .selectFrom('crmWaMessages')
        .selectAll()
        .where('waMessageId', '=', waMessageId)
        .executeTakeFirstOrThrow();
    // The customer writes: awaiting a reply; on a
    // coexistence number, opening it does not change that.
    await deliver(
      delivery({ waId, name: 'Co Ex' }, [text('wamid.co-1', 'Hi')]),
    );
    await whatsapp.process();
    expect(
      (
        await request(
          `/whatsapp/conversations/${toText((await messageOf('wamid.co-1')).conversationId)}/read`,
          'manager',
          'POST',
        )
      ).ok,
    ).toBe(true);
    expect(
      Number(
        (
          await database
            .query()
            .selectFrom('crmWaConversations')
            .select('unreadCount')
            .where(
              'id',
              '=',
              toText((await messageOf('wamid.co-1')).conversationId),
            )
            .executeTakeFirstOrThrow()
        ).unreadCount,
      ),
    ).toBe(1);
    // The team answers from the app: kept, theirs, and answered.
    await deliver(
      coexistence('smb_message_echoes', {
        message_echoes: [
          {
            from: '15550001111',
            to: waId,
            ...text('wamid.co-2', 'Hello, how can we help?'),
          },
        ],
      }),
    );
    await whatsapp.process();
    const reply = await messageOf('wamid.co-2');
    expect(reply).toMatchObject({ direction: 'out', origin: 'businessApp' });
    const conversation = await database
      .query()
      .selectFrom('crmWaConversations')
      .selectAll()
      .where('id', '=', toText(reply.conversationId))
      .executeTakeFirstOrThrow();
    // Answered: it no longer awaits a reply.
    expect(Number(conversation.unreadCount)).toBe(0);
    expect(conversation.lastDirection).toBe('out');
    // The history, imported: either way, in the same conversation, neither
    // awaiting a reply; its file a placeholder until its own delivery.
    const old = new Date(Date.now() - 30 * 86_400_000);
    await deliver(
      coexistence('history', {
        history: [
          {
            metadata: { phase: 0, chunk_order: 1, progress: 100 },
            threads: [
              {
                id: waId,
                messages: [
                  { from: waId, ...text('wamid.co-h1', 'Earlier', old) },
                  {
                    from: '15550001111',
                    to: waId,
                    id: 'wamid.co-h2',
                    timestamp: seconds(old),
                    type: 'media_placeholder',
                  },
                ],
              },
            ],
          },
        ],
      }),
    );
    await whatsapp.process();
    expect(await messageOf('wamid.co-h1')).toMatchObject({
      direction: 'in',
      origin: 'imported',
      conversationId: reply.conversationId,
    });
    expect(await messageOf('wamid.co-h2')).toMatchObject({
      direction: 'out',
      origin: 'imported',
      type: 'media_placeholder',
    });
    expect(
      Number(
        (
          await database
            .query()
            .selectFrom('crmWaConversations')
            .select('unreadCount')
            .where('id', '=', toText(reply.conversationId))
            .executeTakeFirstOrThrow()
        ).unreadCount,
      ),
    ).toBe(0);
    // The placeholder's file arrives: the message takes it.
    await deliver(
      delivery({ waId }, [
        {
          id: 'wamid.co-h2',
          timestamp: seconds(old),
          type: 'image',
          image: { id: 'media-co-h2', mime_type: 'image/jpeg' },
        },
      ]),
    );
    await whatsapp.process();
    expect(await messageOf('wamid.co-h2')).toMatchObject({
      type: 'image',
      mediaId: 'media-co-h2',
      direction: 'out',
      origin: 'imported',
    });
    // The team edits, then deletes, its answer on the app.
    await deliver(
      coexistence('smb_message_echoes', {
        message_echoes: [
          {
            from: '15550001111',
            to: waId,
            id: 'wamid.co-e1',
            timestamp: seconds(new Date()),
            type: 'edit',
            edit: {
              original_message_id: 'wamid.co-2',
              message: {
                type: 'text',
                text: { body: 'Hello! How can we help?' },
              },
            },
          },
        ],
      }),
    );
    await whatsapp.process();
    const edited = await messageOf('wamid.co-2');
    expect(edited.text).toBe('Hello! How can we help?');
    expect(edited.editedAt).toBeTruthy();
    await deliver(
      coexistence('smb_message_echoes', {
        message_echoes: [
          {
            from: '15550001111',
            to: waId,
            id: 'wamid.co-r1',
            timestamp: seconds(new Date()),
            type: 'revoke',
            revoke: { original_message_id: 'wamid.co-2' },
          },
        ],
      }),
    );
    await whatsapp.process();
    expect((await messageOf('wamid.co-2')).revokedAt).toBeTruthy();
    // Neither the edit nor the deletion is a message of its own.
    expect(
      await database
        .query()
        .selectFrom('crmWaMessages')
        .select('id')
        .where('waMessageId', 'in', ['wamid.co-e1', 'wamid.co-r1'])
        .execute(),
    ).toEqual([]);
  });

  it('records a sent message’s status without going back', async () => {
    await deliver(
      delivery({ waId: '4930123456789' }, [text('wamid.status-in', 'Hi')]),
    );
    await whatsapp.process();
    const conversation = await database
      .query()
      .selectFrom('crmWaMessages')
      .select(['conversationId', 'numberId'])
      .where('waMessageId', '=', 'wamid.status-in')
      .executeTakeFirstOrThrow();
    await database
      .query()
      .insertInto('crmWaMessages')
      .values({
        id: randomUUID(),
        waMessageId: 'wamid.out-1',
        conversationId: conversation.conversationId,
        numberId: conversation.numberId,
        direction: 'out',
        origin: 'crm',
        type: 'text',
        text: 'Hello',
        mediaAttempts: 0,
        status: 'sent',
        occurredAt: new Date().toISOString(),
        createdAt: new Date().toISOString(),
      })
      .execute();
    const status = (state: string) => ({
      id: 'wamid.out-1',
      status: state,
      timestamp: seconds(new Date()),
      recipient_id: '4930123456789',
      pricing: { billable: true, category: 'service', pricing_model: 'PMP' },
    });
    await deliver(delivery({}, [], [status('read'), status('delivered')]));
    await whatsapp.process();
    expect(
      await database
        .query()
        .selectFrom('crmWaMessages')
        .select(['status', 'pricingCategory', 'billable'])
        .where('waMessageId', '=', 'wamid.out-1')
        .executeTakeFirst(),
    ).toMatchObject({ status: 'read', pricingCategory: 'service' });
    await deliver(delivery({}, [], [status('failed'), status('sent')]));
    await whatsapp.process();
    expect(
      await database
        .query()
        .selectFrom('crmWaMessages')
        .select('status')
        .where('waMessageId', '=', 'wamid.out-1')
        .executeTakeFirst(),
    ).toMatchObject({ status: 'failed' });
  });

  it('replies from the CRM within the window, as the team, and keeps a refusal as a failed message', async () => {
    const lead = await service.save(actor('rep'), 'leads', {
      name: 'Maya Lopez',
      company: 'Lopez Freight',
      phone: '+34 600 123 456',
      source: 'website',
    });
    const now = new Date();
    await deliver(
      delivery({ waId: '34600123456', name: 'Maya' }, [
        text('wamid.reply-1', 'Can you send the price list?', now),
      ]),
    );
    await whatsapp.process(now);
    const conversation = await database
      .query()
      .selectFrom('crmWaConversations as c')
      .innerJoin('crmWaContacts as w', 'w.id', 'c.waContactId')
      .select(['c.id as id'])
      .where('w.waId', '=', '34600123456')
      .executeTakeFirstOrThrow();
    const id = toText(conversation.id);
    const send = (
      user: string,
      fields: Record<string, string | File>,
    ): Promise<Response> => {
      const body = new FormData();
      for (const [name, value] of Object.entries(fields))
        body.append(name, value);
      return router.request(`/whatsapp/conversations/${id}/messages`, {
        method: 'POST',
        headers: { 'x-test-user': user },
        body,
      });
    };
    type Sent = { data: { messages: Row[]; unreadCount: number } };
    // Whoever has no WhatsApp page sends nothing; nor do empty words.
    expect((await send('outsider', { text: 'Hi' })).status).not.toBe(200);
    expect((await send('rep', { text: '   ' })).status).toBe(400);
    // Words, from the conversation's number, to the customer's.
    const before = waSent.length;
    const sent = await send('rep', { text: 'Here it is.' });
    expect(sent.status).toBe(200);
    const view = ((await sent.json()) as Sent).data;
    expect(view.unreadCount).toBe(0);
    expect(view.messages.at(-1)).toMatchObject({
      direction: 'out',
      origin: 'crm',
      type: 'text',
      text: 'Here it is.',
      sentById: 'rep',
      status: null,
      errorCode: null,
    });
    expect(waSent.slice(before)).toEqual([
      {
        url: expect.stringMatching(new RegExp(`/${NUMBER}/messages$`)),
        body: expect.objectContaining({
          messaging_product: 'whatsapp',
          to: '34600123456',
          type: 'text',
          text: { body: 'Here it is.', preview_url: false },
        }),
      },
    ]);
    // Meta's statuses move it on.
    const waId = toText(
      (
        await database
          .query()
          .selectFrom('crmWaMessages')
          .select('waMessageId')
          .where('conversationId', '=', id)
          .where('origin', '=', 'crm')
          .executeTakeFirstOrThrow()
      ).waMessageId,
    );
    await deliver(
      delivery(
        { waId: '34600123456' },
        [],
        [
          {
            id: waId,
            status: 'delivered',
            timestamp: seconds(new Date()),
            recipient_id: '34600123456',
          },
        ],
      ),
    );
    await whatsapp.process();
    expect(
      await database
        .query()
        .selectFrom('crmWaMessages')
        .select('status')
        .where('waMessageId', '=', waId)
        .executeTakeFirst(),
    ).toMatchObject({ status: 'delivered' });
    // A picture goes to Meta first, then as a photo with its caption.
    const picture = new File(
      [new Uint8Array([0x89, 0x50, 0x4e, 0x47])],
      'line.png',
      {
        type: 'image/png',
      },
    );
    const withFile = await send('rep', { text: 'Our line', file: picture });
    expect(withFile.status).toBe(200);
    expect(waSent.at(-2)?.url).toMatch(new RegExp(`/${NUMBER}/media$`));
    expect(waSent.at(-1)?.body).toMatchObject({
      type: 'image',
      image: { id: 'meta-media-1', caption: 'Our line' },
    });
    expect(
      ((await withFile.json()) as Sent).data.messages.at(-1),
    ).toMatchObject({
      type: 'image',
      caption: 'Our line',
      media: { status: 'stored', mimeType: 'image/png' },
    });
    // Refused by Meta: kept, failed, with Meta's reason.
    refuseNextWhatsAppSend(131047);
    const refused = await send('rep', { text: 'Still there?' });
    expect(refused.status).toBe(200);
    expect(((await refused.json()) as Sent).data.messages.at(-1)).toMatchObject(
      {
        text: 'Still there?',
        status: 'failed',
        errorCode: 'meta_131047',
      },
    );
    // The team's reply is on the timeline's stretch.
    const lines = await database
      .query()
      .selectFrom('crmHistory')
      .select('changes')
      .where('action', '=', 'whatsapp')
      .where('entity', '=', 'leads')
      .where('recordId', '=', lead.id)
      .execute();
    expect(
      lines.some(
        (line) =>
          (JSON.parse(toText(line.changes)) as { outbound?: number })
            .outbound === 2,
      ),
    ).toBe(true);
    // A day after the customer's last message only templates may go.
    await database
      .query()
      .updateTable('crmWaConversations')
      .set({
        lastInboundAt: new Date(Date.now() - 25 * 3600 * 1000).toISOString(),
      })
      .where('id', '=', id)
      .execute();
    const late = await send('rep', { text: 'Hello again' });
    expect(late.status).toBe(400);
    expect(await late.json()).toMatchObject({
      error: { status: 'FAILED_PRECONDITION', reason: 'WINDOW_CLOSED' },
    });
  });

  it("deletes a conversation for the connection's managers, with its messages, its customer and their timeline lines", async () => {
    const lead = await service.save(actor('rep'), 'leads', {
      name: 'Test Sender',
      company: 'Test Co',
      phone: '+34 611 222 333',
      source: 'website',
    });
    const now = new Date();
    await deliver(
      delivery({ waId: '34611222333', name: 'Tester' }, [
        text('wamid.delete-1', 'Just a test', now),
        text('wamid.delete-2', 'Another test', now),
      ]),
    );
    await whatsapp.process(now);
    const customer = await database
      .query()
      .selectFrom('crmWaContacts')
      .select(['id'])
      .where('waId', '=', '34611222333')
      .executeTakeFirstOrThrow();
    const conversation = await database
      .query()
      .selectFrom('crmWaConversations')
      .select(['id'])
      .where('waContactId', '=', toText(customer.id))
      .executeTakeFirstOrThrow();
    const id = toText(conversation.id);
    const lines = () =>
      database
        .query()
        .selectFrom('crmHistory')
        .select('id')
        .where('action', '=', 'whatsapp')
        .where('recordId', '=', toText(lead.id))
        .execute();
    expect(await lines()).toHaveLength(1);
    const path = `/whatsapp/conversations/${id}`;
    // Only whoever manages the connection deletes, not a reader.
    expect((await request(path, undefined, 'DELETE')).status).toBe(401);
    expect((await request(path, 'rep', 'DELETE')).status).toBe(403);
    expect((await request(path, 'admin', 'DELETE')).status).toBe(204);
    const left = async (table: string, column: string, value: string) =>
      (
        await database
          .query()
          .selectFrom(table as 'crmWaMessages')
          .select('id')
          .where(column as 'id', '=', value)
          .execute()
      ).length;
    expect(await left('crmWaMessages', 'conversationId', id)).toBe(0);
    expect(await left('crmWaConversations', 'id', id)).toBe(0);
    expect(await left('crmWaContacts', 'id', toText(customer.id))).toBe(0);
    expect(
      await left('crmWaIdentities', 'waContactId', toText(customer.id)),
    ).toBe(0);
    expect(await lines()).toHaveLength(0);
    expect((await request(path, 'admin')).status).toBe(404);
    expect((await request(path, 'admin', 'DELETE')).status).toBe(404);
    // A later message starts afresh.
    await deliver(
      delivery({ waId: '34611222333', name: 'Tester' }, [
        text('wamid.delete-3', 'Back again', new Date()),
      ]),
    );
    await whatsapp.process(new Date());
    expect(await lines()).toHaveLength(1);
  });
});
