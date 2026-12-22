import { AuditProvider } from '@nocobase/audit/runtime';
import type { Application } from '@nocobase/app-server/application';
import { DatabaseProvider } from '@nocobase/app-server/database';
import { I18nProvider, i18nHttpMiddleware } from '@nocobase/app-server/i18n';
import { CachingProvider } from '@nocobase/app-server/caching';
import { DriveProvider } from '@nocobase/app-server/drive';
import { IdGeneratorProvider } from '@nocobase/app-server/id-generator';
import {
  LoggingProvider,
  requestLoggingMiddleware,
} from '@nocobase/app-server/logging';
import { QueueServiceProvider } from '@nocobase/app-server/queue';
import { RuntimeModulesProvider } from '@nocobase/app-server/runtime-modules';
import { SecretsProvider } from '@nocobase/app-server/secrets';
import { JobExecutorServiceProvider } from '@nocobase/app-server/jobs';
import { MessageBrokerServiceProvider } from '@nocobase/app-server/message-broker';
import {
  SessionProvider,
  sessionHttpMiddleware,
} from '@nocobase/app-server/session';
import {
  defineHttpMiddleware,
  healthCheckApiRoutes,
} from '@nocobase/app-server/router';
import {
  createAppFromRuntime,
  type AppRuntimeContext,
} from '@nocobase/app-server/runtime';
import { spaRootRoutes } from '@nocobase/app-server/spa';
import { demoEffectsGuard } from '@nocobase/app-plugin-demo-mode/server';
import { CRM_PATHS } from './routes/crm-paths.js';

export function createApp(runtime: AppRuntimeContext): Application {
  const app = createAppFromRuntime(runtime);

  app.addServiceProvider(DatabaseProvider);
  app.addServiceProvider(I18nProvider);
  app.addServiceProvider(LoggingProvider);
  app.addServiceProvider(CachingProvider);
  app.addServiceProvider(IdGeneratorProvider);
  app.addServiceProvider(SecretsProvider);
  app.addServiceProvider(SessionProvider);
  app.addServiceProvider(DriveProvider);
  app.addServiceProvider(QueueServiceProvider, {
    nodeEnv: runtime.env.NODE_ENV,
  });
  app.addServiceProvider(JobExecutorServiceProvider, {
    nodeEnv: runtime.env.NODE_ENV,
  });
  app.addServiceProvider(MessageBrokerServiceProvider);
  // Compiles front-end code plugins hold as data, such as approval node pages, against this application's build.
  app.addServiceProvider(RuntimeModulesProvider);
  // Application change: wrap even early API responses from the demo guard,
  // which runs before the framework's API middleware.
  app.addHttpMiddleware(
    defineHttpMiddleware({
      name: 'crm/api-nosniff',
      register(router) {
        router.use('/api/*', async (context, next) => {
          await next();
          context.header('X-Content-Type-Options', 'nosniff');
        });
      },
    }),
  );
  app.addHttpMiddleware(requestLoggingMiddleware);
  app.addHttpMiddleware(sessionHttpMiddleware);
  app.addHttpMiddleware(i18nHttpMiddleware);
  // Application change: refuse CRM, Mail and Agents external effects before
  // handlers run. The plugin's SQL guard alone cannot protect these effects.
  app.addHttpMiddleware(
    demoEffectsGuard({
      paths: [...CRM_PATHS, 'agents', 'mail'].map((path) => `/api/${path}/*`),
    }),
  );
  app.addRoutes(healthCheckApiRoutes);
  app.addRuntimeContributions(runtime);
  app.addRoutes(spaRootRoutes);
  app.addServiceProvider(AuditProvider);

  return app;
}
