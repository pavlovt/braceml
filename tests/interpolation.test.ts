import { describe, expect, it } from 'vitest';
import { BraceMLError, hasInterpolation, parse, parseProps, splitInterpolation, splitList } from '@braceml/core';
import { compileHtmlFunction } from '@braceml/html';
import { applyFilters } from '../packages/core/src/interpolation.js';

const text = (value: string) => ({ kind: 'text', value });
const expr = (value: string) => ({ kind: 'expression', value });

describe('splitInterpolation', () => {
  it('reads a property named like a keyword before a division', () => {
    expect(splitInterpolation('{s.new / 2} and {t / 3}')).toEqual([
      { kind: 'expression', value: 's.new / 2' },
      { kind: 'text', value: ' and ' },
      { kind: 'expression', value: 't / 3' },
    ]);
  });

  it('splits literal text and expressions', () => {
    expect(splitInterpolation('Hi {name}!')).toEqual([text('Hi '), expr('name'), text('!')]);
    expect(splitInterpolation('{a}{b}')).toEqual([expr('a'), expr('b')]);
    expect(splitInterpolation('plain')).toEqual([text('plain')]);
    expect(splitInterpolation('')).toEqual([]);
  });

  it('keeps nested braces inside an expression', () => {
    expect(splitInterpolation('{ {a: {b: 1}}.a } x')).toEqual([expr(' {a: {b: 1}}.a '), text(' x')]);
  });

  it('skips braces and quotes inside strings', () => {
    expect(splitInterpolation(`{x ? '}' : "{"}`)).toEqual([expr(`x ? '}' : "{"`)]);
    expect(splitInterpolation(`{'it\\'s }'}`)).toEqual([expr(`'it\\'s }'`)]);
  });

  it("handles a ' inside the braces", () => {
    expect(splitInterpolation(`Don't {x ? 'a' : 'b'}`)).toEqual([text(`Don't `), expr(`x ? 'a' : 'b'`)]);
  });

  it('skips template literals and their holes', () => {
    expect(splitInterpolation('{`a}${ {b: 1}.b }`} c')).toEqual([expr('`a}${ {b: 1}.b }`'), text(' c')]);
  });

  it('skips regex literals and comments', () => {
    expect(splitInterpolation('a {/}/.test(s)} b')).toEqual([text('a '), expr('/}/.test(s)'), text(' b')]);
    expect(splitInterpolation('{a /* } */}')).toEqual([expr('a /* } */')]);
  });

  it('treats an unclosed brace as text', () => {
    expect(splitInterpolation('a {b')).toEqual([text('a {b')]);
    expect(hasInterpolation('a {b')).toBe(false);
    expect(hasInterpolation('a {b}')).toBe(true);
  });
});

