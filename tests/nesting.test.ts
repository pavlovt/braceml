import { describe, expect, it } from 'vitest';
import { BraceMLError, diagnose, format, parse, type Node, type TextNode } from '@braceml/core';
import { markdownInline } from '../packages/core/src/markdown.js';
import { compileHtmlFunction } from '@braceml/html';
import { targets } from './targets.js';

// A template nested deeper than 200 levels is a BraceML error at the node that goes past the limit, in the
// parser and so in everything built on it. Before, a few thousand levels overflowed the stack: a RangeError
// from parse, format, every target and the language server (audit S4, B8).

const LIMIT = 200;

/** `n` nested nodes, opened by `heads` in turn, one per line */
function nested(n: number, heads: string[]): string {
  const lines = Array.from({ length: n }, (_, i) => heads[i % heads.length] + ' {\n');
  return lines.join('') + '}\n'.repeat(n);
}

const shapes: Record<string, (n: number) => string> = {
  elements: (n) => nested(n, ['div']),
  blocks: (n) => nested(n, ['if x']),
  'elements and blocks': (n) => nested(n, ['div', 'if x', 'section.c', 'each xs as x (x)']),
};
const data = { x: true, xs: [true] };

function expectLimitError(run: () => unknown, line: number, column: number): void {
  let error: unknown;
  try {
    run();
  } catch (err) {
    error = err;
  }
  expect(error).toBeInstanceOf(BraceMLError);
  expect((error as BraceMLError).reason).toBe(`Nesting is deeper than ${LIMIT} levels`);
  expect([(error as BraceMLError).line, (error as BraceMLError).column]).toEqual([line, column]);
}

describe.each(Object.entries(shapes))('nested %s', (_, shape) => {
  const deepest = shape(LIMIT);
  const tooDeep = shape(LIMIT + 1);

  it(`parses ${LIMIT} levels`, () => {
    let node = parse(deepest).children[0];
    let depth = 1;
    for (;;) {
      const children = node.type === 'Element' ? node.children : node.type === 'If' ? node.branches[0].children : node.type === 'Each' ? node.children : null;
      if (!children?.length) break;
      node = children[0];
      depth++;
    }
    expect(depth).toBe(LIMIT);
  });

  it(`reports level ${LIMIT + 1} where it starts`, () => {
    expectLimitError(() => parse(tooDeep), LIMIT + 1, 1);
  });

  it('records one error when collecting errors, also far past the limit', () => {
    for (const source of [tooDeep, shape(5000)]) {
      const errors: BraceMLError[] = [];
      parse(source, { errors });
      expect(errors.map((e) => [e.reason, e.line, e.column])).toEqual([[`Nesting is deeper than ${LIMIT} levels`, LIMIT + 1, 1]]);
    }
  });

  it(`formats ${LIMIT} levels, and the result formats to itself`, () => {
    const once = format(deepest);
    expect(format(once)).toBe(once);
  });

  it(`format reports level ${LIMIT + 1}`, () => {
    expectLimitError(() => format(tooDeep), LIMIT + 1, 1);
    expect(() => format(shape(5000))).toThrow(BraceMLError);
  });

  describe.each(Object.keys(targets))('target %s', (name) => {
    const target = targets[name];

    // the html target prints static pages, without blocks: the html renderer below has them
    it.skipIf(name === 'html' && deepest.includes('if x'))(`compiles ${LIMIT} levels`, async () => {
      const output = target.compile(deepest, { filename: 'input.braceml' });
      await target.check?.run(output, 'no-such-fixture-dir', 'nested');
    });

    it(`reports level ${LIMIT + 1}`, () => {
      expectLimitError(() => target.compile(tooDeep, { filename: 'input.braceml' }), LIMIT + 1, 1);
      expect(() => target.compile(shape(5000), { filename: 'input.braceml' })).toThrow(BraceMLError);
    });
  });

  it(`the html renderer renders ${LIMIT} levels and reports level ${LIMIT + 1}`, () => {
    const html = compileHtmlFunction(deepest)(data) as string;
    expect(html.match(/<(div|section)\b/g)?.length).toBe(deepest.match(/^(div|section)/gm)?.length);
    expectLimitError(() => compileHtmlFunction(tooDeep), LIMIT + 1, 1);
  });
});

describe("a chain of '>'", () => {
  const chain = (n: number) => 'div > '.repeat(n - 1) + "span 'x'\n";

  it(`parses ${LIMIT} levels and reports level ${LIMIT + 1} where it starts`, () => {
    expect(() => parse(chain(LIMIT))).not.toThrow();
    expectLimitError(() => parse(chain(LIMIT + 1)), 1, 1 + 'div > '.length * LIMIT);
  });
});

