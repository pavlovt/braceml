import { describe, expect, it } from 'vitest';
import { format, parse } from '@braceml/core';
import { compileHtmlFunction } from '@braceml/html';

describe('defer', () => {
  it('formats to itself, with the branches in a fixed order', () => {
    const source = "defer on idle {\n  p 'a'\n} placeholder {\n  p 'b'\n} loading after 1s {\n  p 'c'\n} error {\n  p 'd'\n}\n";
    expect(format(source)).toBe(source);
    expect(format("defer {\n} error {\n} placeholder {\n}\n")).toBe('defer {\n} placeholder {\n} error {\n}\n');
  });

  it.each([
    ['defer {\n} loading {\n} loading {\n}', "can have one 'loading' branch"],
    ['defer {\n} error x {\n}', "'error' takes no parameters"],
    ['p\nplaceholder {\n}', "Unknown element 'placeholder'"],
  ])('rejects %j', (source, message) => {
    expect(() => parse(source)).toThrow(message);
  });

  it('is an error in a render function', () => {
    expect(() => compileHtmlFunction('defer {\n}')).toThrow("It is Angular's");
  });
});
