import { describe, expect, it } from 'vitest';
import { parse, BraceMLError } from '@braceml/core';
import { compileAngular } from '../packages/angular/src/index.js';
import { compileAstro } from '../packages/astro/src/index.js';
import { compileHtml } from '../packages/html/src/index.js';
import { compileReact } from '../packages/react/src/compiler.js';
import { compileSvelte } from '../packages/svelte/src/index.js';
import { compileVue } from '../packages/vue/src/index.js';

const targets = { svelte: compileSvelte, react: compileReact, astro: compileAstro, vue: compileVue, angular: compileAngular } as Record<string, (s: string, o: { filename: string }) => string>;
const reason = (fn: () => unknown) => {
  try {
    fn();
  } catch (e) {
    return (e as BraceMLError).reason;
  }
  return null;
};

describe('a hyphenated class: or style: shorthand', () => {
  it.each(["a class:is-active 'x'", "a style:font-size 'x'", "a style:--x 'x'"])('is an error in the parser: %s', (src) => {
    expect(reason(() => parse(src))).toMatch(/shorthand .* is not a name/);
  });

  it('allows a name, a value and the important modifier', () => {
    expect(() => parse("a class:on style:color style:width|important style:font-size={x} class:is-active={y} 'x'")).not.toThrow();
  });
});

describe('style:x|important outside svelte', () => {
  const src = "a style:color|important=red 'x'";
  it.each(['react', 'astro', 'vue', 'angular'])('is an error in %s', (name) => {
    expect(reason(() => targets[name](src, { filename: 'i.braceml' }))).toMatch(/'\|important'.*svelte/);
  });
  it('is an error in the html markup printer', () => {
    expect(reason(() => compileHtml(src, { filename: 'i.braceml' }))).toMatch(/'\|important'.*svelte/);
  });
  it('passes through in svelte', () => {
    expect(targets.svelte(src, { filename: 'i.braceml' })).toContain('style:color|important');
  });
});
