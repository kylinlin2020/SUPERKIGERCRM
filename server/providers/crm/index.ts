import { randomUUID } from 'node:crypto';
import { i18nToken } from '@nocobase/app-server/i18n';
import { notificationLocales } from '../../locales/crm-notifications/index.js';
import { toText } from './schema.js';
import { resolveTitles } from './titles.js';
import {
  crmNotificationKindOf,
  registerCrmNotificationTemplates,
} from './notification-templates.js';
import { loggingToken } from '@nocobase/app-server/logging';
import type { Application } from '@nocobase/app-server/application';
import { databaseManagerToken } from '@nocobase/db';
import {
  createServiceToken,
  ServiceProvider,
  type ServiceToken,
} from '@nocobase/service-provider';
import { authorizationToken } from '@nocobase/app-plugin-authorization';
import { notificationServiceToken } from '@nocobase/app-plugin-notification/server';
import {
  schedulerServiceToken,
  type SchedulerService,
} from '@nocobase/app-plugin-scheduler/server/tokens';
import { isDemoMode } from '@nocobase/app-plugin-demo-mode/server';
import { scanLeadSignals } from './lead-signals.js';
import { recallStalledLeads } from './lead-pool.js';
import { syncBocRates } from './boc-rates.js';
import { sweepFiles } from './file-sweep.js';
import { sweepSearchAnswers } from '../crm-agents/search-answers.js';
import { driveManagerToken } from '@nocobase/app-server/drive';
import { isEndOfDay, DEFAULT_TIME_ZONE } from './zone-time.js';
import { scanDealSignals } from './deal-signals.js';
import { scheduleTexts } from './schedule-texts.js';
import { jobExecutorServiceToken } from '@nocobase/app-server/jobs';
import type { JobExecutor } from '@nocobase/jobs';
import {
  createFollowUpJob,
  FOLLOW_UP_JOBS,
  oncePerCard,
  runningCards,
} from './follow-up-jobs.js';
import { CrmPlans, crmPlansToken } from './plans/engine.js';
import { MailTimeline, mailTimelineToken } from './mail-timeline.js';
import { WhatsAppService, whatsappToken } from './whatsapp/service.js';
import {
  mailProviderRegistryToken,
  mailServiceToken,
} from '@nocobase/app-plugin-mail/server';
import {
  DEMO_MAIL_ROW,
  createDemoMailProvider,
  demoMailLanguage,
  setDemoMailLanguage,
  type DemoMailStore,
} from './demo-mail.js';
import { demoLanguageOf } from './demo.js';
import {
  followUpAfterTask,
  followUpLead,
  followUpOpportunity,
  approvalsSettled,
} from './feedback.js';
import { agentOn } from './agents.js';
import {
  provisionCrm,
  registerCrmResources,
  crmActor,
} from './authorization.js';
import { CrmService, array, type CrmMessage } from './service.js';
import {
  aiStates,
  LeadEvaluator,
  leadEvaluatorToken,
} from './lead-evaluation.js';
import {
  OpportunityEvaluator,
  opportunityEvaluatorToken,
} from './opportunity-evaluation.js';
import { createCrmUserRoleScope } from './user-roles.js';
import { ApprovalReviewer, approvalReviewerToken } from './approval-review.js';
import {
  scanTaskPreparation,
  TaskPreparer,
  taskPreparerToken,
} from './task-preparation.js';
import { userRoleScopeRegistryToken } from '@nocobase/app-plugin-users/server/tokens';
import { agentsToken } from '@nocobase/app-plugin-agents/server/tokens';
import { aiAvailable, crmModel } from './ai-model.js';
import { CompanySignals, companySignalsToken } from './company-signals.js';
import type { WebSearcher } from './web-research.js';
import { lifecycleRuntimeToken } from '../lifecycles.js';

export const crmToken: ServiceToken<CrmService> =
  createServiceToken<CrmService>('crm/service');

