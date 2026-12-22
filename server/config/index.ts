import { defineAuditConfig, type AuditConfig } from '@nocobase/audit';
import mailers from './mailers.js';
import {
  defaultAppConfigs,
  type AppConfigFactory,
} from '@nocobase/app-server/config';
import auth from './auth.js';
import authorization from './authorization.js';
import notification from './notification.js';
import secrets from './secrets.js';
import session from './session.js';
import server from './server.js';
import spa from './spa.js';
import logging from './logging.js';
import drive from './drive.js';
import concurrency from './concurrency.js';
import queue from './queue.js';
import messageBroker from './message-broker.js';
import jobs from './jobs.js';
import scheduler from './scheduler.js';
import caching from './caching.js';
import realtime from './realtime.js';
import i18n from './i18n.js';
import app from './app.js';
import api from './api.js';
import database from './database.js';
import snowflake from './snowflake.js';
import ai from './ai.js';
import users from './users.js';
import mail from './mail.js';
import agents from './agents.js';
import demoMode from './demo-mode.js';
import {
  pushConfig,
  type PushConfig,
} from '@nocobase/app-plugin-notification-web-push/server';
import {
  defineKnowledgeConfig,
  type KnowledgeConfig,
} from '@nocobase/app-plugin-knowledge/config';

const audit = defineAuditConfig();

const defaultConfigs: AppConfigFactory<{
  mailers: ReturnType<typeof mailers>;
  auth: ReturnType<typeof auth>;
  authorization: ReturnType<typeof authorization>;
  notification: ReturnType<typeof notification>;
  secrets: ReturnType<typeof secrets>;
  session: ReturnType<typeof session>;
  server: ReturnType<typeof server>;
  spa: ReturnType<typeof spa>;
  logging: ReturnType<typeof logging>;
  drive: ReturnType<typeof drive>;
  concurrency: ReturnType<typeof concurrency>;
  queue: ReturnType<typeof queue>;
  messageBroker: ReturnType<typeof messageBroker>;
  jobs: ReturnType<typeof jobs>;
  scheduler: ReturnType<typeof scheduler>;
  caching: ReturnType<typeof caching>;
  realtime: ReturnType<typeof realtime>;
  i18n: ReturnType<typeof i18n>;
  app: ReturnType<typeof app>;
  api: ReturnType<typeof api>;
  audit: AuditConfig;
  database: ReturnType<typeof database>;
  snowflake: ReturnType<typeof snowflake>;
  ai: ReturnType<typeof ai>;
  users: ReturnType<typeof users>;
  mail: ReturnType<typeof mail>;
  agents: ReturnType<typeof agents>;
  demoMode: ReturnType<typeof demoMode>;
  push: PushConfig;
  knowledge: KnowledgeConfig;
}> = defaultAppConfigs({
  mailers,
  auth,
  authorization,
  notification,
  secrets,
  session,
  server,
  spa,
  logging,
  drive,
  concurrency,
  queue,
  messageBroker,
  jobs,
  scheduler,
  caching,
  realtime,
  i18n,
  app,
  api,
  audit,
  database,
  snowflake,
  ai,
  users,
  mail,
  agents,
  demoMode,
  push: pushConfig,
  knowledge: defineKnowledgeConfig(),
});

export default defaultConfigs;
