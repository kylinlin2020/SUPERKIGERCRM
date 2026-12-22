import type { Application } from '@nocobase/app-server/application';
import { sampleDataToken } from '@nocobase/app-server/sample-data';
import { isDemoMode } from '@nocobase/app-plugin-demo-mode/server';
import { authorizationToken } from '@nocobase/app-plugin-authorization/server';
import { ServiceProvider } from '@nocobase/service-provider';
import { demoServices } from '../routes/demo-services.js';
import { crmActor, ROOT_SET } from './crm/authorization.js';
import { crmToken } from './crm/index.js';
import { DEMO_MARKER, populateDemo } from './crm/demo.js';
import { whatsappToken } from './crm/whatsapp/service.js';
import { toText } from './crm/schema.js';

/**
 * The CRM's sample data, through NocoBase's own mechanism: an installation
 * started with sample data enabled (`app.sampleData`, `APP_SAMPLE_DATA`)
 * gets the demo story once, recorded in the seed history as
 * `sample-data:crm/demo`; `pnpm nocobase db sample` runs it later on demand.
 * The story is built by `populateDemo`, the generator the Demo Mode dataset
 * (demo-lifecycle.ts) calls too. A dedicated demo deployment registers that
 * dataset instead (demo-mode.ts), whose plugin generates, clears and resets
 * it, so this one is left out there.
 */
export default class SampleDataProvider extends ServiceProvider<Application> {
  name = 'crm-sample-data';
  override async boot(): Promise<void> {
    if (isDemoMode(this.app.container)) return;
    this.app.container.resolve(sampleDataToken).register({
      name: 'crm/demo',
      packageName: 'crm',
      run: () => buildSampleData(this.app),
    });
  }
}

async function buildSampleData(app: Application): Promise<void> {
  const crm = app.container.resolve(crmToken);
  // A dataset already there (an earlier import) is the sample.
  const present = await crm.database
    .query()
    .selectFrom('crmSettings')
    .select('id')
    .where('id', '=', DEMO_MARKER)
    .executeTakeFirst();
  if (present) return;
  const authz = app.container.resolve(authorizationToken);
  const owner = await initialAdministrator(app);
  if (!owner)
    throw new Error(
      'Sample data needs an administrator to own it; none found.',
    );
  // The dataset's language follows the installation's default language:
  // Chinese for a Chinese one, English otherwise.
  const language = toText(
    app.config?.get<{ defaultLocale?: string }>('i18n')?.defaultLocale ?? '',
  ).startsWith('zh')
    ? 'zh-CN'
    : 'en-US';
  const { demoAccounts, demoMailboxes, demoChats, demoInbox } =
    demoServices(app);
  await populateDemo(
    crm,
    authz,
    crmActor(authz, { id: owner, locale: language }),
    demoAccounts,
    language,
    demoMailboxes,
    demoChats,
    app.container.resolve(whatsappToken),
    { strict: true, inbox: demoInbox },
  );
}

// The administrator the installation made (users.initialAdmin), else the
// earliest account holding the administrator set.
async function initialAdministrator(
  app: Application,
): Promise<string | undefined> {
  const crm = app.container.resolve(crmToken);
  const holders = (
    await app.container
      .resolve(authorizationToken)
      .permissionSets.listAssignments(ROOT_SET)
  )
    .filter((assignment) => assignment.subject.type === 'user')
    .map((assignment) => toText(assignment.subject.id));
  if (!holders.length) return undefined;
  const username = toText(
    app.config?.get<{ initialAdmin?: { username?: string } }>('users')
      ?.initialAdmin?.username ?? '',
  );
  const users = await crm.database
    .query()
    .selectFrom('user')
    .select(['id', 'username'])
    .where('id', 'in', holders)
    .where('deletedAt', 'is', null)
    .where('disabledAt', 'is', null)
    .orderBy('createdAt', 'asc')
    .execute();
  const named = users.find((user) => username && user.username === username);
  return toText((named ?? users[0])?.id) || undefined;
}
