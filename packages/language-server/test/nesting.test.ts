import { describe, expect, it } from 'vitest';
import { TextDocument } from 'vscode-languageserver-textdocument';
import { DiagnosticSeverity } from 'vscode-languageserver';
import { contextAt, getCompletions, getDiagnostics, getDocumentSymbols, getFoldingRanges, getHover } from '../src/index.js';

// Nesting deeper than 200 levels is a diagnostic at the node that goes past the limit, in every kind of
// file. Before, a few thousand levels overflowed the stack and getDiagnostics threw (audit S4, B8).

const LIMIT = 200;

/** `n` nested elements and blocks, one per line */
function nested(n: number): string {
  // an id makes a document symbol
  const heads = ['div', 'if x', 'section#s', 'each xs as x (x)'];
  return Array.from({ length: n }, (_, i) => `${heads[i % heads.length]} {\n`.replace('#s', `#s${i}`)).join('') + '}\n'.repeat(n);
}

/** a document holding `source`, and the line of the document where the source starts */
const documents: Record<string, (source: string) => { document: TextDocument; line: number }> = {
  braceml: (s) => ({ document: TextDocument.create('file:///a.braceml', 'braceml', 1, s), line: 0 }),
  angular: (s) => ({ document: TextDocument.create('file:///a.component.braceml', 'braceml', 1, s), line: 0 }),
  svelte: (s) => ({ document: TextDocument.create('file:///a.svelte', 'svelte', 1, `<template lang="braceml">\n${s}</template>\n`), line: 1 }),
  vue: (s) => ({ document: TextDocument.create('file:///a.vue', 'vue', 1, `<template lang="braceml">\n${s}</template>\n`), line: 1 }),
  astro: (s) => ({ document: TextDocument.create('file:///a.astro', 'astro', 1, `---\n---\n<template lang="braceml">\n${s}</template>\n`), line: 3 }),
  react: (s) => ({
    document: TextDocument.create('file:///a.jsx', 'javascriptreact', 1, `import { braceml } from '@braceml/react';\nconst t = braceml\`\n${s}\`;\n`),
    line: 2,
  }),
};

describe.each(Object.entries(documents))('%s', (name, make) => {
  it(`has no diagnostics at ${LIMIT} levels`, () => {
    const { document } = make(nested(LIMIT));
    expect(getDiagnostics(document)).toEqual([]);
  });

  it(`reports level ${LIMIT + 1} as a diagnostic, also far past the limit`, () => {
    for (const n of [LIMIT + 1, 5000]) {
      const { document, line } = make(nested(n));
      const diagnostics = getDiagnostics(document);
      expect(diagnostics.map((d) => [d.message, d.severity, d.range.start])).toEqual([
        [`Nesting is deeper than ${LIMIT} levels`, DiagnosticSeverity.Error, { line: line + LIMIT, character: 0 }],
      ]);
    }
  });

  // a backtick would end the tagged template of a .jsx file
  it.skipIf(name === 'react')('a template literal nested past the limit is one diagnostic, and not at the limit', () => {
    const tl = (n: number) => '`${'.repeat(n) + 'x' + '}`'.repeat(n);
    expect(getDiagnostics(make(`p title={${tl(LIMIT)}} 'x'\n`).document)).toEqual([]);
    const messages = getDiagnostics(make(`p title={${tl(3000)}} 'x'\n`).document).map((d) => d.message);
    expect(messages).toEqual([`Nesting is deeper than ${LIMIT} levels`]);
  });

  it(`completion, hover, symbols and folding work at ${LIMIT} levels and don't throw past the limit`, () => {
    for (const n of [LIMIT, 5000]) {
      const { document, line } = make(nested(n));
      const inner = { line: line + Math.min(n, LIMIT) - 1, character: 2 };
      getCompletions(document, inner);
      getHover(document, inner);
      contextAt(document.getText(), document.offsetAt(inner));
      const symbols = getDocumentSymbols(document);
      const folds = getFoldingRanges(document);
      if (n === LIMIT) {
        expect(symbols.length).toBeGreaterThan(0);
        expect(folds.length).toBeGreaterThan(0);
      }
    }
  });
});