describe('applyFilters', () => {
  it('writes each filter as a call, with the value first', () => {
    expect(applyFilters('title -> upper')).toBe('upper(title)');
    expect(applyFilters(' d -> date("short") ')).toBe('date(d, "short")');
    expect(applyFilters('body -> strip -> truncate(120, end)')).toBe('truncate(strip(body), 120, end)');
    expect(applyFilters('a || b -> fmt.upper()')).toBe('fmt.upper(a || b)');
    expect(applyFilters('x\n  -> f(g(1), [2])')).toBe('f(x, g(1), [2])');
  });

  it('leaves alone what is not a filter', () => {
    for (const code of ['i-->0', "'a -> b'", '`a -> ${b}`', 'x /* -> y */', 'f(a -> b)', '[1, (x) => x]', "/'/.test(s)"]) {
      expect(applyFilters(code)).toBe(code);
    }
  });

  it('reads regex literals and comments in the value, and dotted names', () => {
    expect(applyFilters("/'/.test(s) -> f")).toBe("f(/'/.test(s))");
    expect(applyFilters('/[)]/.test(s) -> f')).toBe('f(/[)]/.test(s))');
    expect(applyFilters('x -> a.b')).toBe('a.b(x)');
  });

  it('rejects a filter name that ends in a dot or has an empty part', () => {
    for (const code of ['x -> a.', 'x -> a..b']) {
      expect(() => applyFilters(code)).toThrow("A filter after '->' must be a name or a call");
    }
  });

  it('rejects what is not a name or a call', () => {
    for (const code of ['x -> ', '-> f', 'x -> 1', 'x -> f(a) + g(b)', 'x -> y => y', 'c ? x -> f : y']) {
      expect(() => applyFilters(code)).toThrow("A filter after '->' must be a name or a call");
    }
  });

  it('calls functions from the data or the globals in a render function', () => {
    const render = compileHtmlFunction("p title={name -> up} '{name -> up -> wrap(2)}'", { strict: true });
    const globals = { up: (s: string) => s.toUpperCase(), wrap: (s: string, n: number) => s.repeat(n) };
    expect(render({ name: 'ab' }, globals)).toBe('<p title="AB">ABAB</p>\n');
  });

  it('is applied by the parser, except with keepComments, and reports where it fails', () => {
    const source = "p title={a -> f} '{b -> g}'";
    expect(parse(source).children[0]).toMatchObject({ attributes: [{ expression: 'f(a)' }], children: [{ value: '{g(b)}' }] });
    expect(parse(source, { keepComments: true }).children[0]).toMatchObject({ children: [{ value: '{b -> g}' }] });
    expect(() => parse("div {\n  p '{b -> 1}'\n}", { filename: 'x.braceml' })).toThrow(/x\.braceml:2:\d+/);
    // the error covers the expression, not the attribute or the text
    const errors: BraceMLError[] = [];
    parse("p title={a -> 1} '{ b -> 2 }'", { errors });
    expect(errors.map((e) => [e.offset, e.endOffset])).toEqual([[9, 15], [20, 26]]);
    // script and style text is raw
    expect(parse("script 'a({ b -> c })'").children[0]).toMatchObject({ children: [{ value: 'a({ b -> c })' }] });
  });
});

describe('splitList', () => {
  it('reads regex literals and comments, so a comma inside them does not split', () => {
    expect(splitList('a, /,/.test(s), b /* , */')).toEqual(['a', '/,/.test(s)', 'b /* , */']);
    expect(splitList("a, f('x,y'), `p${q, r},s`")).toEqual(['a', "f('x,y')", '`p${q, r},s`']);
  });

  it('gives a prop a regex default', () => {
    expect(parseProps('a = /,/, b')).toEqual({ props: [{ name: 'a', local: 'a', default: '/,/' }, { name: 'b', local: 'b', default: null }], rest: null });
  });
});

describe('applyFilters with comments (audit 12-20 WP15)', () => {
  it('does not let a trailing // comment swallow what follows', () => {
    expect(applyFilters(' x // note\n -> upper ')).toBe('upper(x)');
    expect(applyFilters(' x -> f(1 // max\n) ')).toBe('f(x, 1)');
    expect(applyFilters(' x -> f(1, // max\n  2) ')).toBe('f(x, 1, \n  2)');
    expect(applyFilters(' x -> upper // last\n')).toBe('upper(x)');
  });

  it('drops a block comment and keeps the arguments', () => {
    expect(applyFilters('x /* c */ -> upper')).toBe('upper(x)');
    expect(applyFilters('x -> f(/* a, b */ 1)')).toBe('f(x, 1)');
  });

  it('keeps a comment in an expression with no filter, and the text of a string that looks like a comment', () => {
    expect(applyFilters('x // note')).toBe('x // note');
    expect(applyFilters("'a // b' -> upper")).toBe("upper('a // b')");
    expect(applyFilters('x -> f("http://a")')).toBe('f(x, "http://a")');
  });

  it('compiles a multi-line expression with a comment', () => {
    const render = compileHtmlFunction("p '{ x // note\n -> upper }'");
    expect(render({ x: 'a', upper: (s: string) => s.toUpperCase() })).toBe('<p>A</p>\n');
  });
});
