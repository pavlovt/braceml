import { describe, expect, it } from 'vitest';
import { type LiteralKind, constRune, constRuneError, skipBalanced, typeArgumentsEnd, walkCode } from '../packages/core/src/scan.js';
import { compile as svelteCompile } from 'svelte/compiler';
import { compileReact } from '../packages/react/src/compiler.js';
import { compileSvelte } from '../packages/svelte/src/index.js';

/** The literals and comments of `code`, as [kind, text]. */
function literals(code: string): [LiteralKind, string][] {
  const found: [LiteralKind, string][] = [];
  walkCode(code, 0, () => {}, { literal: (kind, start, end) => void found.push([kind, code.slice(start, end)]) });
  return found;
}

describe('walkCode literals', () => {
  // regexAllowed looks at the characters before `from` in a few cases (a `>`, `+`, `-` or a keyword that is the
  // first token, and a `.` before it). Callers start after a delimiter (`=`, `{`, `(`, a space), where that makes
  // no difference: a walk from there reads what a walk of the rest of the text alone reads.
  it.each([
    ['x={a / 2 / b} y={/re/.test(s)}', 3],
    ['x={a / 2 / b} y={/re/.test(s)}', 17],
    ['f(in / 2 / b)', 2],
    ['a = in / 2 / b', 3],
    ['a ={-/x/.y}', 4],
    ['{>/x/}', 1],
    ['a=+ /x/y', 2],
    ['a=. /x/y', 2],
    ['(+ /x/y, /z/)', 1],
  ])('reads %j from %i as it reads the rest of the text alone', (code, from) => {
    const found: [LiteralKind, string][] = [];
    walkCode(code, from, () => {}, { literal: (kind, start, end) => void found.push([kind, code.slice(start, end)]) });
    expect(found).toEqual(literals(code.slice(from)));
  });

  it('reads a regex literal holding a quote', () => {
    expect(literals("/'/.test(s)")).toEqual([['regex', "/'/"]]);
  });

  it.each(['a / b / c', '(a) / 2 / (b)', '1 / 2 / 3', 'a++ / 2 / b', '{<b>i</b>} x={<i>y</i>}'])(
    'reads %s as division, not a regex',
    (code) => {
      expect(literals(code)).toEqual([]);
    },
  );

  it.each(['a.in / 2 / b', 'a?.new / 2 / b', 'a . of / 2 / b', '[...new X] / 2 / y'])(
    'reads %s as division: a property named like a keyword is a value',
    (code) => {
      expect(literals(code)).toEqual([]);
    },
  );

  it.each([
    ['return /x/', '/x/'],
    ["x => /'/", "/'/"],
    ['x in /a/', '/a/'],
    ['...new /a/', '/a/'],
  ])('reads a regex in %s', (code, regex) => {
    expect(literals(code)).toEqual([['regex', regex]]);
  });

  it('reads a division after a string', () => {
    expect(literals('"a".length / 2')).toEqual([['string', '"a"']]);
  });

  it.each([
    ["xs.filter(x => /'/.test(x))", "/'/"],
    ['typeof /x/', '/x/'],
    ["/[/']/.test(s)", "/[/']/"],
    ["/\\/'/.test(s)", "/\\/'/"],
  ])('reads a regex in %s', (code, regex) => {
    expect(literals(code)).toEqual([['regex', regex]]);
  });

  it('falls back to a plain / when a line break or the limit comes before the closing /', () => {
    expect(literals('x = /a\nb/')).toEqual([]);
    expect(literals('x = /a\\\nb/')).toEqual([]);
    expect(walkCode('x = /a\n', 0, () => {}).unclosed).toBeUndefined();
    expect(walkCode('x = /a/', 0, () => {}, { to: 6 }).unclosed).toBeUndefined();
  });

  it('reads comments, which hide quotes', () => {
    expect(literals("a /* it's */ + b // don't\n+ c")).toEqual([
      ['comment', "/* it's */"],
      ['comment', "// don't"],
    ]);
  });

  it('reads a template literal with its holes', () => {
    const code = "`a${ `b${c}'` }d`";
    const found: [LiteralKind, number, number, [number, number][]][] = [];
    walkCode(code, 0, () => {}, { literal: (kind, start, end, holes) => void found.push([kind, start, end, holes]) });
    expect(found).toEqual([['template', 0, code.length, [[4, code.indexOf('}d')]]]]);
  });

  it('stops where the literal callback returns true', () => {
    expect(walkCode('a // c', 0, () => {}, { literal: () => true })).toEqual({ end: 2, depth: 0 });
  });
});

