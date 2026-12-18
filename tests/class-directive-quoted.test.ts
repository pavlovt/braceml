import { describe, expect, it } from 'vitest';
import { compileAstro } from '../packages/astro/src/index.js';
import { compileReact } from '../packages/react/src/compiler.js';

// `class:on="{x}"` is the same directive as `class:on={x}`, as in Svelte; other quoted values are a string, which is true when not empty
describe('a class: directive with a quoted value, in the react and astro targets', () => {
  it('reads one {expression} as the test', () => {
    expect(compileReact(`p class:on="{x}" 'a'`)).toContain(`cx(x && 'on')`);
    expect(compileReact(`p class:w-1/2="{x}" 'a'`)).toContain(`cx(x && 'w-1/2')`);
    expect(compileAstro(`p class:on="{x}" 'a'`)).toContain(`{ on: x }`);
    expect(compileAstro(`p class:w-1/2="{x}" 'a'`)).toContain(`{ 'w-1/2': x }`);
  });

  it('does not take the name as a variable', () => {
    expect(compileReact(`p class:w-1/2="{x}" 'a'`)).not.toContain('w-1/2 &&');
    expect(compileAstro(`p class:w-1/2="{x}" 'a'`)).not.toContain(': w-1/2');
  });

  it('keeps the shorthand and the {expression} form', () => {
    expect(compileReact(`p class:on 'a'`)).toContain(`cx(on && 'on')`);
    expect(compileReact(`p class:on={x} 'a'`)).toContain(`cx(x && 'on')`);
    expect(compileAstro(`p class:on 'a'`)).toContain(`{ on: on }`);
  });

  it('reads a text with an expression, or a plain text, as a string', () => {
    expect(compileReact(`p class:on="a {x}" 'a'`)).toContain('`a ${x}` && ');
    expect(compileReact(`p class:on="yes" 'a'`)).toContain(`'yes' && 'on'`);
    expect(compileAstro(`p class:on="a {x}" 'a'`)).toContain('{ on: `a ${x}` }');
  });

  it('works next to a spread', () => {
    expect(compileReact(`p {...o} class:on="{x}" 'a'`)).toContain(`x && 'on'`);
    expect(compileAstro(`p {...o} class:on="{x}" 'a'`)).toContain(`{ on: x }`);
  });
});
