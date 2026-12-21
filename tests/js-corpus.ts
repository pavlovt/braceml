import type { LiteralKind } from '@braceml/core';

// Awkward JavaScript for every consumer of the shared scanner (`walkCode` and `skipBalanced` in core).
// Each case is the code between the braces of `{…}`; the consumers' tests are in js-corpus.test.ts.
// A new scanner bug adds one case here, and every consumer is tested with it.

export interface Case {
  name: string;
  /** the code between the braces */
  code: string;
  /** the strings, template literals, comments and regex literals at the top level, in order, as written */
  literals: [LiteralKind, string][];
  /** the code spans lines, so only consumers that read more than one line run it */
  multiline?: boolean;
  /** what the parser gives for a code with a `->` filter */
  filtered?: string;
  /** the class names `class={code}` gives, when they are not the words of the plain strings */
  classes?: string[];
}

const s = (text: string): [LiteralKind, string] => ['string', text];
const t = (text: string): [LiteralKind, string] => ['template', text];
const c = (text: string): [LiteralKind, string] => ['comment', text];
const r = (text: string): [LiteralKind, string] => ['regex', text];

export const corpus: Case[] = [
  { name: 'a plain expression', code: 'a + b', literals: [] },
  { name: 'a string with a closing brace', code: `x === '}' ? 1 : 2`, literals: [s(`'}'`)] },
  { name: 'a string with an opening brace', code: `x === "{" ? 1 : 2`, literals: [s(`"{"`)] },
  { name: 'both kinds of quote', code: `ok ? 'it"s' : "it's"`, literals: [s(`'it"s'`), s(`"it's"`)] },
  { name: 'an escaped quote', code: `ok ? 'it\\'s' : 'no'`, literals: [s(`'it\\'s'`), s(`'no'`)] },
  { name: 'an escaped backslash before the closing quote', code: `a === 'x\\\\' ? 'p-1' : 'p-2'`, literals: [s(`'x\\\\'`), s(`'p-1'`), s(`'p-2'`)] },
  { name: 'brackets inside strings', code: `[')', ']', '(', '[', '}']`, literals: [s(`')'`), s(`']'`), s(`'('`), s(`'['`), s(`'}'`)] },
  { name: 'a template literal with a hole', code: '`a ${b} c`', literals: [t('`a ${b} c`')], classes: ['a', 'c'] },
  { name: 'a hole with a closing brace in a string', code: "`a ${b ? '}' : 'c'} d`", literals: [t("`a ${b ? '}' : 'c'} d`")], classes: ['a', 'c', 'd'] },
  { name: 'a template literal inside a hole', code: '`${`}`}`', literals: [t('`${`}`}`')], classes: [] },
  { name: 'a hole with an object literal', code: '`${ {a: 1}.a } x`', literals: [t('`${ {a: 1}.a } x`')], classes: ['x'] },
  { name: 'slashes in a string', code: `'http://example.com/a' + b`, literals: [s(`'http://example.com/a'`)], classes: ['http://example.com/a'] },
  { name: 'slashes in a template literal', code: '`http://x/${y}`', literals: [t('`http://x/${y}`')], classes: [] },
  { name: 'a regex with a quote', code: `/'/.test(x) ? 'a' : 'b'`, literals: [r(`/'/`), s(`'a'`), s(`'b'`)] },
  { name: 'a regex with a closing brace', code: `/}/.test(x)`, literals: [r('/}/')] },
  { name: 'a regex with a slash in a class', code: `/[/]'/.test(x)`, literals: [r(`/[/]'/`)] },
  { name: 'a regex after a colon', code: `a ? b : /x}/g.test(c)`, literals: [r('/x}/')] },
  { name: 'a regex after return in an arrow function', code: `() => { return /'/ }`, literals: [r(`/'/`)] },
  { name: 'division, not a regex', code: `a / b / c`, literals: [] },
  { name: 'division after a bracket and an increment', code: `(a) / 2 + i++ / 2 + xs[0] / 2`, literals: [] },
  { name: 'division after a property named like a keyword', code: `a.in / 2 + b.of / 3`, literals: [] },
  { name: 'a block comment with an apostrophe', code: `a /* it's */ + b`, literals: [c(`/* it's */`)] },
  { name: 'a block comment with a closing brace', code: `a /* } */ + b`, literals: [c('/* } */')] },
  { name: 'a block comment with a line comment in it', code: `a /* // */ + 'b'`, literals: [c('/* // */'), s(`'b'`)] },
  { name: 'an object literal', code: `{ a: { b: '}' } }`, literals: [s(`'}'`)], classes: ['a'] },
  { name: 'an arrow function with a block body', code: `() => { return '}' }`, literals: [s(`'}'`)] },
  { name: 'a comparison in angle brackets', code: `a < b && c > d`, literals: [] },
  { name: 'a filter', code: `body -> truncate('}', 3)`, filtered: `truncate(body, '}', 3)`, literals: [s(`'}'`)] },
  { name: 'an unbalanced closer in a string', code: `')' + a`, literals: [s(`')'`)] },
  {
    name: 'a line comment that ends the expression',
    code: `a // it's }\n`,
    literals: [c(`// it's }`)],
    multiline: true,
  },
  {
    name: 'a string after a line comment',
    code: `a // x\n + 'b}'`,
    literals: [c('// x'), s(`'b}'`)],
    multiline: true,
  },
  {
    name: 'a template literal over lines',
    code: '`a\n  ${b}\n`',
    literals: [t('`a\n  ${b}\n`')],
    multiline: true,
    classes: ['a'],
  },
  {
    name: 'a block comment over lines with CRLF',
    code: `a /* x\r\n it's */ + b`,
    literals: [c(`/* x\r\n it's */`)],
    multiline: true,
  },
  {
    name: 'a line comment with CRLF',
    code: `a // it's\r\n + 'b'`,
    literals: [c(`// it's\r`), s(`'b'`)],
    multiline: true,
  },
];
