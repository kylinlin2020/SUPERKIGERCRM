// @vitest-environment node
import { realpathSync } from 'node:fs';
import path from 'node:path';
import { build } from 'vite';
import { expect, it } from 'vitest';
import { usageCalendar } from '../../scripts/usage-calendar.js';

it('splits the installed usage picker at the popover and keeps only supported calendar languages', async () => {
  const root = path.resolve(import.meta.dirname, '../..');
  const input = realpathSync(
    path.join(
      root,
      'node_modules/@nocobase/app-plugin-agents/client/pages/usage/date-range-picker.tsx',
    ),
  );
  const result = await build({
    configFile: false,
    logLevel: 'silent',
    plugins: [usageCalendar(root)],
    build: {
      write: false,
      minify: false,
      rollupOptions: {
        input,
        preserveEntrySignatures: 'strict',
        // Only the calendar and its locale imports matter here.
        external: [
          /^react$/,
          /^react\//,
          /^@nocobase\//,
          /^lucide-react$/,
          /^cn$/,
          /^@base-ui\//,
        ],
      },
    },
  });
  if (!('output' in result)) throw new Error('Expected one build');
  const chunks = result.output.filter((item) => item.type === 'chunk');
  const calendar = chunks.find((item) => item.isDynamicEntry)!;
  const initial = chunks.filter((item) => item !== calendar);
  expect(initial.flatMap((item) => item.dynamicImports)).toContain(
    calendar.fileName,
  );
  expect(
    initial
      .flatMap((item) => item.moduleIds)
      .some((id) => id.includes('/react-day-picker/')),
  ).toBe(false);
  expect(calendar.moduleIds.some((id) => id.endsWith('/ui/calendar.tsx'))).toBe(
    true,
  );
  expect(calendar.exports).toContain('enUS');
  expect(calendar.exports).toContain('zhTW');
  expect(calendar.exports).not.toContain('ar');
});
