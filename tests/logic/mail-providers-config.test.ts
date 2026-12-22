// @vitest-environment node

import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { expect, it } from 'vitest';
import { AppConfig, defaultAppConfigs } from '@nocobase/app-server/config';
import mail from '../../server/config/mail.js';

// The mailbox servers offered without configuration (server/config/mail.ts):
// the common international and Chinese services by IMAP/SMTP, beside the
// demo's;
// config.yml adds others beside them and, by its name, changes one.
async function load(yaml?: string): Promise<AppConfig> {
  const defaults = defaultAppConfigs({ mail });
  const config = new AppConfig();
  const directory = await mkdtemp(path.join(os.tmpdir(), 'mail-providers-'));
  try {
    if (yaml) {
      const file = path.join(directory, 'config.yml');
      await writeFile(file, yaml);
      config.loadFile(file);
    }
    await config.loadAll();
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
  config.mergeDefaults(defaults({} as never));
  config.defineSections(defaults.sections!);
  return config;
}

it('offers the common international and Chinese mailbox servers without configuration', async () => {
  const config = await load();
  expect(await config.validate()).toEqual([]);
  const providers =
    config.get<Record<string, Record<string, unknown>>>('mail.providers');
  expect(Object.keys(providers).sort()).toEqual([
    'aliyun-qiye',
    'crm-demo',
    'fastmail',
    'gmail-imap',
    'icloud-mail',
    'qq-mail',
    'tencent-exmail',
    'yahoo-mail',
    'zoho-mail',
  ]);
  expect(providers['qq-mail']).toEqual({
    type: 'imap-smtp',
    imap: { host: 'imap.qq.com', port: 993, secure: true },
    smtp: { host: 'smtp.qq.com', port: 465, secure: true },
  });
  // iCloud's SMTP takes STARTTLS on 587 alone.
  expect(providers['icloud-mail']?.smtp).toEqual({
    host: 'smtp.mail.me.com',
    port: 587,
    secure: false,
  });
});

it("adds config.yml's servers beside them, and turns one off by its name", async () => {
  const config = await load(
    [
      'mail:',
      '  providers:',
      '    company-mail:',
      '      type: imap-smtp',
      '      imap: { host: imap.example.test, port: 993, secure: true }',
      '      smtp: { host: smtp.example.test, port: 465, secure: true }',
      '    qq-mail:',
      '      type: imap-smtp',
      '      enabled: false',
      '',
    ].join('\n'),
  );
  const providers =
    config.get<Record<string, Record<string, unknown>>>('mail.providers');
  expect(providers['company-mail']?.type).toBe('imap-smtp');
  expect(providers['gmail-imap']?.type).toBe('imap-smtp');
  expect(providers['qq-mail']?.enabled).toBe(false);
});
