// Copies the server's static assets (server/assets) into dist/server/assets,
// where the compiled server reads them: the CJK font the sales document PDF
// embeds (server/providers/crm/sales-document-pdf.ts resolves it from its own
// directory) and anything else a server file ships beside its code. tsc emits
// only TypeScript, so the build runs this after compiling the server
// (cli/plugins.ts). Paths are taken from this file's place in the application,
// not the working directory, so the script copies the same files wherever it
// is started from.
import { cpSync, existsSync } from 'node:fs';
import { resolve } from 'node:path';

const root = resolve(import.meta.dirname, '../..');
const source = resolve(root, 'server/assets');
const target = resolve(root, 'dist/server/assets');
if (!existsSync(source)) {
  console.error(`No server assets to copy: ${source} does not exist.`);
  process.exit(1);
}
cpSync(source, target, { recursive: true });
console.log(`Copied the server's assets into ${target}.`);
