import { describe, expect, it } from 'vitest';
import { BraceMLError, parse } from '@braceml/core';
import { compileHtml, compileHtmlFunction } from '@braceml/html';
import { compileSvelte } from '@braceml/svelte';

describe("a component tag with ':'", () => {
  const src = "div {\n  A:B x=1\n}";
  const compilers = {
    parse: (s: string) => parse(s),
    svelte: (s: string) => compileSvelte(s),
    html: (s: string) => compileHtml(s),
    htmlFunction: (s: string) => compileHtmlFunction(s),
  };
  for (const [name, compile] of Object.entries(compilers)) {
    it(`is a BraceMLError with a position in ${name}`, () => {
      try {
        compile(src);
        expect.unreachable();
      } catch (e) {
        expect(e).toBeInstanceOf(BraceMLError);
        expect((e as BraceMLError).line).toBe(2);
        expect((e as BraceMLError).column).toBe(3);
        expect((e as BraceMLError).message).toContain("A component name can't contain ':'");
      }
    });
  }

  it("keeps svelte:element and other lower-case svelte: tags", () => {
    expect(compileSvelte("svelte:element this={t} { 'x' }")).toContain('<svelte:element');
    expect(compileSvelte("svelte:head { title 'x' }")).toContain('<svelte:head>');
  });
});
