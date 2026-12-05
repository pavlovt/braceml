// Parses every spec/fixtures/*/input.braceml except the error-* ones and fails on an ERROR or MISSING node.
import { spawnSync } from 'node:child_process';
import { readdirSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';

const root = fileURLToPath(new URL('../../../spec/fixtures/', import.meta.url));
const grammar = fileURLToPath(new URL('..', import.meta.url));
const cli = process.env.TREE_SITTER || 'tree-sitter';
let failed = 0;
let count = 0;
for (const name of readdirSync(root).sort()) {
  const file = join(root, name, 'input.braceml');
  if (name.startsWith('error-') || !existsSync(file)) continue;
  count++;
  const run = spawnSync(cli, ['parse', file], { cwd: grammar, encoding: 'utf8' });
  const out = `${run.stdout}${run.stderr}`;
  if (run.error || /ERROR|MISSING|Failed to load|error C\d+/.test(out.replace(/^Warning:.*$/gm, ''))) {
    failed++;
    console.error(`FAIL ${name}\n${out.split('\n').filter((l) => /ERROR|MISSING|Failed|error/.test(l)).slice(0, 3).join('\n')}`);
  }
}
console.log(`${count - failed} of ${count} fixtures parse without errors`);
process.exit(failed ? 1 : 0);
