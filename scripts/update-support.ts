/**
 * Writes the table of tests/support.ts into docs/language.md, between its support markers.
 *   pnpm support:update
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { supportBlock } from '../tests/support.ts';

const file = fileURLToPath(new URL('../docs/language.md', import.meta.url));
const text = readFileSync(file, 'utf8');
const start = text.indexOf('<!-- support:start -->');
const end = text.indexOf('<!-- support:end -->');
if (start === -1 || end === -1) throw new Error('docs/language.md has no support markers');
writeFileSync(file, text.slice(0, start) + supportBlock() + text.slice(end + '<!-- support:end -->'.length));
console.log('docs/language.md updated');