describe('template literals and arrays in an expression (audit S12, B13)', () => {
  const tl = (n: number) => '`${'.repeat(n) + 'x' + '}`'.repeat(n);
  const arr = (n: number) => '['.repeat(n) + "'a'" + ']'.repeat(n);
  const src = (expression: string) => `p title={${expression}} 'x'\n`;

  it(`parses and formats ${LIMIT} nested template literals`, () => {
    expect(() => parse(src(tl(LIMIT)))).not.toThrow();
    expect(() => format(src(tl(LIMIT)))).not.toThrow();
  });

  it('reports a template literal nested deeper, once', () => {
    for (const n of [LIMIT + 1, 3000]) {
      const source = src(tl(n));
      expect(() => parse(source)).toThrow(BraceMLError);
      expect(() => format(source)).toThrow(BraceMLError);
      if (n === LIMIT + 1) expectLimitError(() => parse(source), 1, 610);
      const errors: BraceMLError[] = [];
      parse(source, { errors });
      expect(errors.map((e) => e.reason)).toEqual([`Nesting is deeper than ${LIMIT} levels`]);
    }
    const object = `p title={${'{a:`${'.repeat(3000) + 'x' + '}`}'.repeat(3000)}} 'x'\n`;
    const errors: BraceMLError[] = [];
    parse(object, { errors });
    expect(errors.map((e) => e.reason)).toEqual([`Nesting is deeper than ${LIMIT} levels`]);
  });

  it('falls back to literal text in quoted text, which does not throw', () => {
    expect(() => parse(`p '{${tl(3000)}}'\n`)).not.toThrow();
  });

  it('the html renderer limits the brackets of an expression to 500 levels, on every Node version and platform', () => {
    // one more level around the array: the `(…)` the renderer checks an expression in
    expect(compileHtmlFunction(`p class={${arr(499)}} 'x'\n`)()).toBe('<p class="a">x</p>\n');
    expect(() => compileHtmlFunction(`p class={${arr(500)}} 'x'\n`)).toThrow('Brackets in an expression nest deeper than 500 levels');
    // a bracket in a string is text, and brackets side by side don't nest
    expect(() => compileHtmlFunction(`p title={'${'['.repeat(600)}' + ${'[1]'.repeat(600)}} 'x'\n`)).not.toThrow();
  });

  it('the html renderer reports a deep array at the element, not as a RangeError', () => {
    expect(compileHtmlFunction(`p class={${arr(200)}} 'x'\n`)()).toBe('<p class="a">x</p>\n');
    try {
      expect(compileHtmlFunction(`p class={${arr(2000)}} 'x'\n`, { filename: 'v.braceml' })()).toContain('<p');
    } catch (e) {
      expect(e).toBeInstanceOf(BraceMLError);
      expect([(e as BraceMLError).filename, (e as BraceMLError).line, (e as BraceMLError).column]).toEqual(['v.braceml', 1, 3]);
    }
  });
});