describe('walkCode depth', () => {
  it('visits a stray closer with depth 0 and ends with the open depth', () => {
    const seen: [string, number][] = [];
    const r = walkCode('a) + (b', 0, (i, depth) => void seen.push(['a) + (b'[i], depth]));
    expect(seen).toContainEqual([')', 0]);
    expect(r.depth).toBe(1);
  });

  it('gives an opener the depth outside it and its closer the depth inside', () => {
    const seen: [string, number][] = [];
    walkCode('(a)', 0, (i, depth) => void seen.push(['(a)'[i], depth]));
    expect(seen).toEqual([
      ['(', 0],
      ['a', 1],
      [')', 1],
    ]);
  });

  it("doesn't visit the inside of a template", () => {
    const code = '`${a,b}`,c';
    const commas: number[] = [];
    walkCode(code, 0, (i) => void (code[i] === ',' && commas.push(i)));
    expect(commas).toEqual([8]);
  });

  it('skips a backslash and the character after it outside literals', () => {
    const code = "a ? \\'x\\' : 1";
    const seen: string[] = [];
    const r = walkCode(code, 0, (i) => void seen.push(code[i]));
    expect(r.unclosed).toBeUndefined();
    expect(seen.join('')).toBe('a ? x : 1');
  });
});

describe('skipBalanced', () => {
  it.each([
    ["{ a: '}' /* } */ }", 18],
    ["{/}/.test(s)} 'x'", 13],
    ["{`${`}'`}`} 'x'", 11],
    ["{f(} 'x'", 4],
    ["{'a\\\r\nb'}", 9],
  ])('ends %j at %i', (code, end) => {
    const r = skipBalanced(code, 0);
    expect(r.unclosed).toBeUndefined();
    expect(r.end).toBe(end);
  });

  it('reports an unterminated string at its quote', () => {
    expect(skipBalanced("{'abc} 'x'\np 'y'", 0).unclosed).toEqual({
      offset: 9,
      reason: 'Unterminated string in expression',
    });
  });

  it('reports an unclosed bracket at the opener', () => {
    expect(skipBalanced("{ a: 1\np 'y'", 0).unclosed).toEqual({ offset: 0, reason: "Unclosed '{' in expression" });
  });

  it('stops at the limit', () => {
    expect(skipBalanced('{ a } b', 0, 4).unclosed).toEqual({ offset: 0, reason: "Unclosed '{' in expression" });
    expect(skipBalanced("{ 'a' }", 0, 4).unclosed).toEqual({ offset: 2, reason: 'Unterminated string in expression' });
  });
});

describe('walkCode unclosed', () => {
  it.each([
    ['`a${b}', 'Unterminated string in expression'],
    ["'a\nb'", 'Unterminated string in expression'],
    ['/* x', 'Unterminated comment'],
  ])('reports %j', (code, reason) => {
    expect(walkCode(code, 0, () => {}).unclosed).toEqual({ offset: 0, reason });
  });
});

describe('walkCode unclosed comment', () => {
  it('accepts a */ that ends exactly at the limit, and rejects one that passes it', () => {
    expect(walkCode('a /* c */', 0, () => {}, { to: 9 }).unclosed).toBeUndefined();
    expect(walkCode('a /* c */ b', 0, () => {}, { to: 8 }).unclosed).toEqual({ offset: 2, reason: 'Unterminated comment' });
    expect(walkCode('a /* c */ b', 0, () => {}, { to: 7 }).unclosed).toEqual({ offset: 2, reason: 'Unterminated comment' });
  });

  it('does not read past the limit to look for the */', () => {
    // 300 line-bounded scans of a file with a /* and no */: reading to the end of the file each time takes seconds
    const code = '/*' + '*'.repeat(4_000_000);
    const start = performance.now();
    for (let n = 0; n < 300; n++) expect(walkCode(code, 0, () => {}, { to: 10 }).unclosed?.reason).toBe('Unterminated comment');
    expect(performance.now() - start).toBeLessThan(500);
  });
});

