import { describe, expect, it } from 'vitest';
import { compile, targets } from '../playground/src/lib/compile.js';

// R2 of the 2026-12-20 audit (WP26, Q8): the playground compiles to all six targets, in the browser too
describe('the playground compiler', () => {
  it('offers every target the compilers have', () => {
    expect(targets.map((t) => t.id)).toEqual(['html', 'svelte', 'react', 'vue', 'angular', 'astro']);
  });

  it('compiles static markup to html', () => {
    const result = compile("ul { li 'a' }", 'html');
    expect(result.ok && result.code).toContain('<li>a</li>');
  });

  it.each([
    ['svelte', '{#each items as item (item.id)}'],
    ['react', '.map((item) =>'],
    ['vue', 'v-for'],
    ['angular', '@for (item of items; track item.id)'],
    ['astro', 'Array.from(items ?? [], (item) =>'],
  ] as const)('compiles an each block to %s', (target, expected) => {
    const result = compile("ul {\n  each items as item (item.id) {\n    li '{item.name}'\n  }\n}", target);
    expect(result.ok).toBe(true);
    expect(result.ok && result.code).toContain(expected);
  });

  it.each(['html', 'svelte', 'react', 'vue', 'angular', 'astro'] as const)('reports an error of %s with its line', (target) => {
    const result = compile("p 'ok'\np 'broken", target);
    expect(result.ok).toBe(false);
    expect(!result.ok && result.error.line).toBe(2);
  });
});