// The Bank of China sync's schedule (boc-rates.ts), registered by CrmProvider
// boot: the morning fetch into the exchange rate history. Exported so its
// target and cron are tested without the whole application.
export function registerExchangeRateSync(
  scheduler: Pick<SchedulerService, 'registerTarget' | 'defineSchedule'>,
  service: CrmService,
  words: typeof scheduleTexts,
  timezone: string,
  warn: (error: unknown) => void = () => undefined,
): void {
  const isObject = (config: unknown) =>
    config !== null && typeof config === 'object' && !Array.isArray(config)
      ? { valid: true as const }
      : { valid: false as const, reason: 'config-must-be-an-object' };
  scheduler.registerTarget({
    type: 'app.crm-exchange-rate-sync',
    title: words.exchangeTarget,
    validate: isObject,
    describe: async () => ({
      targetLabel: words.exchangeTarget,
      description: words.exchangeTargetDescription,
      state: 'ready',
    }),
    start: async () => {
      try {
        const pass = await syncBocRates(service);
        return {
          state: 'completed',
          outcome: 'succeeded',
          result: {
            created: pass.created,
            updated: pass.updated,
            skipped: pass.skipped,
          },
        };
      } catch (error) {
        // The bank's page or the network failed: a warning, and this pass
        // alone ends failed; the other schedules run as ever.
        warn(error);
        return {
          state: 'failed',
          reason: error instanceof Error ? error.message : String(error),
        };
      }
    },
  });
  scheduler.defineSchedule({
    key: 'crm.exchange-rate-sync',
    title: words.exchangeTitle,
    description: words.exchangeDescription,
    schedule: { cron: '0 9 * * *', timezone },
    target: { type: 'app.crm-exchange-rate-sync', config: {} },
  });
}

