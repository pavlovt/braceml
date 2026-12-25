import { describe, expect, it } from 'vitest';
import { parse, positionAt } from '../packages/core/src/index.js';
import type { BraceMLError } from '../packages/core/src/index.js';
import { markdownInline, protectMarkdownCode } from '../packages/core/src/markdown.js';
import type { Node, TextNode } from '../packages/core/src/index.js';

// Two inputs took quadratic time: a text with many `{` that never close, and an `md` text with many `*` that
// never close. Each failed search read to the end of the text again (audit S4). With 20000 repeats the old code
// needed about 5 seconds; now it takes a few milliseconds. The bound is far above that for slow machines.

const N = 20000;
const LIMIT_MS = 1000;

function time(run: () => void): number {
  const start = performance.now();
  run();
  return performance.now() - start;
}

describe('inputs that used to take quadratic time', () => {
  it('parses a text with many unclosed braces', () => {
    expect(time(() => parse(`p '${'{'.repeat(N)}'`))).toBeLessThan(LIMIT_MS);
  });

  it('parses a text with many expressions on one line, and on a second line', () => {
    const text = (src: string) => ((parse(src).children[0] as { children: Node[] }).children[0] as TextNode);
    expect(time(() => parse(`p '${'a{b}'.repeat(40000)}'`))).toBeLessThan(LIMIT_MS);
    expect(text(`p '${'a{b}'.repeat(40000)}'`).expressionLocs?.length).toBe(40000);
    const two = text(`p '''\n  ${'a{b}'.repeat(20000)}\n  ${'c{d}'.repeat(20000)}\n  '''`);
    expect(two.expressionLocs?.length).toBe(40000);
    expect(text("p '{a'")).toBeDefined();
  });

  it('parses an md text with many unclosed emphasis markers', () => {
    expect(time(() => parse(`p md'${'*a '.repeat(N)}'`))).toBeLessThan(LIMIT_MS);
  });

  it('parses an md text with many unclosed strong markers', () => {
    expect(time(() => parse(`p md'${'**a '.repeat(N)}'`))).toBeLessThan(LIMIT_MS);
  });

  it('reads the inline Markdown of a text with many unclosed markers', () => {
    const text = (value: string): TextNode => ({ type: 'Text', value, loc: { start: 0, end: value.length } });
    expect(time(() => markdownInline(text('*a '.repeat(N))))).toBeLessThan(LIMIT_MS);
    expect(time(() => markdownInline(text('_a '.repeat(N))))).toBeLessThan(LIMIT_MS);
    expect(time(() => protectMarkdownCode('{'.repeat(N)))).toBeLessThan(LIMIT_MS);
    expect(time(() => protectMarkdownCode('{ '.repeat(N), true))).toBeLessThan(LIMIT_MS);
  });
});

/** the nodes of `p md'…'` or of a whole source, with each element as `<tag>…</tag>` */
function show(source: string): string {
  const one = (node: Node): string => {
    if (node.type === 'Text') return node.value;
    if (node.type === 'Element') return `<${node.name}>${(node.children ?? []).map(one).join('')}</${node.name}>`;
    return `[${node.type}]`;
  };
  return parse(source).children.map(one).join('');
}