describe('typeArgumentsEnd', () => {
  it.each([
    ['<T extends () => void>(a: T)', 22],
    ["<'>' | '<'>", 11],
    ['<Map<string, () => void>>#a', 25],
    ['<User items', -1],
  ])('ends %j at %i', (code, end) => {
    expect(typeArgumentsEnd(code, 0)).toBe(end);
  });
});

describe('constRune', () => {
  it.each([
    ['total = $derived(item.a * 2)', '$derived'],
    ['total = $derived.by(() => item.a)', '$derived.by'],
    ['open = $state({ on: false })', '$state'],
    ['list = $state.raw([])', '$state.raw'],
    ['total=$derived (item.a)', '$derived'],
    ['{ name, tags } = $derived(item)', '$derived'],
    ['a = item.a, b = $derived(item.b)', '$derived'],
    ['a = (x) => x, b = $state(1)', '$state'],
    ['a = $derived(\n  item.a,\n)', '$derived'],
    ['items = $state<Item[]>([])', '$state'],
    ['total = $derived<number>(a + b)', '$derived'],
    ['total = $derived.by<number>(() => a)', '$derived.by'],
    ['list = $state.raw<Item[]>([])', '$state.raw'],
    ['m = $state<Map<string, () => void>>(new Map())', '$state'],
    ['a = x, b = $state<{ a: 1 }>({ a: 1 })', '$state'],
    ['t = $state <number> (1)', '$state'],
  ])('finds the rune in %j', (code, rune) => {
    expect(constRune(code)).toBe(rune);
  });

  it.each([
    'total = item.a',
    'snap = $state.snapshot(x)',
    '{ a = $derived(x) } = y',
    'x == $derived(y)',
    'x === $derived(y)',
    'x >= $derived(y)',
    'a = b ? $derived(c) : d',
    "a = '= $derived(x)'",
    'f = (x = $derived(1)) => x',
    'a = $derivedValue(x)',
    'a = $state<number>',
    'a = $state<number(1)',
    'a = $state < b',
    'snap = $state.snapshot<X>(x)',
    'a = f($state<number>(1))',
  ])('finds no rune in %j', (code) => {
    expect(constRune(code)).toBeNull();
  });

  it('words the error with the rune and the target', () => {
    expect(constRuneError('t = $derived(a)', 'react')).toBe(
      "'$derived' in '@const' is not supported by the 'react' target. Write '@const name = value' without it",
    );
    expect(constRuneError('t = a', 'react')).toBeNull();
  });

  it('words the error for a rune with type arguments', () => {
    expect(constRuneError('t = $derived<number>(a)', 'html')).toBe(
      "'$derived' in '@const' is not supported by the 'html' target. Write '@const name = value' without it",
    );
  });
});

describe('a rune with type arguments in @const', () => {
  const source = (init: string) => `if true {\n  @const items = ${init}\n  p '{items.length}'\n}\n`;

  it.each(['$state<Item[]>([])', '$derived<number>(a + b)', '$derived.by<number>(() => a)'])(
    'prints {const …} on the svelte target, which the Svelte compiler accepts: %s',
    (init) => {
      const out = compileSvelte(source(init), { filename: 'A.braceml' });
      expect(out).toContain(`{const items = ${init}}`);
      expect(out).not.toContain('{@const');
      svelteCompile(`<script lang="ts">let a = 1, b = 2;\ninterface Item {}</script>\n${out}`, { generate: 'client' });
    },
  );

  it('is an error on a target that has no runes', () => {
    const code = source('$state<Item[]>([])');
    expect(() => compileReact(code, { filename: 'A.braceml' })).toThrow(/'\$state' in '@const'/);
  });
});