export default class CrmProvider extends ServiceProvider<Application> {
  public readonly name: string = 'crm/provider';
  // The in-process passes' timers, cleared at shutdown.
  private timers: ReturnType<typeof setInterval>[] = [];
  private followUps?: JobExecutor;
  private unregisterRoleScope?: () => void;
  // The CRM's entries in the notification template directory.
  private releaseNotificationTemplates?: () => void;
  private reminding = false;
  public override register(): void {
    this.app.container
      .resolve(i18nToken)
      .registry.register('crm-notifications', notificationLocales);
    this.app.container.singleton(
      crmToken,
      () =>
        new CrmService(
          this.app.container.resolve(databaseManagerToken),
          this.app.container.resolve(authorizationToken),
          this.app.container.resolve(lifecycleRuntimeToken),
          {
            defaultLocale: toText(
              this.app.config?.get<{ defaultLocale?: string }>('i18n')
                ?.defaultLocale ?? '',
            ),
          },
        ),
    );
    // Changes an agent proposes, carried out once a person confirms them
    // (plans/engine.ts); the AI's follow-ups a confirmed change starts are
    // resolved when it runs.
    this.app.container.singleton(
      crmPlansToken,
      () =>
        new CrmPlans(this.app.container.resolve(crmToken), {
          leads: () => this.app.container.resolve(leadEvaluatorToken),
          opportunities: () =>
            this.app.container.resolve(opportunityEvaluatorToken),
          tasks: () => this.app.container.resolve(taskPreparerToken),
          mail: () =>
            this.app.container.has(mailServiceToken)
              ? this.app.container.resolve(mailServiceToken)
              : undefined,
          mailSent: (userId) =>
            this.app.container.resolve(mailTimelineToken).syncUser(userId),
          whatsapp: () =>
            this.app.container.has(whatsappToken)
              ? this.app.container.resolve(whatsappToken)
              : undefined,
        }),
    );
    // New leads evaluated by the AI (lead-evaluation.ts).
    this.app.container.singleton(
      leadEvaluatorToken,
      () =>
        new LeadEvaluator(
          this.app.container.resolve(crmToken),
          this.app.container,
        ),
    );
    // Deals followed up by the AI (opportunity-evaluation.ts).
    this.app.container.singleton(
      opportunityEvaluatorToken,
      () =>
        new OpportunityEvaluator(
          this.app.container.resolve(crmToken),
          this.app.container,
        ),
    );
    // The mail each record's people exchanged with the team, brought into
    // its timeline (mail-timeline.ts).
    this.app.container.singleton(
      mailTimelineToken,
      () =>
        new MailTimeline(
          this.app.container.resolve(crmToken),
          this.app.container,
        ),
    );
    // The company's WhatsApp number (whatsapp/service.ts).
    this.app.container.singleton(
      whatsappToken,
      () =>
        new WhatsAppService(
          this.app.container.resolve(crmToken),
          this.app.container,
        ),
    );
    // Approval requests reviewed by the AI for their approvers
    // (approval-review.ts).
    this.app.container.singleton(
      approvalReviewerToken,
      () =>
        new ApprovalReviewer(
          this.app.container.resolve(crmToken),
          this.app.container,
        ),
    );
    // Tasks prepared by the AI for their owners (task-preparation.ts).
    this.app.container.singleton(
      taskPreparerToken,
      () =>
        new TaskPreparer(
          this.app.container.resolve(crmToken),
          this.app.container,
        ),
    );
    // The web looked up (company-signals.ts) with the model of the agent
    // whose work it is, whichever it is: the companies' news the Company
    // signals agent's, a new company's particulars the Form capture
    // agent's, a lead's company the Lead follow-up agent's, a deal's
    // company the Opportunity follow-up agent's. The model
    // answers and searches through the Agents plugin's native web search
    // with its model service's own credentials (web-research.ts); none
    // while there is no model at all.
    this.app.container.singleton(
      companySignalsToken,
      () =>
        new CompanySignals(
          this.app.container.resolve(crmToken),
          async (work): Promise<WebSearcher | null> => {
            const model = await crmModel(this.app.container, work).catch(
              () => null,
            );
            if (!model) return null;
            const gateway =
              this.app.container.resolve(agentsToken).models.gateway;
            return {
              service: model.modelService,
              model: model.model,
              languageModel: () => gateway.languageModel(model),
              search: (queries, signal) =>
                gateway.search({
                  model,
                  queries,
                  // No conversation: a session of its own for each search.
                  sessionId: randomUUID(),
                  signal,
                  source: 'agents.webSearch',
                }),
            };
          },
          // A signal worth acting on reaches the company's open deals
          // through their daily pass (deal-signals.ts), not from the check.
          { container: this.app.container },
        ),
    );
    registerCrmResources(this.app.container.resolve(authorizationToken));
  }
  public override async boot(): Promise<void> {
    // The CRM's notification kinds, which deliver() sends and the
    // Notification plugin lists with a synthetic preview
    // (notification-templates.ts).
    this.releaseNotificationTemplates ??= registerCrmNotificationTemplates({
      container: this.app.container,
      i18n: this.app.container.resolve(i18nToken),
    });
    await provisionCrm(
      this.app.container.resolve(authorizationToken),
      this.app.container.resolve(databaseManagerToken),
    );
    // The demo dataset's mailboxes (demo-mail.ts), through the Mail plugin's
    // public provider registry; their messages are the import's.
    if (this.app.container.has(mailProviderRegistryToken)) {
      const service = this.app.container.resolve(crmToken);
      this.app.container.resolve(mailProviderRegistryToken).register(
        createDemoMailProvider(
          async (address) => {
            const row = await service.database
              .query()
              .selectFrom('crmSettings')
              .select('value')
              .where('id', '=', DEMO_MAIL_ROW)
              .executeTakeFirst();
            const value: unknown = row?.value;
            const store = (
              typeof value === 'string' ? JSON.parse(value) : (value ?? {})
            ) as DemoMailStore;
            return store[address.toLowerCase()] ?? [];
          },
          // The label in the demo's language, else the application's.
          () =>
            (
              demoMailLanguage() ??
              toText(
                this.app.config.get<{ defaultLocale?: string }>('i18n')
                  ?.defaultLocale ?? '',
              )
            ).startsWith('zh'),
        ),
      );
      setDemoMailLanguage(await demoLanguageOf(service));
    }
    // The CRM's AI runs while there is a model to ask on the Agents plugin.
    this.app.container.resolve(crmToken).aiCheck = (hasChatModel) =>
      // A configured work falls back to the first offered chat model.
      hasChatModel === undefined
        ? aiAvailable(this.app.container)
        : Promise.resolve(hasChatModel);
    // The daily look over the open leads for what has not happened
    // (lead-signals.ts): a scheduler task, so administrators see each pass,
    // what it started, and may switch it off on the scheduled tasks page.
    // At nine in the morning of the CRM's time zone as it stands at boot.
    if (
      !isDemoMode(this.app.container) &&
      this.app.container.has(schedulerServiceToken)
    ) {
      const scheduler = this.app.container.resolve(schedulerServiceToken);
      const service = this.app.container.resolve(crmToken);
      const settings = await service.settings();
      // The scheduled tasks page shows these as stored, untranslated, so
      // they are in English (schedule-texts.ts).
      const words = scheduleTexts;
      const timezone = settings.timeZone || DEFAULT_TIME_ZONE;
      const isObject = (config: unknown) =>
        config !== null && typeof config === 'object' && !Array.isArray(config)
          ? { valid: true as const }
          : { valid: false as const, reason: 'config-must-be-an-object' };
      scheduler.registerTarget({
        type: 'app.crm-lead-signals',
        title: words.leadTarget,
        validate: isObject,
        // Read on the scheduled tasks page in place of the type's name.
        // Disabled while the agent's daily trigger is off (agents.ts),
        // so its firings are skipped and the scheduled tasks page says why.
        describe: async () => ({
          targetLabel: words.leadTarget,
          description: words.leadTargetDescription,
          state: (await agentOn(service, 'leads', 'daily'))
            ? 'ready'
            : 'disabled',
        }),
        start: async () => {
          const pass = await scanLeadSignals(
            service,
            this.app.container.resolve(leadEvaluatorToken),
          );
          return {
            state: 'completed',
            outcome: 'succeeded',
            result: { checked: pass.checked, started: pass.started },
          };
        },
      });
      scheduler.defineSchedule({
        key: 'crm.lead-signals',
        title: words.leadTitle,
        description: words.leadDescription,
        schedule: { cron: '0 9 * * *', timezone },
        target: { type: 'app.crm-lead-signals', config: {} },
      });
      // The lead pool's daily recall (lead-pool.ts): the stalled leads back
      // to the pool, their owners told the day before, while the setting is
      // on. Half an hour before the lead check, which leaves pooled leads
      // alone.
      scheduler.registerTarget({
        type: 'app.crm-lead-pool-recall',
        title: words.poolTarget,
        validate: isObject,
        // Disabled while the setting is off, so a firing is skipped; the
        // settings page also pauses the task then (useFollowRecallSchedule),
        // so the Schedules page does not count it as needing attention.
        describe: async () => ({
          targetLabel: words.poolTarget,
          description: words.poolTargetDescription,
          state: (await service.settings()).leadPoolRecall
            ? 'ready'
            : 'disabled',
        }),
        start: async () => {
          const pass = await recallStalledLeads(service);
          return {
            state: 'completed',
            outcome: 'succeeded',
            result: {
              checked: pass.checked,
              warned: pass.warned,
              recalled: pass.recalled,
            },
          };
        },
      });
      scheduler.defineSchedule({
        key: 'crm.lead-pool-recall',
        title: words.poolTitle,
        description: words.poolDescription,
        schedule: { cron: '30 8 * * *', timezone },
        target: { type: 'app.crm-lead-pool-recall', config: {} },
      });
      // The same look over the open deals (deal-signals.ts), at the same
      // hour.
      scheduler.registerTarget({
        type: 'app.crm-deal-signals',
        title: words.dealTarget,
        validate: isObject,
        // Disabled while the agent's daily trigger is off (agents.ts),
        // so its firings are skipped and the scheduled tasks page says why.
        describe: async () => ({
          targetLabel: words.dealTarget,
          description: words.dealTargetDescription,
          state: (await agentOn(service, 'opportunities', 'daily'))
            ? 'ready'
            : 'disabled',
        }),
        start: async () => {
          const pass = await scanDealSignals(
            service,
            this.app.container.resolve(opportunityEvaluatorToken),
          );
          return {
            state: 'completed',
            outcome: 'succeeded',
            result: { checked: pass.checked, started: pass.started },
          };
        },
      });
      scheduler.defineSchedule({
        key: 'crm.deal-signals',
        title: words.dealTitle,
        description: words.dealDescription,
        schedule: { cron: '0 9 * * *', timezone },
        target: { type: 'app.crm-deal-signals', config: {} },
      });
      // The attachments nothing uses any more, deleted (file-sweep.ts), at
      // three in the morning, away from the working day.
      scheduler.registerTarget({
        type: 'app.crm-file-sweep',
        title: words.fileTarget,
        validate: isObject,
        describe: async () => ({
          targetLabel: words.fileTarget,
          description: words.fileTargetDescription,
          state: 'ready',
        }),
        start: async () => {
          const pass = await sweepFiles(
            service,
            this.app.container.has(driveManagerToken)
              ? this.app.container.resolve(driveManagerToken)
              : undefined,
          );
          // The files kept because their stored object could not be
          // removed: their rows stay, and the next pass tries again.
          if (pass.failed > 0 && this.app.container.has(loggingToken))
            this.app.container
              .resolve(loggingToken)
              .getLogger('crm-file-sweep')
              .warn(
                {
                  checked: pass.checked,
                  noticed: pass.noticed,
                  kept: pass.kept,
                  removed: pass.removed,
                  failed: pass.failed,
                },
                'attachment sweep could not remove some files from disk; their rows were kept',
              );
          return {
            state: 'completed',
            outcome: 'succeeded',
            result: {
              checked: pass.checked,
              noticed: pass.noticed,
              kept: pass.kept,
              removed: pass.removed,
              failed: pass.failed,
            },
          };
        },
      });
      scheduler.defineSchedule({
        key: 'crm.file-sweep',
        title: words.fileTitle,
        description: words.fileDescription,
        schedule: { cron: '0 3 * * *', timezone },
        target: { type: 'app.crm-file-sweep', config: {} },
      });
      // The global search's AI answers nobody kept, left behind
      // (search-answers.ts), at the same hour.
      scheduler.registerTarget({
        type: 'app.crm-search-answer-sweep',
        title: words.searchTarget,
        validate: isObject,
        describe: async () => ({
          targetLabel: words.searchTarget,
          description: words.searchTargetDescription,
          state: 'ready',
        }),
        start: async () => {
          const pass = await sweepSearchAnswers(
            service,
            this.app.container.resolve(agentsToken).conversations,
            new Date(),
            (error, conversationId) => {
              if (this.app.container.has(loggingToken))
                this.app.container
                  .resolve(loggingToken)
                  .getLogger('crm-search-answers')
                  .warn(
                    { err: error, conversationId },
                    'search answer not swept',
                  );
            },
          );
          return {
            state: 'completed',
            outcome: 'succeeded',
            result: { deleted: pass.deleted, failed: pass.failed },
          };
        },
      });
      scheduler.defineSchedule({
        key: 'crm.search-answer-sweep',
        title: words.searchTitle,
        description: words.searchDescription,
        schedule: { cron: '0 3 * * *', timezone },
        target: { type: 'app.crm-search-answer-sweep', config: {} },
      });
      // The sales documents past their validity date, expired
      // (sales-documents.ts), just after midnight: a document is expired the
      // day after its date, not when someone opens it.
      scheduler.registerTarget({
        type: 'app.crm-sales-document-expiry',
        title: words.salesExpiryTarget,
        validate: isObject,
        describe: async () => ({
          targetLabel: words.salesExpiryTarget,
          description: words.salesExpiryTargetDescription,
          state: 'ready',
        }),
        start: async () => {
          const pass = await service.expireSalesDocuments();
          return {
            state: 'completed',
            outcome: 'succeeded',
            result: {
              checked: pass.checked,
              expired: pass.expired,
              withdrawn: pass.withdrawn,
            },
          };
        },
      });
      scheduler.defineSchedule({
        key: 'crm.sales-document-expiry',
        title: words.salesExpiryTitle,
        description: words.salesExpiryDescription,
        schedule: { cron: '5 0 * * *', timezone },
        target: { type: 'app.crm-sales-document-expiry', config: {} },
      });
      // The day's timed tasks prepared for their owners
      // (task-preparation.ts), at the same hour.
      scheduler.registerTarget({
        type: 'app.crm-task-preparation',
        title: words.taskTarget,
        validate: isObject,
        // Disabled while the agent's daily trigger is off (agents.ts),
        // so its firings are skipped and the scheduled tasks page says why.
        describe: async () => ({
          targetLabel: words.taskTarget,
          description: words.taskTargetDescription,
          state: (await agentOn(service, 'tasks', 'daily'))
            ? 'ready'
            : 'disabled',
        }),
        start: async () => {
          const pass = await scanTaskPreparation(
            service,
            this.app.container.resolve(taskPreparerToken),
          );
          return {
            state: 'completed',
            outcome: 'succeeded',
            result: { checked: pass.checked, started: pass.started },
          };
        },
      });
      scheduler.defineSchedule({
        key: 'crm.task-preparation',
        title: words.taskTitle,
        description: words.taskDescription,
        schedule: { cron: '0 9 * * *', timezone },
        target: { type: 'app.crm-task-preparation', config: {} },
      });
      // The watched companies' news (company-signals.ts), half an hour
      // after the other checks, one company at a time.
      scheduler.registerTarget({
        type: 'app.crm-company-signals',
        title: words.signalTarget,
        validate: isObject,
        // Disabled while the agent's daily trigger is off (agents.ts),
        // so its firings are skipped and the scheduled tasks page says why.
        describe: async () => ({
          targetLabel: words.signalTarget,
          description: words.signalTargetDescription,
          state: (await agentOn(service, 'signals', 'daily'))
            ? 'ready'
            : 'disabled',
        }),
        start: async () => {
          const pass = await this.app.container
            .resolve(companySignalsToken)
            .scan();
          return {
            state: 'completed',
            outcome: 'succeeded',
            result: {
              available: pass.available,
              checked: pass.checked,
              found: pass.found,
              failed: pass.failed,
              // Out of time: the rest wait for tomorrow's pass, first.
              stopped: pass.stopped,
            },
          };
        },
      });
      scheduler.defineSchedule({
        key: 'crm.company-signals',
        title: words.signalTitle,
        description: words.signalDescription,
        schedule: { cron: '0 8 * * *', timezone },
        target: { type: 'app.crm-company-signals', config: {} },
      });
      // The Bank of China's exchange rates, fetched every morning and kept
      // in the exchange rate history (boc-rates.ts): the day's rate of each
      // currency in force without anyone opening the settings.
      registerExchangeRateSync(scheduler, service, words, timezone, (error) => {
        if (this.app.container.has(loggingToken))
          this.app.container
            .resolve(loggingToken)
            .getLogger('crm-exchange-rates')
            .warn({ err: error }, 'exchange rates not synced');
      });
    }
    // The Users page shows and assigns the CRM's roles through this scope.
    if (this.app.container.has(userRoleScopeRegistryToken))
      this.unregisterRoleScope = this.app.container
        .resolve(userRoleScopeRegistryToken)
        .register(
          createCrmUserRoleScope(
            this.app.container.resolve(authorizationToken),
          ),
        );
  }
  public override async start(): Promise<void> {
    const evaluator = this.app.container.resolve(leadEvaluatorToken);
    // Each automatic start runs only while its agent runs on that trigger
    // (agents.ts); a person asking is never switched off.
    const crmService = this.app.container.resolve(crmToken);
    crmService.leadCreated = (by, leadId) =>
      void (async () => {
        if (await agentOn(crmService, 'leads', 'created'))
          await evaluator.request(by, leadId, undefined, 'created');
      })().catch(() => undefined);
    const deals = this.app.container.resolve(opportunityEvaluatorToken);
    const reviewer = this.app.container.resolve(approvalReviewerToken);
    const preparer = this.app.container.resolve(taskPreparerToken);
    const service = this.app.container.resolve(crmToken);
    // The follow-ups run as tasks of the jobs service (follow-up-jobs.ts):
    // kept across a restart, as many at once as `crmFollowUps` allows.
    if (
      !isDemoMode(this.app.container) &&
      this.app.container.has(jobExecutorServiceToken)
    ) {
      const executor = this.app.container
        .resolve(jobExecutorServiceToken)
        .getJobExecutor('crm', FOLLOW_UP_JOBS);
      const FollowUpJob = createFollowUpJob(
        oncePerCard((payload, signal) =>
          payload.entity === 'opportunities'
            ? deals.runEntry(payload.entryId, payload.language, signal)
            : payload.entity === 'approvals'
              ? reviewer.runEntry(payload.entryId, payload.language, signal)
              : payload.entity === 'tasks'
                ? preparer.runEntry(payload.entryId, payload.language, signal)
                : evaluator.runEntry(payload.entryId, payload.language, signal),
        ),
      );
      executor.registerJob(FollowUpJob);
      await executor.setup();
      this.followUps = executor;
      const dispatch = async (
        payload: ConstructorParameters<typeof FollowUpJob>[0],
      ): Promise<void> => {
        await executor.addJob(new FollowUpJob(payload));
      };
      evaluator.useJobs(dispatch);
      deals.useJobs(dispatch);
      reviewer.useJobs(dispatch);
      preparer.useJobs(dispatch);
      // The cards a shutdown cut short left running, queued again: only on
      // the memory queue, which this process alone holds; a shared one
      // (Redis) keeps its tasks through any exit, and another instance may
      // be running them.
      const adapter =
        this.app.config.get<Record<string, { adapter?: string } | undefined>>(
          'jobs',
        )?.[FOLLOW_UP_JOBS]?.adapter ?? 'memory';
      if (adapter === 'memory')
        void runningCards(service.database)
          .then(async (cards) => {
            for (const card of cards) await dispatch(card);
          })
          .catch(() => undefined);
    }
    service.opportunityOpened = (by, id) =>
      void (async () => {
        if (await agentOn(service, 'opportunities', 'opened'))
          await deals.request(by, id, undefined, 'opened');
      })().catch(() => undefined);
    // A task marked done its deal's, or else its lead's, follow-up;
    // a lead's company changed by a person, a follow-up that looks it up.
    service.taskCompleted = (by, task) =>
      void followUpAfterTask(
        service,
        { leads: evaluator, opportunities: deals },
        by,
        task,
      ).catch(() => undefined);
    // An approval submitted, reviewed by the AI for its approver.
    service.approvalSubmitted = (by, approval) =>
      void (async () => {
        if (await agentOn(service, 'approvals', 'submitted'))
          await reviewer.request(by, toText(approval.id));
      })().catch(() => undefined);
    // An approval decided (or withdrawn), its deal followed up again as its
    // owner, who acts on the decision: once, when the last of the approvals
    // submitted with it leaves the queue, and only if one of them was
    // decided rather than all withdrawn.
    service.approvalDecided = (_by, approval) =>
      void (async () => {
        const together = await approvalsSettled(service, approval);
        if (!together) return;
        const deal = await service.database
          .query()
          .selectFrom('crmOpportunities')
          .select(['id', 'ownerId'])
          .where('id', '=', toText(approval.opportunityId))
          .executeTakeFirst();
        if (!deal?.ownerId) return;
        const ownerId = toText(deal.ownerId);
        const owner = crmActor(service.authz, {
          id: ownerId,
          locale: await service.localeOf(ownerId),
        });
        await followUpOpportunity(
          service,
          deals,
          owner,
          toText(deal.id),
          'approvalDecided',
          together,
        );
      })().catch(() => undefined);
    service.leadCompanyChanged = (by, leadId) =>
      void (async () => {
        if (await agentOn(service, 'leads', 'companyChanged'))
          await evaluator.request(by, leadId, undefined, 'companyChanged');
      })().catch(() => undefined);
    // A customer wrote, by mail or on WhatsApp: the lead or the deal is
    // followed up as its owner, unless a card on it is waiting or being
    // worked on.
    const timeline = this.app.container.resolve(mailTimelineToken);
    const customerReplied = (target: { entity: string; id: string }): void =>
      void (async () => {
        const entity = target.entity === 'leads' ? 'leads' : 'opportunities';
        if ((await aiStates(service, [target.id], entity))[target.id]) return;
        const record = await service.database
          .query()
          .selectFrom(entity === 'leads' ? 'crmLeads' : 'crmOpportunities')
          .select('ownerId')
          .where('id', '=', target.id)
          .executeTakeFirst();
        if (!record?.ownerId) return;
        const ownerId = toText(record.ownerId);
        const owner = crmActor(service.authz, {
          id: ownerId,
          locale: await service.localeOf(ownerId),
        });
        if (entity === 'leads')
          await followUpLead(
            service,
            evaluator,
            owner,
            target.id,
            'customerReplied',
          );
        else
          await followUpOpportunity(
            service,
            deals,
            owner,
            target.id,
            'customerReplied',
          );
      })().catch(() => undefined);
    // A read-only demo site (Demo Mode) starts no follow-up: no work runs
    // there beyond what its data shows.
    timeline.customerReplied = (_mailboxOwnerId, target) =>
      isDemoMode(this.app.container) ? undefined : customerReplied(target);
    const whatsapp = this.app.container.resolve(whatsappToken);
    whatsapp.customerReplied = customerReplied;
    whatsapp.publicBasePath = toText(this.app.publicBasePath ?? '');
    service.whatsappRecords = {
      converted: (query, leadId, contactId) =>
        whatsapp.leadConverted(query, leadId, contactId),
      merged: (query, keptId, otherId) =>
        whatsapp.leadsMerged(query, keptId, otherId),
      removed: (query, entity, id) => whatsapp.recordRemoved(query, entity, id),
    };
    // The CRM's messages, sent as in-app notifications (deliver below).
    service.deliver = (message) => this.deliver(message);
    service.whatsappFileReadable = (actor, messageId) =>
      whatsapp
        .mediaFile(actor, messageId)
        .then(() => true)
        .catch(() => false);
    // Plain timers: @nocobase/cron, which ran these passes, was never
    // published to the public npm registry. Each pass skips a tick while
    // the previous one still runs.
    const every = (ms: number, tick: () => Promise<unknown>): void => {
      this.timers.push(
        setInterval(() => void tick().catch(() => undefined), ms),
      );
    };
    // On a read-only demo site (Demo Mode) too: the reminders and the
    // notifications its data queues reach the inbox, and its mailboxes' mail
    // reaches the records' timelines, which a record's Mail tab lists from
    // colleagues' mailboxes. Neither reaches outside the deployment.
    every(30_000, () => this.scan());
    // @temporary(nocobase-official): every mailbox read once a minute until
    // the Mail plugin publishes a server-side change event (mail-timeline.ts).
    every(60_000, () => timeline.syncAll());
    // Request write protection does not cover background work. A demo site
    // keeps WhatsApp's deliveries and media fetching off.
    if (isDemoMode(this.app.container)) return;
    // WhatsApp deliveries read, their media fetched within Meta's five
    // minutes, and the follow-ups of customers gone quiet started.
    every(10_000, () => whatsapp.process());
    // The records' WhatsApp lines a day there were until 2026-10-16, as
    // stretches of conversation; nothing to do once done.
    void whatsapp.upgradeTimeline().catch(() => undefined);
  }
  public override async shutdown(): Promise<void> {
    // A follow-up running is handed back, to run again at the next start.
    await this.followUps?.shutdown();
    this.unregisterRoleScope?.();
    this.unregisterRoleScope = undefined;
    this.releaseNotificationTemplates?.();
    this.releaseNotificationTemplates = undefined;
    for (const timer of this.timers.splice(0)) clearInterval(timer);
  }
  // The recurring pass, every half minute: the tasks about to start.
  private async scan(): Promise<void> {
    await this.remindTasks();
  }
  // Finds the tasks due at a time (not a date alone) about to come and
  // queues a reminder for each recipient; returns how many were queued
  // this pass.
  async remindTasks(): Promise<number> {
    if (this.reminding) return 0;
    this.reminding = true;
    let reminded = 0;
    try {
      const service = this.app.container.resolve(crmToken);
      const query = service.database.query();
      const settings = await service.settings();
      const now = new Date();
      const tasks = await query
        .selectFrom('crmTasks')
        .selectAll()
        .where('status', '=', 'open')
        .where('dueAt', '>=', now.toISOString())
        .where(
          'dueAt',
          '<=',
          new Date(
            now.getTime() + settings.taskReminderMinutes * 60000,
          ).toISOString(),
        )
        .execute();
      // Each reminder is keyed by the task, its start and the recipient,
      // so repeated scans of the same row queue nothing new.
      // A date alone has no hour to be reminded of.
      for (const task of tasks.filter(
        (t) => !isEndOfDay(new Date(toText(t.dueAt)), settings.timeZone),
      ))
        for (const user of new Set([
          task.ownerId,
          ...array(task.internalParticipants),
        ])) {
          if (await service.remindTask(task, toText(user))) reminded += 1;
        }
      return reminded;
    } finally {
      this.reminding = false;
    }
  }
  // Sends one message as an in-app notification of its event's kind
  // (notification-templates.ts), through the Notification plugin's notify():
  // only to an enabled account that may still read the record, the record
  // named as its recipient's pages name it, opening the record. The message's
  // key is the send's idempotency key, so a message already sent (a task's
  // reminder seen again by the next pass) is not sent again. A failure is
  // logged, never thrown at the change that caused it.
  async deliver(message: CrmMessage): Promise<boolean> {
    const service = this.app.container.resolve(crmToken);
    const kind = crmNotificationKindOf(message.event);
    if (!kind || !this.app.container.has(notificationServiceToken))
      return false;
    const notification = this.app.container.resolve(notificationServiceToken);
    const idempotencyKey = `crm:${message.key}`;
    try {
      if (await notification.getByIdempotencyKey(idempotencyKey)) return false;
      const account = await service.database
        .query()
        .selectFrom('user')
        .select('disabledAt')
        .where('id', '=', message.recipientId)
        .executeTakeFirst();
      if (!account || account.disabledAt != null) return false;
      const recipient = crmActor(service.authz, {
        id: message.recipientId,
        locale: await service.localeOf(message.recipientId),
      });
      const record = await service
        .get(recipient, message.entity, message.recordId)
        .catch(() => undefined);
      if (!record) return false;
      const { titles } = await resolveTitles(service, recipient, {
        [message.entity]: [record],
      });
      await notification.notify(kind, {
        to: [message.recipientId],
        data: {
          entity: message.entity,
          name: titles[toText(record.id)] ?? toText(record.name),
        },
        // The record's page, by an application route the router prefixes
        // itself; a company's news opens its whole list of signals.
        target: {
          type: 'route',
          path: `/${message.entity}/${message.recordId}${
            message.event === 'signal' ? '/signals' : ''
          }`,
        },
        // What the inbox's detail shows (notices.ts): the comment a mention
        // or a reply is about, else the record.
        source: message.commentId
          ? { type: 'crm.comment', referenceId: message.commentId }
          : { type: `crm.${message.entity}`, referenceId: message.recordId },
        idempotencyKey,
      });
      return true;
    } catch (error) {
      if (this.app.container.has(loggingToken))
        this.app.container
          .resolve(loggingToken)
          .getLogger('crm-notifications')
          .warn({ error, kind, key: message.key }, 'notification not sent');
      return false;
    }
  }
}