// What the code gave before a failed search was remembered, for texts where one search fails and a later one
// succeeds or fails too (taken from the code before the change).
const markdown: [string, string][] = [
  ["{ { } {", "<p>{ { } {</p>"],
  ["{ {a} {", "<p>{ {a} {</p>"],
  ["{ `{` } *x*", "<p>{ `{` } <em>x</em></p>"],
  ["{ \" {} *x*", "<p>{ \" {} <em>x</em></p>"],
  ["{ { `}` } *x*", "<p>{ { <code>}</code> } <em>x</em></p>"],
  ["{{ {a} }", "<p>{{ {a} }</p>"],
  ["{ {{ } {b} *y* *z", "<p>{ {{ } {b} <em>y</em> *z</p>"],
  ["*a **b* c*", "<p><em>a **b</em> c*</p>"],
  ["*a *b* c", "<p><em>a *b</em> c</p>"],
  ["*a *a *a b*", "<p><em>a *a *a b</em></p>"],
  ["**a **b** c", "<p><strong>a **b</strong> c</p>"],
  ["_a _b_ c _d", "<p><em>a _b</em> c _d</p>"],
  ["*a `*` *b* *c", "<p><em>a <code>*</code> *b</em> *c</p>"],
  ["*a \\* b* c", "<p><em>a * b</em> c</p>"],
  ["*a <b>* c*", "<p><em>a <b></em> c*</p>"],
  ["*a *b <i x=\"*\"> c* d", "<p><em>a *b <i x=\"*\"> c</em> d</p>"],
  ["{ *a *b* }", "<p>{ *a *b* }</p>"],
  ["*a {x *} y* z", "<p><em>a {x *} y</em> z</p>"],
  ["__a __b__ c", "<p><strong>a __b</strong> c</p>"],
  ["~~a ~~b~~ c", "<p><del>a ~~b</del> c</p>"],
  ["*a **b** *c", "<p>*a <strong>b</strong> *c</p>"],
];

const texts: [string, string][] = [
  ["p '{ {} {'", "<p>{ {} {</p>"],
  ["p '{{ it\\'s }'", "<p>{{ it's }</p>"],
  ["p '{ { \"}\" } x'", "<p>{ { \"}\" } x</p>"],
  ["p '{ \" {} y'", "<p>{ \" {} y</p>"],
  ["p '{ { } { z'", "<p>{ { } { z</p>"],
  ["p '{{{{ a }} b }'", "<p>{{{{ a }} b }</p>"],
  ["p '{ \\'{\\' } {'", "<p>{ '{' } {</p>"],
  ["p \"{ { 'a' } { 'b' }\"", "<p>{ { 'a' } { 'b' }</p>"],
  ["p \"{ { 'a' } { 'b\"", "<p>{ { 'a' } { 'b</p>"],
  ["p \"{ { 'a } { 'b' } c\"", "<p>{ { 'a } { 'b' } c</p>"],
  ["p \"{ '}' { x } {\"", "<p>{ '}' { x } {</p>"],
  ["p '{ a } { b'", "<p>{ a } { b</p>"],
  ["p '{ \"'\" } x'", "<p>{ \"'\" } x</p>"],
  ["p '{ { \"'\" } { x'", "<p>{ { \"'\" } { x</p>"],
  ["p \"{{ '}' }\"", "<p>{{ '}' }</p>"],
];

describe('the result of the search is unchanged', () => {
  it.each(markdown)("reads md'%s' as before", (text, expected) => {
    expect(show(`p md'${text}'`)).toBe(expected);
  });

  it.each(texts)('reads %s as before', (source, expected) => {
    expect(show(source)).toBe(expected);
  });
  it('collects many recoverable errors', () => {
    const src = Array.from({ length: 40000 }, () => "p 'a' { }}").join('\n');
    const errors: BraceMLError[] = [];
    // this one is linear but not fast: 2 to 5 seconds on a CI runner. A quadratic search would take minutes
    expect(time(() => parse(src, { errors }))).toBeLessThan(20000);
    expect(errors.length).toBe(80000);
  }, 60_000);

  it('finds positions in two large sources that alternate', () => {
    const make = (c: string) => Array.from({ length: 30000 }, (_, i) => `line ${c} ${i} xxxxxxxxxxxxxxxxxxxxxxxxxxxx`).join('\n');
    const [a, b] = [make('a'), make('b')];
    expect(time(() => { for (let i = 0; i < 20000; i++) positionAt(i % 2 ? a : b, i * 7); })).toBeLessThan(LIMIT_MS);
  });
});

