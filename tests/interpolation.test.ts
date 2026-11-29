import { describe, expect, it } from 'vitest';
import { hasInterpolation, splitInterpolation } from '@braceml/core';

const text = (value: string) => ({ kind: 'text', value });
const expr = (value: string) => ({ kind: 'expression', value });

describe('splitInterpolation', () => {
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

  it('treats an unclosed brace as text', () => {
    expect(splitInterpolation('a {b')).toEqual([text('a {b')]);
    expect(hasInterpolation('a {b')).toBe(false);
    expect(hasInterpolation('a {b}')).toBe(true);
  });
});
