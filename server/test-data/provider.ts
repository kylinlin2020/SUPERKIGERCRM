import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import type { Application } from '@nocobase/app-server/application';
import { loggingToken } from '@nocobase/app-server/logging';
import { isDemoMode } from '@nocobase/app-plugin-demo-mode/server';
import { ServiceProvider } from '@nocobase/service-provider';

// Both datasets require an isolated server, even when running a production
// build. Keep all generation out of normal and sample startup.
export default class TestDataProvider extends ServiceProvider<Application> {
  name = 'crm-test-data';

  override async ready(): Promise<void> {
    const { config } = this.app;
    const kind = config.get<'quality' | 'perf'>('app.testData');
    if (kind === undefined) return;
    if (kind === 'perf' && config.get('app.testDataIsolated') !== true)
      throw new Error(
        'Performance test data requires APP_TEST_DATA_ISOLATED=true.',
      );

    const origin = URL.parse(config.get<string>('app.publicOrigin') ?? '');
    if (
      origin?.protocol !== 'http:' ||
      origin.hostname !== '127.0.0.1' ||
      !origin.port ||
      origin.username ||
      origin.password
    )
      throw new Error(
        'Test data requires a 127.0.0.1 HTTP public origin with an explicit port.',
      );
    if (config.get<boolean>('app.sampleData'))
      throw new Error('Test data requires app.sampleData=false.');
    if (isDemoMode(this.app.container))
      throw new Error('Test data requires Demo Mode to be off.');
    if (config.get<string>('drive.disks.local.driver') !== 'fs')
      throw new Error('Test data requires drive.disks.local.driver=fs.');
    if (config.get<string>('drive.default') !== 'local')
      throw new Error('Test data requires the local disk as the default.');
    for (const key of ['jobs.default', 'queue.default', 'scheduler.jobs']) {
      const backend = config.get<string>(key);
      if (backend && backend !== 'memory')
        throw new Error('Test data requires local memory workers.');
    }
    const password = config.get<string>('app.testDataPassword');
    if (!password || password.length < 12 || password.length > 128)
      throw new Error(
        'Set QUALITY_SEED_PASSWORD to a private 12–128 character test password.',
      );

    // The quality runner boots a production build. Check the actual database
    // target, including SQLite's database alias, independently of NODE_ENV.
    const db = config.get<{
      dialect: string;
      database?: string;
      filename?: string;
      host?: string;
    }>('database.connections.main');
    const testName = (name: string) =>
      /^(?:quality(?:[_-][a-z0-9_-]+)?|nbt_[a-z0-9_]+|test_[a-z0-9_]+)$/i.test(
        name,
      ) ||
      (kind === 'perf' && /^perf(?:ormance)?(?:[_-][a-z0-9_-]+)?$/i.test(name));
    const sqliteFile = path.parse(db?.database || db?.filename || '');
    const localTest =
      config.get<string>('database.default') === 'main' &&
      db &&
      (db.dialect === 'sqlite'
        ? ['.sqlite', '.db'].includes(sqliteFile.ext) &&
          testName(sqliteFile.name)
        : ['postgres', 'mysql'].includes(db.dialect) &&
          ['127.0.0.1', '::1', 'localhost'].includes(db.host ?? '') &&
          testName(db.database ?? ''));
    if (!localTest)
      throw new Error(
        `Test data requires a dedicated local test database (${kind} or ${kind}.sqlite).`,
      );

    if (kind === 'perf') {
      if (
        !['127.0.0.1', '::1', 'localhost'].includes(
          config.get<string>('server.host') ?? '',
        )
      )
        throw new Error('Performance test data requires a loopback listener.');
      if (config.get('drive.disks.local.location') !== this.app.paths.storage())
        throw new Error(
          'Performance test data requires storage on the application local disk.',
        );
      const { seedPerformanceData } = await import('./perf/seed.js');
      const { manifest, parameters, ...summary } = await seedPerformanceData(
        this.app,
        password,
      );
      const manifestFile = this.app.paths.storage('performance/manifest.json');
      const paramsFile = this.app.paths.storage('performance/params.json');
      await mkdir(path.dirname(manifestFile), { recursive: true });
      await writeFile(paramsFile, JSON.stringify(parameters, null, 2) + '\n', {
        mode: 0o600,
      });
      await writeFile(manifestFile, JSON.stringify(manifest) + '\n', {
        mode: 0o600,
      });
      this.app.container
        .resolve(loggingToken)
        .getLogger('app')
        .info(
          { ...summary, manifestFile, paramsFile },
          'Loaded performance test data',
        );
      return;
    }
    const { seedQualityData } = await import('./quality/seed.js');
    const { manifest, ...summary } = await seedQualityData(this.app, password);
    const file = this.app.paths.storage('quality/manifest.json');
    await mkdir(path.dirname(file), { recursive: true });
    await writeFile(file, `${JSON.stringify(manifest, null, 2)}\n`, {
      mode: 0o600,
    });
    this.app.container
      .resolve(loggingToken)
      .getLogger('app')
      .info({ ...summary, manifestFile: file }, 'Loaded quality test data');
  }
}