// A backtick run with no closing run of its length is text, all of it, and the search goes on after it. Before,
// it went on one backtick later, so a run of 20000 backticks looked for a closer 20000 times, each to the end
// of the text: about a second at 20000, quadratic. Runs of different lengths each looked to the end too.
// The sizes are far past where the old code took seconds; now each takes a few milliseconds (audit 12-20 S6).
describe('backtick runs without a closing run (audit 12-20 S6)', () => {
  const text = (value: string): TextNode => ({ type: 'Text', value, loc: { start: 0, end: value.length } });
  const run = '`'.repeat(100000);
  /** runs of 1 to 1000 backticks, each with a letter after it: no two have the same length */
  const lengths = Array.from({ length: 1000 }, (_, k) => '`'.repeat(k + 1) + 'a').join('');

  it('parses an md text with a long backtick run', () => {
    expect(time(() => parse(`p md'${run}'`))).toBeLessThan(LIMIT_MS);
  });

  it('reads the inline Markdown of long and of many unclosed backtick runs', () => {
    expect(time(() => markdownInline(text(run)))).toBeLessThan(LIMIT_MS);
    expect(time(() => markdownInline(text(lengths)))).toBeLessThan(LIMIT_MS);
    expect(time(() => markdownInline(text('*a ' + run)))).toBeLessThan(LIMIT_MS);
    expect(time(() => markdownInline(text('*a ' + lengths)))).toBeLessThan(LIMIT_MS);
    expect(time(() => protectMarkdownCode(run))).toBeLessThan(LIMIT_MS);
    expect(time(() => protectMarkdownCode(lengths))).toBeLessThan(LIMIT_MS);
    expect(time(() => protectMarkdownCode(run, true))).toBeLessThan(LIMIT_MS);
  });

  it('keeps such a text as written', () => {
    expect(show(`p md'${run}'`)).toBe(`<p>${run}</p>`);
    expect(show(`p md'${lengths}'`)).toBe(`<p>${lengths}</p>`);
  });
});

// The audit read a slice to the end of the text at each `<`, `[` and backtick as quadratic (audit 12-20 S6
// case 3). It is not: a slice of a long string costs no copy in V8, and the patterns fail within a few
// characters. These stay to keep it so.
describe('many `<` and `[` in an md text (audit 12-20 S6)', () => {
  const text = (value: string): TextNode => ({ type: 'Text', value, loc: { start: 0, end: value.length } });
  const M = 100000;

  it.each(['<', '[', '<a x=1 ', "<a x='", '[a](', '[a] '])('reads many %j in linear time', (piece) => {
    const value = piece.repeat(M / piece.length);
    expect(time(() => markdownInline(text(value)))).toBeLessThan(LIMIT_MS);
    expect(time(() => markdownInline(text('*a ' + value)))).toBeLessThan(LIMIT_MS);
    expect(time(() => markdownInline(text('**a ' + value)))).toBeLessThan(LIMIT_MS);
  });

  it('parses an md text with many `<` and `[`', () => {
    expect(time(() => parse(`p md'${'<'.repeat(M)}'`))).toBeLessThan(LIMIT_MS);
    expect(time(() => parse(`p md'${'['.repeat(M)}'`))).toBeLessThan(LIMIT_MS);
  });
});

// Every backtick inside a backtick block looked for the start of its line: a long line of n backticks cost
// n times the length of the line (audit 12-20 WP15). The line start is now tracked as the text is read.
describe('a backtick block with a long line of backticks (audit 12-20 WP15)', () => {
  const B = 100000;
  it.each(['p', 'p md'])('parses `%s` followed by one line of backticks in linear time', (head) => {
    const source = `${head}\`\n  x\n  ${'`'.repeat(B)}\n  \`\n`;
    expect(time(() => parse(source))).toBeLessThan(LIMIT_MS);
  });

  it('parses a long run of escaped backticks and of lines', () => {
    expect(time(() => parse(`p \`\n  ${'\\`'.repeat(B / 2)}\n  \`\n`))).toBeLessThan(LIMIT_MS);
    expect(time(() => parse(`p \`\n${'  a `\n'.repeat(B / 10)}  \`\n`))).toBeLessThan(LIMIT_MS);
  });
});
