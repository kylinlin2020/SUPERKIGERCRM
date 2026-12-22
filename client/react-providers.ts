import {
  defineClientReactProviders,
  type AppClientReactProviderDefinition,
} from '@nocobase/app-client/plugins';

import { Toaster } from '#components/ui/toast';

import { AppThemeProvider } from './theme/theme-provider.js';
import { GlobalSearchProvider } from './components/crm/global-search.js';
import { CrmQueryProvider } from './components/crm/query-provider.js';

export const reactProviders: readonly AppClientReactProviderDefinition[] =
  defineClientReactProviders([
    {
      component: CrmQueryProvider,
      layer: 'root',
      name: 'crm-query',
    },
    {
      component: AppThemeProvider,
      layer: 'root',
      name: 'theme',
    },
    // The one toast host. It renders what plugins and pages report through
    // `useToaster()`, which `client/service-provider.ts` connects to it.
    // Pages must not mount another. It wraps the layout, where the assistant's
    // chat raises toasts.
    {
      component: Toaster,
      layer: 'application',
      name: 'toaster',
    },
    {
      component: GlobalSearchProvider,
      layer: 'application',
      name: 'crm-global-search',
    },
  ]);

export default reactProviders;
