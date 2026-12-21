import { describe, expect, it } from 'vitest';
import { compileAngular } from '@braceml/angular';
import { compileSvelte } from '@braceml/svelte';
import { compileVue } from '@braceml/vue';
import { angularToBraceml } from '@braceml/convert/angular';
import { svelteToBraceml } from '@braceml/convert/svelte';
import { vueToBraceml } from '@braceml/convert/vue';
import braceml from '@braceml/eleventy';

// WP19 of the 2026-12-20 audit: a grouped `case 'a', 'b'` and `track` in the converters. Not reproduced: the output is valid.
describe('grouped case through the converters', () => {
  const source = "switch s {\n  case 'a', 'b' {\n    p 'x'\n  }\n  default {\n    i 'd'\n  }\n}\n";
  const back = "if (s) === ('a') || (s) === ('b') {\n  p 'x'\n} else {\n  i 'd'\n}";

  it('Angular: @if with an || test converts back to an if', () => {
    expect(angularToBraceml(compileAngular(source))?.trim()).toBe(back);
  });
  it('Svelte: {#if} with an || test converts back to an if', () => {
    expect(svelteToBraceml(compileSvelte(source))).toContain(back.replace(/\n/g, '\n  '));
  });
  it('Vue: v-if / v-else converts back to an if', () => {
    expect(vueToBraceml(`<template>${compileVue(source)}</template>`)).toContain(back.replace(/\n/g, '\n  '));
  });
  it('Angular: several @case blocks that share a body are a clear error, as Angular has no fall-through', () => {
    expect(() => angularToBraceml("@switch (s) {\n  @case ('a')\n  @case ('b') { <p>x</p> }\n}")).toThrow(/share one body/);
  });
  it('Angular: track with an expression, a function call and `let`', () => {
    expect(angularToBraceml('@for (x of xs; track x.id; let i = $index) { <li>{{x.n}}</li> } @empty { <b>e</b> }')).toContain('each xs as x, i (x.id) {');
    expect(angularToBraceml('@for (x of xs; track trackFn(x)) { <li>{{x.n}}</li> }')).toContain('each xs as x (trackFn(x)) {');
  });
  it('Angular: `track(x.id)` is not Angular syntax and is an error', () => {
    expect(() => angularToBraceml('@for (x of xs; track(x.id)) { <li>{{x.n}}</li> }')).toThrow(/Unrecognized @for loop parameter/);
  });
});

// 3.4 of the audit: a runtime error in an Eleventy page names the file
describe('the Eleventy plugin', () => {
  function plugin() {
    let compile: (source: string, inputPath: string) => (data: Record<string, unknown>) => Promise<string>;
    braceml({
      directories: { includes: '_includes' },
      addTemplateFormats() {},
      addWatchTarget() {},
      addExtension(_name, options) {
        compile = options.compile;
      },
    });
    return compile!;
  }

  it('renders a page', async () => {
    expect(await plugin()("p '{a}'", 'src/page.braceml')({ a: 'hi' })).toContain('<p>hi</p>');
  });

  it('names the page file in an error thrown while rendering', async () => {
    const render = plugin()("p '{a.b.c}'", 'src/page.braceml');
    await expect(render({ a: {} })).rejects.toThrow(/src[\\/]page\.braceml/);
  });

  it('names the file once when the error already has it', async () => {
    const render = plugin()("p 'x'\nUnknownComp x=1", 'src/page.braceml');
    await expect(render({})).rejects.toThrow(/\(src\/page\.braceml:2:1\)$/);
  });
});
