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
