import { randomUUID } from 'node:crypto';
import { expect } from 'vitest';
import {
  DEFAULT_ADMIN_CREDENTIALS,
  signIn,
  type TestSession,
} from '@nocobase/app-plugin-authentication/testing';
import { CRM_PATHS } from '../../../server/routes/crm-paths.js';
import { Workspace } from '../../../server/routes/schemas/workspace.js';
import {
  createStandaloneAppTest,
  TEST_ORIGIN,
} from '../../helpers/standalone-app.js';

// Every CRM route as a user meets it, through the application's own sign-in
// rather than the domain tests' stand-in: nobody reaches one signed out,
// and a signed-in person the administrator gave no CRM role is refused by
// every route except the few that answer only with the person's own things
// or with reference data (EXCEPTIONS, each with its reason). The routes are
// read from the API document the application serves, so a new route is
// checked without being listed here. The public WhatsApp webhook is a root
// route outside the API and verifies Meta's signature instead
// (tests/logic/crm/whatsapp.test.ts).

const test = createStandaloneAppTest({
  config: { users: { initialAdmin: DEFAULT_ADMIN_CREDENTIALS } },
});

// Routes a person with no CRM role still reaches, by method and documented
// path, with the status they answer here and why that is right.
const EXCEPTIONS: Record<string, { status: number; why: string }> = {
  'GET /api/geography/places': {
    status: 200,
    why: 'reference data: the ISO 3166 places an address field offers',
  },
  'GET /api/geography/subdivisions': {
    status: 200,
    why: 'reference data: the ISO 3166 subdivisions of a country',
  },
  'GET /api/search': {
    status: 200,
    why: 'searches only the kinds the reader may read, none here',
  },
  'GET /api/duplicateCheck': {
    status: 200,
    why: 'matches only records the reader may read, none here',
  },
  'POST /api/opportunities/matchCompany': {
    status: 200,
    why: "matches only the company's people and deals the reader may read",
  },
  'GET /api/notices': {
    status: 200,
    why: "the person's own in-app notifications",
  },
  'GET /api/attachments': {
    status: 200,
    why: 'lists only the files the reader may open, none here',
  },
  'GET /api/attachments/{attachmentId}/content': {
    status: 404,
    why: 'a file the reader may not open is not found, hiding that it exists',
  },
  'GET /api/decisions': {
    status: 200,
    why: 'the AI cards waiting on the person, on records they may read',
  },
  'GET /api/decisions/count': {
    status: 200,
    why: 'the count of the cards above',
  },
  'POST /api/decisions/{entryId}/show': {
    status: 404,
    why: 'only a card on a record the reader may read is found',
  },
  'GET /api/aiAgents/running': {
    status: 200,
    why: 'counts only the AI work on records the reader may read',
  },
  'POST /api/mailTimeline/sync': {
    status: 200,
    why: "reads the person's own mailbox into records they may edit",
  },
  'POST /api/searchAnswers/{conversationId}/keep': {
    status: 404,
    why: "only the person's own search answers are found",
  },
  'DELETE /api/searchAnswers/{conversationId}': {
    status: 204,
    why: "discards only the person's own answer; one already gone is done",
  },
  'GET /api/plans': {
    status: 200,
    why: "the person's own plans",
  },
  'GET /api/plans/{planId}': {
    status: 404,
    why: "only the person's own plans are found",
  },
  'POST /api/plans/{planId}/execute': {
    status: 404,
    why: "only the person's own plans are found",
  },
  'PATCH /api/plans/{planId}/steps/{position}': {
    status: 404,
    why: "only the person's own plans are found",
  },
  'POST /api/plans/{planId}/void': {
    status: 404,
    why: "only the person's own plans are found",
  },
  'PATCH /api/signals/{signalId}': {
    status: 404,
    why: 'only a signal on a company the reader may read is found',
  },
  'POST /api/tasks/{taskId}/prepare': {
    status: 503,
    why: 'without a model nobody may ask for a preparation; with one it is refused as any other route',
  },
};

type Schema = {
  $ref?: string;
  const?: unknown;
  enum?: unknown[];
  default?: unknown;
  anyOf?: Schema[];
  oneOf?: Schema[];
  allOf?: Schema[];
  type?: string | string[];
  properties?: Record<string, Schema>;
  required?: string[];
  items?: Schema;
  minItems?: number;
  minimum?: number;
  minLength?: number;
  format?: string;
};
type Parameter = {
  name: string;
  in: string;
  required?: boolean;
  schema?: Schema;
};
type Operation = {
  parameters?: Parameter[];
  requestBody?: { content?: Record<string, { schema?: Schema }> };
};
type ApiDocument = {
  paths: Record<string, Record<string, Operation | Parameter[]>>;
  components: { schemas: Record<string, Schema> };
};

