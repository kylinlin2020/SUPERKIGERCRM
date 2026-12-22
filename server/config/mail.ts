import {
  defineAppConfig,
  envInteger,
  envString,
  type AppConfigFactory,
} from '@nocobase/app-server/config';
import {
  DEFAULT_MAIL_CONFIG,
  type MailConfig,
} from '@nocobase/app-plugin-mail/server';

/**
 * The Mail plugin's section: user mailboxes connected in the CRM, separate from
 * the notification channels under `notification`. Mailbox servers are declared
 * in config.yml under `mail.providers`, keyed by a stable name that connected
 * accounts keep; `config.example.yml` shows the shapes.
 *
 * The plugin's `mailEnvironmentMappings` are written for an application-level
 * environment file this template does not have, so the same variables are
 * declared here, relative to the section, as every other section does.
 */
// A mailbox server reached over TLS: IMAP on 993, SMTP on 465, or on 587
// where the server takes only STARTTLS there.
function imapSmtp(imapHost: string, smtpHost: string, smtpPort = 465) {
  return {
    type: 'imap-smtp',
    imap: { host: imapHost, port: 993, secure: true },
    smtp: { host: smtpHost, port: smtpPort, secure: smtpPort === 465 },
  };
}

const mail: AppConfigFactory<MailConfig> = defineAppConfig({
  defaults: {
    ...DEFAULT_MAIL_CONFIG,
    // After Google or Microsoft authorization the browser returns to the CRM's
    // own accounts page, not the plugin's development page.
    oauthReturnUrl: '/mail/accounts',
    // Every minute rather than the plugin's five, the least it allows: a
    // customer's reply reaches the record's timeline, and starts the AI's
    // follow-up, within a minute or two (mail-timeline.ts).
    automaticSyncIntervalMs: 60_000,
    // The mailbox servers a user may connect to without a deployment
    // configuring any: the common international and Chinese services by
    // IMAP/SMTP (an app password or authorization code rather than OAuth;
    // Outlook.com takes OAuth alone, so it is the Microsoft provider a
    // deployment registers), and the
    // demo dataset's mailboxes (server/providers/crm/demo-mail.ts), a
    // provider of the CRM's own that only the demo import can connect.
    // config.yml's providers are merged beside them, one under the same name
    // overriding the fields it sets (`enabled: false` turns it off). A name
    // is what each connected account keeps, so a name here never changes.
    providers: {
      ...DEFAULT_MAIL_CONFIG.providers,
      'gmail-imap': imapSmtp('imap.gmail.com', 'smtp.gmail.com'),
      'yahoo-mail': imapSmtp('imap.mail.yahoo.com', 'smtp.mail.yahoo.com'),
      'icloud-mail': imapSmtp('imap.mail.me.com', 'smtp.mail.me.com', 587),
      'zoho-mail': imapSmtp('imap.zoho.com', 'smtp.zoho.com'),
      fastmail: imapSmtp('imap.fastmail.com', 'smtp.fastmail.com'),
      'tencent-exmail': imapSmtp('imap.exmail.qq.com', 'smtp.exmail.qq.com'),
      'aliyun-qiye': imapSmtp('imap.qiye.aliyun.com', 'smtp.qiye.aliyun.com'),
      'qq-mail': imapSmtp('imap.qq.com', 'smtp.qq.com'),
      'crm-demo': { type: 'crm-demo' },
    },
  },
  env: {
    MAIL_OAUTH_CALLBACK_URL: envString('oauthCallbackUrl', {
      description:
        'The OAuth callback mail providers redirect to, relative to the base path or absolute.',
    }),
    MAIL_OAUTH_RETURN_URL: envString('oauthReturnUrl', {
      description:
        'The page the browser returns to after mailbox authorization.',
    }),
    MAIL_AUTOMATIC_SYNC_INTERVAL_MS: envInteger('automaticSyncIntervalMs', {
      description:
        'How often connected mailboxes are synchronized, in milliseconds.',
    }),
    MAIL_SYNC_BATCH_SIZE: envInteger('syncBatchSize', {
      description: 'Messages read per synchronization batch.',
    }),
    MAIL_PUSH_WEBHOOK_URL: envString('pushWebhookUrl', {
      description: 'The public base URL of the mail push webhook.',
      required: false,
    }),
    MAIL_PUSH_WEBHOOK_SECRET: envString('pushWebhookSecret', {
      description: 'The secret in the mail push webhook URL.',
      secret: true,
      required: false,
    }),
    MAIL_JOBS: envString('jobs', {
      description: 'The jobs configuration mail synchronization runs on.',
      required: false,
    }),
  },
});

export default mail;