// The audit read the inline Markdown of an `md` text as recursing without a limit, so that `* **` repeated
// 5000 times would overflow the stack (audit 12-20 S6 case 1). Those inputs nest a few levels: a marker closes
// at the first closing marker of its kind. That is no bound, though: the text of an element is read again on
// its own, where a backtick run whose partner is outside it no longer opens a code span, so a marker the outer
// search skipped can open or close inside (review R2 of WP6 found depth 9, and 12 by searching). So the reader
// counts the levels: past MAX_NESTING (200) the rest of the text stays text, as written.
describe('inline Markdown in an md text (audit 12-20 S6)', () => {
  const depth = (node: { type: string; children?: unknown[] }): number =>
    node.type === 'Element' ? 1 + Math.max(0, ...(node.children as { type: string }[]).map(depth)) : 0;
  /** markers that open in turn and close in reverse, `k` times each */
  const chain = (markers: string[], k: number): string => {
    const all = Array.from({ length: k }, () => markers).flat();
    return all.map((m) => `${m}a `).join('') + '`z`' + [...all].reverse().map((m) => ` a${m}`).join('');
  };
  const kinds = ['*', '__', '~~', '_', '**'];

  it.each([
    ['* **', '* **'.repeat(5000)],
    ['** *', '** *'.repeat(5000)],
    ['*a __a ~~a _a **a', chain(kinds, 1000)],
    ['[*a ](u)', '[*a ](u)'.repeat(5000)],
  ])("parses and formats %j repeated", (_, text) => {
    const source = `p md'${text}'\n`;
    const p = parse(source).children[0] as { type: string; children?: unknown[] };
    expect(depth(p)).toBeLessThanOrEqual(1 + LIMIT);
    expect(format(source)).toBe(source);
    expect(() => compileHtmlFunction(source)()).not.toThrow();
    // what the language server reports
    expect(diagnose(source)).toEqual([]);
  });

  it('nests each kind once', () => {
    const p = parse(`p md'${chain(kinds, 1)}'\n`).children[0] as { type: string; children?: unknown[] };
    expect(depth(p)).toBe(1 + kinds.length + 1);
  });

  it('can nest a kind more than once, past the old claim of 1 + 5 + 2 levels', () => {
    const source = "p md'_*[`]()_*******~~*[`)`]()*~~**_`*_'\n";
    const p = parse(source).children[0] as { type: string; children?: unknown[] };
    expect(depth(p)).toBe(9);
    expect(format(source)).toBe(source);
    expect(() => compileHtmlFunction(source)()).not.toThrow();
  });

  /** an md text node, as the parser makes it */
  const textNode = (value: string): TextNode => ({ type: 'Text', value, lang: 'md', loc: { start: 0, end: value.length } }) as TextNode;
  const nodesDepth = (nodes: Node[]) => Math.max(0, ...nodes.map((n) => depth(n as { type: string; children?: unknown[] })));

  it('stops at the limit it is given, and keeps the rest as text', () => {
    const text = '*a **b _c [d `e` ~~f~~](u) c_ b** a*';
    expect(nodesDepth(markdownInline(textNode(text)))).toBe(5);
    for (const limit of [0, 1, 2, 4]) {
      const nodes = markdownInline(textNode(text), limit);
      expect(nodesDepth(nodes), `limit ${limit}`).toBe(limit);
      // nothing is lost: the text past the limit is the text as written
      const flat = (ns: Node[]): string => ns.map((n) => (n.type === 'Text' ? n.value : n.type === 'Element' ? flat(n.children ?? []) : '')).join('');
      expect(flat(nodes).replace(/[*_~`[\]()u ]/g, ''), `limit ${limit}`).toBe('abcdefcba');
    }
    expect(markdownInline(textNode(text), 0)).toEqual([expect.objectContaining({ type: 'Text', value: text })]);
  });

  it(`keeps random marker soup within ${LIMIT} levels, without throwing`, () => {
    // a fixed seed, so a failure can be run again
    let seed = 12;
    const random = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
    const alphabet = ['*', '**', '_', '__', '~~', '`', '``', '[', '](', ')', '](u)', 'a', ' ', '\\'];
    let deepest = 0;
    for (let n = 0; n < 3000; n++) {
      const text = Array.from({ length: 2 + Math.floor(random() * 40) }, () => alphabet[Math.floor(random() * alphabet.length)]).join('');
      const nodes = markdownInline(textNode(text));
      deepest = Math.max(deepest, nodesDepth(nodes));
      expect(nodesDepth(markdownInline(textNode(text), 3)), text).toBeLessThanOrEqual(3);
    }
    expect(deepest).toBeGreaterThan(2);
    expect(deepest).toBeLessThanOrEqual(LIMIT);
  });

  // The parser passes the levels left to markdownInline, so that an md text deep in a template adds no more than
  // the template may still nest: with MAX_NESTING given each time, a `p` at level 200 held 5 more (audit 12-20 WP6 follow-up)
  it(`keeps a deep md text within ${LIMIT} levels in all`, () => {
    const text = '*a **b _c [d `e` ~~f~~](u) c_ b** a*';
    const wrap = (n: number, inner: string) => 'div {\n'.repeat(n) + inner + '\n' + '}\n'.repeat(n);
    // the text nests 5 levels on its own
    for (const [above, inner, total] of [
      [LIMIT - 1, `p md'${text}'`, LIMIT],
      [LIMIT - 2, `p md'${text}'`, LIMIT],
      [LIMIT - 1, `md'${text}'`, LIMIT],
      [LIMIT - 4, `p md'${text}'`, LIMIT],
      [LIMIT - 6, `p md'${text}'`, LIMIT],
      [LIMIT - 10, `p > em md'${text}'`, LIMIT - 3],
    ] as const) {
      const source = wrap(above, inner);
      const root = parse(source).children[0] as { type: string; children?: unknown[] };
      expect(depth(root), `${above} ${inner}`).toBe(total);
      expect(() => compileHtmlFunction(source)(), `${above} ${inner}`).not.toThrow();
    }
  });
});
