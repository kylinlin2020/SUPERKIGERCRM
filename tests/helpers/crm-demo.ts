import type { Application } from '@nocobase/app-server/application';
import {
  DEMO_MARKER,
  cleanupDemoArtifacts,
  populateDemo,
  type DemoImportOptions,
  type Manifest,
} from '../../server/providers/crm/demo.js';
import { demoServices } from '../../server/routes/demo-services.js';
import {
  actor,
  appContainer,
  database,
  service,
  whatsapp,
} from './crm-server.js';

// The demo dataset as the sample data service builds it
// (server/providers/sample-data.ts): populateDemo, the generator the Demo
// Mode dataset shares, as the administrator, with the plugins' stand-ins.
export const demoPlugins = () =>
  demoServices({ container: appContainer } as unknown as Application);
export const importDemo = (
  language: 'zh-CN' | 'en-US' = 'zh-CN',
  options?: DemoImportOptions,
) => {
  const { demoAccounts: accounts, demoMailboxes, demoChats } = demoPlugins();
  return populateDemo(
    service,
    service.authz,
    actor('admin'),
    accounts,
    language,
    demoMailboxes,
    demoChats,
    whatsapp,
    options,
  );
};
// The manifest the import recorded.
export const readDemoManifest = async (): Promise<Manifest> => {
  const row = await database
    .query()
    .selectFrom('crmSettings')
    .select('value')
    .where('id', '=', DEMO_MARKER)
    .executeTakeFirstOrThrow();
  return (
    typeof row.value === 'string' ? JSON.parse(row.value) : row.value
  ) as Manifest;
};
// Takes an imported dataset back, so the tests after find the database as
// it was: sample data has no removal of its own, and the Demo Mode
// plugin's clear removes every business record.
export const discardDemo = async (): Promise<void> => {
  const manifest = await readDemoManifest();
  const { demoMailboxes, demoChats } = demoPlugins();
  await cleanupDemoArtifacts(
    service,
    manifest,
    demoMailboxes,
    demoChats,
    whatsapp,
  );
};
