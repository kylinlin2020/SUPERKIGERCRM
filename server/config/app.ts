import {
  defineAppConfig,
  envBoolean,
  envString,
  type AppConfigFactory,
} from '@nocobase/app-server/config';
import type { AppIdentityConfig } from '@nocobase/app-server/config';
import {
  joinBasePath,
  normalizeBasePath,
  resolveAppNameFromBasePath,
} from '@nocobase/app-server/support';

// Application change: isolated test dataset settings
// (server/test-data/), which the template does not have.
interface CrmAppConfig extends AppIdentityConfig {
  testData?: 'quality' | 'perf';
  testDataIsolated?: boolean;
  testDataPassword?: string;
}

const app: AppConfigFactory<CrmAppConfig> = defineAppConfig({
  validate: ({ testData }, context) => {
    if (testData !== undefined && testData !== 'quality' && testData !== 'perf')
      context.error('testData', 'Choose quality or perf, or leave it unset.');
  },
  env: {
    APP_PUBLIC_ORIGIN: envString('publicOrigin', {
      description:
        'The origin browsers reach the application at, such as https://apps.example.com, for callbacks and redirects.',
      required: false,
    }),
    APP_TEST_DATA: envString('testData', {
      description:
        'Build the quality or perf dataset at startup in an isolated test instance.',
      required: false,
    }),
    APP_TEST_DATA_ISOLATED: envBoolean('testDataIsolated', {
      description:
        'Confirm this disposable instance is isolated for performance fixtures.',
      required: false,
    }),
    QUALITY_SEED_PASSWORD: envString('testDataPassword', {
      description: 'Private password for the generated test identities.',
      required: false,
      secret: true,
    }),
    APP_SAMPLE_DATA: envBoolean('sampleData', {
      description:
        'Run outstanding sample seeds and service registrations. Successful runs are recorded in seed history.',
      required: false,
    }),
  },
  defaults: (runtime) => {
    const { routing } = runtime;
    const publicBasePath = normalizeBasePath(routing.publicBasePath);
    return {
      name: routing.name || resolveAppNameFromBasePath(publicBasePath, 'main'),
      publicBasePath,
      internalBasePath: routing.internalBasePath,
      publicApiUrl: joinBasePath(publicBasePath, '/api'),
    };
  },
});

export default app;
