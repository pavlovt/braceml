import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { SKIP } from './mirror.js';

/** `selector: 'a, [b]'` in a decorator: the quote, then the text up to the same quote */
const SELECTOR = /\bselector\s*:\s*(['"`])([^'"`\n]*)\1/g;

/**
 * The element names the components under `dir` declare as their selector, such as `collapsible` for
 * `selector: 'collapsible'`. Only a plain element name counts (`[attr]`, `.class` and `a[b]` don't), and one with
 * a dash is accepted by the parser anyway. A name read from a comment or a string only widens what is accepted:
 * the Angular compiler is the one that knows a component.
 */
export function angularSelectors(dir: string): string[] {
  const names = new Set<string>();
  const walk = (folder: string) => {
    for (const entry of readdirSync(folder, { withFileTypes: true })) {
      const path = join(folder, entry.name);
      if (entry.isDirectory()) {
        if (!SKIP.has(entry.name) && !entry.name.startsWith('.')) walk(path);
      } else if (/\.ts$/.test(entry.name) && !entry.name.endsWith('.d.ts')) {
        const source = readFileSync(path, 'utf8');
        if (!source.includes('@Component')) continue;
        for (const [, , list] of source.matchAll(SELECTOR)) {
          for (const part of list.split(',')) if (/^[a-z][a-z0-9]*$/.test(part.trim())) names.add(part.trim());
        }
      }
    }
  };
  walk(dir);
  return [...names];
}