// The least a schema accepts: its required properties, each the least its
// own schema accepts, so a request passes validation and reaches the
// route's permission check.
function least(document: ApiDocument, schema?: Schema, depth = 0): unknown {
  if (!schema || depth > 8) return undefined;
  if (schema.$ref)
    return least(
      document,
      document.components.schemas[schema.$ref.split('/').pop()!],
      depth + 1,
    );
  if (schema.const !== undefined) return schema.const;
  if (schema.enum) return schema.enum[0];
  if (schema.default !== undefined) return schema.default;
  const choices = schema.anyOf ?? schema.oneOf;
  if (choices)
    return least(
      document,
      choices.find((choice) => choice.type !== 'null') ?? choices[0],
      depth + 1,
    );
  if (schema.allOf)
    return Object.assign(
      {},
      ...schema.allOf.map((part) => least(document, part, depth + 1)),
    );
  const type = [schema.type].flat().find((name) => name !== 'null');
  if (type === 'object' || schema.properties)
    return Object.fromEntries(
      (schema.required ?? []).map((key) => [
        key,
        least(document, schema.properties?.[key], depth + 1),
      ]),
    );
  if (type === 'array')
    return Array.from({ length: schema.minItems ?? 0 }, () =>
      least(document, schema.items, depth + 1),
    );
  if (type === 'integer' || type === 'number') return schema.minimum ?? 1;
  if (type === 'boolean') return true;
  if (type === 'string')
    return schema.format === 'date-time'
      ? '2026-01-01T00:00:00.000Z'
      : 'x'.repeat(Math.max(1, schema.minLength ?? 1));
  return undefined;
}

