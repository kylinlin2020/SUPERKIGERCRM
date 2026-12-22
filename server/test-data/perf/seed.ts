import { isDeepStrictEqual } from 'node:util';
import type { Application } from '@nocobase/app-server/application';
import { authorizationToken } from '@nocobase/app-plugin-authorization/server';
import type { DatabaseConnection, Row, QueryAdapter } from '@nocobase/db';
import { crmToken } from '../../providers/crm/index.js';
import { DEMO_MARKER } from '../../providers/crm/demo.js';
import { encodeRow, jsonValue } from '../../providers/crm/values.js';
import { createLifecycleRuntime } from '../../providers/lifecycles.js';
import { createApproval, relatedTables, testUserFactory } from '../shared.js';
import { relationships } from '../quality/bindings.js';
import { bindings } from './bindings.js';
import {
  business,
  dates,
  id,
  identities,
  seed,
  timestamp,
  type Series,
} from './fixtures.js';
import { communications, serviceId, settings, systemRole } from './related.js';

const marker = 'perf-dataset-v1';
const users = [
  ...identities.map(({ id, username }) => ({ id, username })),
  { id: serviceId, username: 'perf_service' },
];

async function checkIsolation(query: QueryAdapter, series: Series[]) {
  const markers = await query
    .selectFrom('crmSettings')
    .select('id')
    .where('id', 'in', [marker, DEMO_MARKER, 'quality-dataset-v1'])
    .execute();
  if (markers.some((row) => row.id !== marker))
    throw new Error('Performance data cannot be mixed with another dataset.');
  const reuse = markers.length === 1;
  const people = await query
    .selectFrom('user')
    .select(['id', 'username'])
    .limit(users.length + 2)
    .execute();
  const expected = reuse ? users : [];
  if (
    people.length > expected.length + 1 ||
    expected.some(
      (person) =>
        !people.some(
          (row) => row.id === person.id && row.username === person.username,
        ),
    )
  )
    throw new Error(
      'Performance data requires an isolated database without other users.',
    );
  const populated = new Set(series.map((s) => s.table));
  for (const table of new Set([
    ...relatedTables,
    ...populated,
    'mailCredentials',
    'agModelServices',
    'userInvitations',
  ])) {
    if (reuse && populated.has(table)) continue;
    let check = query.selectFrom(table).selectAll();
    // The application installs its method skills before the provider runs.
    if (table === 'agSkills' || table === 'agSkillVersions')
      check = check.where('createdById', 'is not', null);
    if (await check.exists())
      throw new Error(
        'Performance data requires an empty test database: ' + table,
      );
  }
  return reuse;
}

async function createUsers(
  app: Application,
  connection: DatabaseConnection,
  password: string,
) {
  const create = await testUserFactory(
    app,
    connection,
    password,
    id,
    'PERF-' + seed,
    timestamp,
  );
  for (const person of identities) await create(person.username, [person.role]);
  await connection.query
    .insertInto('user')
    .values({
      id: serviceId,
      username: 'perf_service',
      name: 'System fixture',
      email: 'service@example.test',
      kind: 'service',
      emailVerified: false,
      ...dates,
    })
    .execute();
  const roles = app.container
    .resolve(authorizationToken)
    .permissionSets.withTransaction(connection);
  await roles.create({ key: systemRole, title: 'System fixture', grants: [] });
  await roles.assign({
    subject: { type: 'user', id: serviceId },
    permissionSet: systemRole,
  });
}

function project(table: string, row: Row): Row {
  const result: Row = {
    id: row.id ?? row.identityId ?? row.messageId,
    ...relationships(row),
  };
  if (table === 'crmOpportunities') result.contacts = jsonValue(row.contacts);
  if (table === 'crmTasks')
    result.internalParticipants = jsonValue(row.internalParticipants);
  if (table === 'authorizationDefaultAccessRules') result.key = row.key;
  if (table === 'agSkills') result.slug = row.slug;
  if (table === 'mailMessageParticipants') result.role = row.role;
  return result;
}

