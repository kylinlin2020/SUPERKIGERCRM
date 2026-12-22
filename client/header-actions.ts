import {
  defineHeaderActionOverrides,
  defineHeaderActions,
  type AppClientHeaderActionDefinition,
  type AppClientHeaderActionOverride,
} from '@nocobase/app-client/plugins';
import { DemoModeMenu } from '@nocobase/app-plugin-demo-mode/client/menu';

import { AssistantHeaderButton } from './components/crm/assistant-header-button.js';

/**
 * The application's own buttons in the header, left of the account menu, beside those its plugins register. Each is
 * `{ name, order, component, auth?, badge? }`; lower `order` goes further left.
 *
 * Application changes: the Demo Mode plugin's standalone demo entry first (it renders nothing outside a demo
 * deployment), then the CRM's assistant, reachable from every page, the ones without the floating dock included
 * (assistant-header-button.tsx). The template's appearance button is not among them: the colour mode and theme are in
 * the account menu (appearance-menu.tsx), leaving the phone's header room for the whole brand. Both stay inline beside
 * the account menu on a phone, as they were before the header took registrations (template 2.0.0-beta.7).
 */
export const headerActions: readonly AppClientHeaderActionDefinition[] =
  defineHeaderActions([
    {
      name: 'crm-demo-mode',
      order: 10,
      placement: 'beforeAccount',
      component: DemoModeMenu,
    },
    {
      name: 'crm-assistant',
      order: 20,
      placement: 'beforeAccount',
      component: AssistantHeaderButton,
    },
  ]);

/**
 * Hides or replaces a button someone registered, by its name: `{ name: 'inbox', hidden: true }`, or
 * `{ name: 'inbox', component: MyInboxButton }`.
 */
export const headerActionOverrides: readonly AppClientHeaderActionOverride[] =
  defineHeaderActionOverrides([]);