test('refuses every CRM route signed out, and signed in without a CRM role except where the answer is only the person’s own', async ({
  testApp,
}) => {
  const headers = {
    'content-type': 'application/json',
    Origin: TEST_ORIGIN,
  };
  const send = (session: TestSession, path: string, body: unknown) =>
    session.fetch(path, {
      method: 'POST',
      headers: {
        ...headers,
        // Each write is one operation (template 1.0.0-beta.84).
        'Idempotency-Key': `${Date.now()}.${randomUUID()}`,
      },
      body: JSON.stringify(body),
    });
  const created = async (response: Promise<Response>): Promise<string> => {
    const answer = await response;
    expect(answer.status).toBe(201);
    return ((await answer.json()) as { data: { id: string } }).data.id;
  };
  const admin = await signIn(testApp, DEFAULT_ADMIN_CREDENTIALS);
  // A user the administrator creates with the roles given, signed in.
  const user = async (name: string, roles: string[]) => {
    const credentials = {
      email: `${name}@example.test`,
      password: `${name}-password`,
    };
    await created(
      send(admin, '/users', {
        name,
        ...credentials,
        roleScopes: { app: roles },
      }),
    );
    return signIn(testApp, credentials);
  };
  // A person with no role at all, as an administrator may leave someone.
  const person = await user('no-crm-role', []);
  // Records that exist, so a route keyed by one is refused for the person
  // rather than not finding it; a sales manager owns them.
  const manager = await user('access-manager', ['crm-sales-manager']);
  const companyId = await created(
    send(manager, '/companies', { name: 'Access Co' }),
  );
  const contactId = await created(
    send(manager, '/contacts', { name: 'Access Contact', companyId }),
  );
  const leadId = await created(
    send(manager, '/leads', { name: 'Access Lead', source: 'website' }),
  );
  const otherLeadId = await created(
    send(manager, '/leads', { name: 'Access Lead Two', source: 'website' }),
  );
  const opportunityId = await created(
    send(manager, '/opportunities', { name: 'Access Deal', companyId }),
  );
  const taskId = await created(
    send(manager, '/tasks', { name: 'Access Task', leadId }),
  );
  const approvalId = await created(
    send(manager, '/approvals', {
      name: 'Access approval',
      opportunityId,
      topic: 'discount',
      description: 'Terms',
    }),
  );
  const commentId = await created(
    send(manager, `/leads/${leadId}/comments`, { text: 'Access comment' }),
  );
  const ids: Record<string, string> = {
    leadId,
    companyId,
    contactId,
    opportunityId,
    taskId,
    approvalId,
    commentId,
    // A custom field's key, well formed so the permission check is reached.
    key: 'cf_abcdefgh',
  };
  // Bodies the least valid input would not carry to the permission check:
  // a service checks them first.
  const bodies: Record<string, unknown> = {
    'POST /api/opportunities/matchCompany': { companyId },
    'POST /api/leads/{leadId}/proposeMerge': { with: otherLeadId },
    'POST /api/leads/{leadId}/merge': { from: otherLeadId },
    'POST /api/opportunities/{opportunityId}/evaluations/{entryId}/enrich': {
      fields: ['amount'],
    },
    'POST /api/plans': {
      title: 'Rename the lead',
      steps: [
        {
          op: 'record.update',
          params: { entity: 'leads', id: leadId, values: { name: 'Renamed' } },
        },
      ],
    },
    ...Object.fromEntries(
      [
        'leads/{leadId}',
        'companies/{companyId}',
        'contacts/{contactId}',
        'opportunities/{opportunityId}',
        'tasks/{taskId}',
        'approvals/{approvalId}',
        'salesDocuments/{salesDocumentId}',
        'products/{productId}',
        'payments/{paymentId}',
        'exchangeRates/{exchangeRateId}',
      ].map((record) => [
        `POST /api/${record}/comments`,
        { text: 'A comment' },
      ]),
    ),
  };

  const document = (await (
    await admin.fetch('/swagger')
  ).json()) as ApiDocument;
  // The CRM path a documented path belongs to: the longest one that is the
  // whole path or its prefix, since a family may be nested (mail/draft).
  const familyOf = (path: string): string | undefined =>
    CRM_PATHS.filter(
      (family) =>
        path === `/api/${family}` || path.startsWith(`/api/${family}/`),
    ).sort((a, b) => b.length - a.length)[0];
  const outcomes: string[] = [];
  const expected: string[] = [];
  const checked = new Set<string>();
  for (const [path, item] of Object.entries(document.paths)) {
    if (!familyOf(path)) continue;
    for (const [method, operation] of Object.entries(item)) {
      if (!['get', 'post', 'put', 'patch', 'delete'].includes(method)) continue;
      const key = `${method.toUpperCase()} ${path}`;
      checked.add(key);
      const parameters = [
        ...((item.parameters as Parameter[] | undefined) ?? []),
        ...((operation as Operation).parameters ?? []),
      ];
      let url = path.replace(/^\/api/, '');
      const query = new URLSearchParams();
      for (const parameter of parameters) {
        const value =
          ids[parameter.name] ?? least(document, parameter.schema) ?? 'x';
        if (parameter.in === 'path')
          url = url.replace(`{${parameter.name}}`, String(value));
        else if (parameter.in === 'query' && parameter.required)
          query.set(parameter.name, String(value));
      }
      if (query.size) url += `?${query.toString()}`;
      const schema = (operation as Operation).requestBody?.content?.[
        'application/json'
      ]?.schema;
      const body =
        key in bodies
          ? bodies[key]
          : schema
            ? least(document, schema)
            : undefined;
      const init = () => ({
        method: method.toUpperCase(),
        headers: {
          ...headers,
          'Idempotency-Key': `${Date.now()}.${randomUUID()}`,
        },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      });
      const signedOut = await testApp.request(url, init());
      const roleless = await person.fetch(url, init());
      outcomes.push(`${key} ${signedOut.status} ${roleless.status}`);
      expected.push(`${key} 401 ${EXCEPTIONS[key]?.status ?? 403}`);
    }
  }
  expect(outcomes).toEqual(expected);
  // Every route family is there, and every exception still names a route.
  const families = new Set(
    [...checked].map((key) => familyOf(key.split(' ')[1]!)),
  );
  expect(CRM_PATHS.filter((family) => !families.has(family))).toEqual([]);
  expect(Object.keys(EXCEPTIONS).filter((key) => !checked.has(key))).toEqual(
    [],
  );
});

test('the workspace documents the markers that keep a form off a server field', async ({
  testApp,
}) => {
  const admin = await signIn(testApp, DEFAULT_ADMIN_CREDENTIALS);
  const answer = (await (await admin.fetch('/workspace')).json()) as {
    data: unknown;
  };
  // Read through the route's own schema: a marker it does not model would
  // be dropped here, and the forms would ask for the field again.
  const workspace = Workspace.parse(answer.data);
  const fields = workspace.definitions.salesDocuments.fields;
  const field = (key: string) => fields.find((f) => f.key === key);
  expect(field('paidAmount')?.serverOwned).toBe(true);
  expect(field('paymentStatus')?.serverOwned).toBe(true);
  expect(field('number')?.readOnly).toBe(true);
  // An ordinary field carries neither marker.
  expect(field('notes')?.serverOwned).toBeUndefined();
  expect(field('notes')?.readOnly).toBeUndefined();
});