// A marker alone is insufficient. Compare every fixture id and link before
// republishing the manifest after an explicit repeat import.
async function verify(query: QueryAdapter, table: string, expected: Row[]) {
  const columns = Object.keys(expected[0]).filter(
    (key) =>
      key !== 'id' ||
      ![
        'apiKeySystemKeys',
        'mailMessageFolders',
        'mailMessageParticipants',
      ].includes(table),
  );
  let select = query.selectFrom(table).select(columns);
  if (table === 'agSkills' || table === 'agSkillVersions')
    select = select.where('createdById', 'is not', null);
  const rows = await select.limit(expected.length + 1).execute();
  const key = (row: Row) => JSON.stringify([row.id, row.role]);
  const index = new Map(expected.map((row) => [key(row), row]));
  for (const row of rows) {
    const actual = project(table, row);
    const fixture = index.get(key(actual));
    if (!isDeepStrictEqual(fixture, actual))
      throw new Error(
        'Unexpected performance record or relationship in ' + table,
      );
    index.delete(key(actual));
  }
  if (index.size) throw new Error('Missing performance records in ' + table);
}

export async function seedPerformanceData(app: Application, password: string) {
  const start = performance.now();
  const { database } = app.container.resolve(crmToken);
  const runtime = createLifecycleRuntime(
    database,
    undefined,
    () => new Date(timestamp),
  );
  const series = [...business(), ...communications(), ...settings()];
  const entities: Record<string, Row[]> = { user: users };
  const reused = await database.transaction(async (connection) => {
    const { query } = connection;
    const reuse = await checkIsolation(query, series);
    if (!reuse) await createUsers(app, connection, password);
    for (const { table, count, row } of series) {
      const entries = (entities[table] ??= []);
      // Keep the statement size below each supported driver's bind limit.
      for (let offset = 0; offset < count; offset += 250) {
        const rows = Array.from(
          { length: Math.min(250, count - offset) },
          (_, i) => row(offset + i),
        );
        for (const item of rows) entries.push(project(table, item));
        if (reuse) continue;
        if (table === 'crmApprovals') {
          for (const item of rows)
            await createApproval(
              connection,
              runtime,
              item as Row & { id: string; name: string },
            );
        } else
          await query
            .insertInto(table)
            .values(table.startsWith('crm') ? rows.map(encodeRow) : rows)
            .execute();
      }
    }
    if (reuse) {
      for (const table of new Set(series.map((s) => s.table)))
        await verify(query, table, entities[table]);
    } else
      await query
        .insertInto('crmSettings')
        .values({
          id: marker,
          value: JSON.stringify({ seed }),
          updatedAt: timestamp,
        })
        .execute();
    return reuse;
  });
  const schedule = await database
    .query()
    .selectFrom('scheduleDefinitions')
    .select(['id', 'key'])
    .where('key', '=', 'crm.lead-signals')
    .executeTakeFirstOrThrow();
  entities.scheduleDefinitions = [schedule];
  const query = database.query();
  // Role keys are the public identifiers. The permission plugin generates
  // internal UUIDs for built-in roles on each fresh installation.
  const assignments = await query
    .selectFrom('authorizationPermissionSetAssignments')
    .select(['id', 'subjectId', 'permissionSetKey'])
    .where('subjectType', '=', 'user')
    .where(
      'subjectId',
      'in',
      users.map((user) => user.id),
    )
    .orderBy('id', 'asc')
    .execute();
  for (const { id, role } of [
    ...identities,
    { id: serviceId, role: systemRole },
  ]) {
    if (
      !assignments.some(
        (row) => row.subjectId === id && row.permissionSetKey === role,
      )
    )
      throw new Error('Missing performance role assignment.');
  }
  entities.authorizationPermissionSetAssignments = assignments;
  const assignment = assignments.find(
    (row) =>
      row.subjectId === identities[2].id &&
      row.permissionSetKey === identities[2].role,
  )!;
  const { parameters, bindings: api } = bindings(
    String(schedule.id),
    String(assignment.id),
  );
  const counts = Object.fromEntries(
    Object.entries(entities).map(([table, rows]) => [table, rows.length]),
  );
  // Report the installed totals separately from the fixture rows (one
  // initial administrator, built-in skills and schedules, for example).
  const tableCounts: Record<string, number> = {};
  for (const table of [
    ...Object.keys(entities),
    'authorizationPermissionSets',
  ]) {
    const total = await query
      .selectFrom(table)
      .select((eb) => [eb.fn.countAll().as('n')])
      .executeTakeFirstOrThrow();
    tableCounts[table] = Number(total.n);
  }
  const manifest = {
    seed,
    baseline: 'nococrm-v1',
    identities,
    projects: [],
    entities,
    counts,
    tableCounts,
    bindings: api,
  };
  return {
    manifest,
    parameters,
    seed,
    counts,
    reused,
    durationMs: Math.round(performance.now() - start),
  };
}
