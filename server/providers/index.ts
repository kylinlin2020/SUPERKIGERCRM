import type { ApplicationServiceProviderConstructor } from '@nocobase/app-server/application';

import CrmProvider from './crm/index.js';
import CrmAgentsProvider from './crm-agents/index.js';
import LifecycleProvider from './lifecycles.js';
import DemoModeProvider from './demo-mode.js';
import SampleDataProvider from './sample-data.js';
import ConversationSharingProvider from './conversation-sharing.js';
import SubmissionProvider from './submission.js';
import KnowledgeAccessProvider from './knowledge-access.js';
import TestDataProvider from '../test-data/provider.js';

// Application change: the template's user-roles provider is replaced by the
// CRM's own role scope, registered by CrmProvider (server/providers/crm/user-roles.ts).
// Nor is the template's cli-action-gate provider (2.0.0-beta.13) added: the
// Agents plugin takes one action gate, which is the CRM's
// (server/providers/crm-agents/gate.ts, which holds the template's rule too).
const serviceProviders: readonly ApplicationServiceProviderConstructor[] = [
  // Operation keys on standard writes (template 1.0.0-beta.84).
  SubmissionProvider,
  DemoModeProvider,
  // The record lifecycles' runtime, which the CRM's approvals move by.
  LifecycleProvider,
  CrmProvider,
  CrmAgentsProvider,
  // The knowledge base's spaces and roles (server/plugins.ts registers it).
  KnowledgeAccessProvider,
  // The CRM's sample data, registered with NocoBase's sample data service.
  SampleDataProvider,
  // The template's (2.0.0-beta.7): the people the Agents plugin shares
  // conversations with and names.
  ConversationSharingProvider,
  // Application change: the quality test dataset, built only when an
  // isolated test instance sets APP_TEST_DATA (server/test-data/).
  TestDataProvider,
];

export default serviceProviders;
