import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { BraceMLError } from '@braceml/core';
import { compileHtmlFunction } from '@braceml/html';
import { targets } from './targets.js';
import { rows, supportBlock, targetNames } from './support.js';
import type { TargetName } from './support.js';

const options = { filename: 'input.braceml' };

const compilers: Record<TargetName, (source: string) => unknown> = {
  html: (source) => targets.html.compile(source, options),
  render: (source) => compileHtmlFunction(source),
  svelte: (source) => targets.svelte.compile(source, options),
  react: (source) => targets.react.compile(source, options),
  angular: (source) => targets.angular.compile(source, options),
  vue: (source) => targets.vue.compile(source, options),
  astro: (source) => targets.astro.compile(source, options),
};

const language = readFileSync(fileURLToPath(new URL('../docs/language.md', import.meta.url)), 'utf8');

describe.each(rows)('$construct', (row) => {
  it.each(targetNames)('%s', (target) => {
    const expected = row.cells[target];
    let message: string | undefined;
    try {
      compilers[target](row.source + '\n');
    } catch (err) {
      // a cell may not be a third thing: a construct that doesn't compile gives a BraceML error, not the framework's
      if (!(err instanceof BraceMLError)) throw err;
      message = err.reason;
    }
    expect(message ?? 'ok').toBe(expected ?? 'ok');
  });
});

describe('the table', () => {
  it('has a row for every construct of section 4 of the language reference', () => {
    const sections = [...language.matchAll(/^#### (4\.\d+) /gm)].map((m) => m[1]);
    expect(sections.length).toBeGreaterThan(5);
    const rowSections = new Set(rows.map((r) => r.section));
    expect(sections.filter((s) => !rowSections.has(s))).toEqual([]);
  });

  it('is the one in docs/language.md (pnpm support:update writes it)', () => {
    expect(language).toContain(supportBlock());
  });
});
