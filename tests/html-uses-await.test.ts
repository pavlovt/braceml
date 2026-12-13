import { describe, expect, it } from 'vitest';
import { compileHtmlModule } from '@braceml/html';

describe('a template that only mentions await', () => {
  it.each([
    ["a string", `p '{x ? 'await' : 'no'}'`],
    ['a property', `p '{obj.await}'`],
    ['a comment', `p '{x /* await */}'`],
    ['an identifier part', `p '{awaited}'`],
  ])('stays synchronous with %s', (_name, source) => {
    const out = compileHtmlModule(source);
    expect(out).not.toContain('async function');
  });

  it('is async with a real await', () => {
    expect(compileHtmlModule(`p '{await x}'`)).toContain('async function');
  });
});
