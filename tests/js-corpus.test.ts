import { describe, expect, it } from 'vitest';
import { classNames, format, parse, skipBalanced, splitInterpolation, walkCode } from '@braceml/core';
import type { ElementNode, LiteralKind } from '@braceml/core';
import { interpolate } from '@braceml/react/compiler';
import { contextAt } from '../packages/language-server/src/index.js';
import { matchingClose } from '../packages/language-server/src/navigation.js';
import { corpus } from './js-corpus.js';
import type { Case } from './js-corpus.js';

// Every consumer of the shared scanner reads every case of the corpus: the scanner itself, the parser, the
// formatter, the class scanner, interpolation, the React printer and the language server.

const crlf = (k: Case) => k.code.includes('\r');

/** the words of the plain strings, which is what `class={code}` gives when a case doesn't say */
const stringWords = (k: Case) =>
  [
    ...new Set(
      k.literals
        .filter(([kind]) => kind === 'string')
        .flatMap(([, text]) => text.slice(1, -1).split(/\s+/))
        .filter((w) => w && !/[{}$]/.test(w)),
    ),
  ].sort();

const element = (source: string): ElementNode => {
  const [node] = parse(source, { allowUnknownTags: true }).children;
  if (node.type !== 'Element') throw new Error('not an element');
  return node;
};

const unescape = (code: string) => code.replace(/\\(['"\\])/g, '$1');

describe.each(corpus)('$name', (k) => {
  const wrapped = `{${k.code}}`;
  /** what the parser keeps: the code, with a filter written as a call */
  const parsed = k.filtered ?? k.code;

  it('walkCode finds the literals and ends at depth 0', () => {
    const found: [LiteralKind, string][] = [];
    const scan = walkCode(k.code, 0, () => false, {
      literal(kind, start, end) {
        found.push([kind, k.code.slice(start, end)]);
      },
    });
    expect(found).toEqual(k.literals);
    expect(scan.unclosed).toBeUndefined();
    expect(scan.depth).toBe(0);
    expect(scan.end).toBe(k.code.length);
  });

  it('skipBalanced and matchingClose find the closing brace', () => {
    const source = `${wrapped} tail`;
    const scan = skipBalanced(source, 0);
    expect(scan.unclosed).toBeUndefined();
    expect(scan.end).toBe(wrapped.length);
    expect(matchingClose(source, 0)).toBe(wrapped.length - 1);
  });

  it('the parser reads the expression of an attribute whole, in a group', () => {
    const el = element(`div(\n  a={${k.code}}\n  b=1\n)`);
    expect(el.attributes.map((a) => ('name' in a ? a.name : '...'))).toEqual(['a', 'b']);
    const a = el.attributes[0];
    expect(a.kind === 'expression' && a.expression.trim()).toBe(parsed.trim());
  });

  // a skipped test would show in CI as a skip, so the cases that span lines just don't register these
  if (!k.multiline) {
    describe('on one line', () => {
      it('the parser reads the expression of an attribute whole', () => {
        const el = element(`p a={${k.code}} b=1`);
        expect(el.attributes.map((a) => ('name' in a ? a.name : '...'))).toEqual(['a', 'b']);
        const a = el.attributes[0];
        expect(a.kind === 'expression' && a.expression.trim()).toBe(parsed.trim());
      });

      it('the parser reads an expression in a text whole', () => {
        const el = element(`p 'x ${wrapped} y'`);
        expect(el.children).toHaveLength(1);
        // text escapes work inside the braces too (language.md), so `\'` is `'` in the value
        expect(el.children?.[0]).toMatchObject({ type: 'Text', value: `x {${unescape(parsed)}} y` });
      });

      it('format keeps the expression as written', () => {
        expect(format(`p a=${wrapped} b=1`)).toBe(`p a=${wrapped} b=1\n`);
      });

      it('classNames reads the strings of class={…}', () => {
        const found = classNames(`<template lang="braceml">\np class=${wrapped}\n</template>`, 'svelte');
        expect(found).toEqual((k.classes ?? stringWords(k)).slice().sort());
      });

      it('splitInterpolation finds one expression', () => {
        expect(splitInterpolation(`a ${wrapped} b`)).toEqual([
          { kind: 'text', value: 'a ' },
          { kind: 'expression', value: k.code },
          { kind: 'text', value: ' b' },
        ]);
      });

      it('the React printer keeps the expression in a template literal', () => {
        expect(interpolate(`a ${wrapped} b`)).toBe('`a ${' + k.code + '} b`');
      });

      it('the language server is inside the expression before its closing brace and outside after it', () => {
        const head = `p a={${k.code}`;
        expect(contextAt(head, head.length)).toEqual({ kind: 'none' });
        const after = `${head}} `;
        expect(contextAt(after, after.length)).toMatchObject({ kind: 'attribute' });
      });
    });
  }
});

it('the corpus has cases with CRLF, which only the consumers that read lines run', () => {
  expect(corpus.filter(crlf).length).toBeGreaterThan(0);
  expect(corpus.filter(crlf).every((k) => k.multiline)).toBe(true);
});
