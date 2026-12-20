import { describe, expect, it } from 'vitest';
import { BraceMLError, diagnose, format, parse } from '@braceml/core';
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
// 5000 times would overflow the stack (audit 12-20 S6 case 1). It does not: a marker closes at the first
// closing marker of its kind, so an element holds no other of its own kind, and the elements of md text nest
// at most once for each kind (`*`, `_`, `**`, `__`, `~~` and a link) and a code span.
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
    expect(depth(p)).toBeLessThanOrEqual(1 + kinds.length + 2);
    expect(format(source)).toBe(source);
    expect(() => compileHtmlFunction(source)()).not.toThrow();
    // what the language server reports
    expect(diagnose(source)).toEqual([]);
  });

  it('nests each kind once', () => {
    const p = parse(`p md'${chain(kinds, 1)}'\n`).children[0] as { type: string; children?: unknown[] };
    expect(depth(p)).toBe(1 + kinds.length + 1);
  });
});
