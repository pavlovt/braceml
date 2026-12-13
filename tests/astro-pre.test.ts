import { describe, expect, it } from 'vitest';
import { parse } from '../packages/core/src/index.js';
import { compileAstro, printAstro } from '../packages/astro/src/index.js';

/** Astro keeps the whitespace of its markup, so anything added inside pre would be shown */
describe('pre and textarea in the astro target', () => {
  it('adds nothing around the elements inside', () => {
    expect(compileAstro("div { pre > code 'x' }")).toBe('<div>\n  <pre><code>x</code></pre>\n</div>\n');
  });

  it('keeps the spaces of texts next to elements', () => {
    expect(compileAstro("pre { 'a  ' b 'c' '  d' }")).toBe('<pre>a  <b>c</b>  d</pre>\n');
    expect(compileAstro("textarea { 'a  ' '{x}' }")).toBe('<textarea>a  {x}</textarea>\n');
  });

  it('adds nothing around a block', () => {
    expect(compileAstro("pre { if a { b 'c' } }")).toBe('<pre>{a ? (<b>c</b>) : null}</pre>\n');
  });

  it('prints the same code with a source map', () => {
    const source = "pre {\n  code '{x}'\n  each rows as row {\n    b '{row}'\n  }\n}";
    const plain = printAstro(parse(source), { source }).code;
    expect(printAstro(parse(source), { source, track: true }).code).toBe(plain);
    expect(plain).not.toContain('\0');
  });
});

describe('blocks as the only child in the astro target', () => {
  it('prints await in an if as a bare expression', () => {
    const out = compileAstro("if a {\n  await p {\n    p 'w'\n  } then v {\n    p '{v}'\n  }\n}");
    expect(out).toMatch(/^\{a \? \(\n\s*\(async \(\) => \{/);
    expect(out).not.toContain('{(async');
    expect(out).not.toMatch(/\(\s*\{\(/);
  });

  it('prints await between siblings in braces', () => {
    const out = compileAstro("div {\n  await p {\n    p 'w'\n  } then v {\n    p '{v}'\n  }\n  p 'x'\n}");
    expect(out).toContain('{(async () => {');
  });

  it('prints svelte:element in an if as a bare expression', () => {
    const out = compileAstro("if a {\n  svelte:element this={tag} 'x'\n}");
    expect(out).not.toMatch(/\(\s*\{\(\(\) =>/);
    expect(out).toContain('const Tag$ = tag;');
  });

  it('prints svelte:element as a child in braces', () => {
    const out = compileAstro("div {\n  svelte:element this={tag} 'x'\n  p 'y'\n}");
    expect(out).toContain('{(() => {');
  });
});

describe('snippets of a component in the astro target', () => {
  it('renders a slot snippet name as a slot', () => {
    const out = compileAstro("Card {\n  snippet header() {\n    h1 'x'\n  }\n}\n@render header()");
    expect(out).toContain('<slot name="header" />');
    expect(out).not.toContain('{header()}');
  });

  it('still calls a snippet declared outside a component', () => {
    const out = compileAstro("snippet row() {\n  p 'x'\n}\n@render row()");
    expect(out).toContain('const row = ');
    expect(out).toMatch(/^\s+row\(\)$/m);
  });
});
