import { transform } from '@astrojs/compiler';
import { transformSync } from 'esbuild';
import { describe, expect, it } from 'vitest';
import { compileAstro } from '../packages/astro/src/index.js';

/** Astro keeps the first of two equal attributes, so a spread's `class` and `style` are taken out of it */
describe('class and style next to a spread in the astro target', () => {
  const cases: [string, string][] = [
    // the spread's class replaces the one written before it
    [`span {...o} class="a"`, `<span {...{ ...o, class: undefined }} class="a"></span>`],
    [`span class="a" {...o}`, `<span {...{ ...o, class: undefined }} class:list={[(Object.getOwnPropertyDescriptor(o ?? {}, 'class') ?? { value: 'a' }).value]}></span>`],
    [`span.x {...o} class:on={on}`, `<span {...{ ...o, class: undefined }} class:list={[(Object.getOwnPropertyDescriptor(o ?? {}, 'class') ?? { value: 'x' }).value, { on: on }]}></span>`],
    [`span {...o} class:on={on}`, `<span {...{ ...o, class: undefined }} class:list={[Object.getOwnPropertyDescriptor(o ?? {}, 'class')?.value, { on: on }]}></span>`],
    [`span class:on={on} {...o}`, `<span {...{ ...o, class: undefined }} class:list={[Object.getOwnPropertyDescriptor(o ?? {}, 'class')?.value, { on: on }]}></span>`],
    [`span class="a" {...o} class:on={on}`, `<span {...{ ...o, class: undefined }} class:list={[(Object.getOwnPropertyDescriptor(o ?? {}, 'class') ?? { value: 'a' }).value, { on: on }]}></span>`],
    [`span class="a" class:on={on} {...o}`, `<span {...{ ...o, class: undefined }} class:list={[(Object.getOwnPropertyDescriptor(o ?? {}, 'class') ?? { value: 'a' }).value, { on: on }]}></span>`],
    [`span {...o} class="a" class:on={on}`, `<span {...{ ...o, class: undefined }} class:list={['a', { on: on }]}></span>`],
    [`span class={c} class:on={on} {...a.b} {...d}`, `<span {...{ ...a.b, class: undefined }} {...{ ...d, class: undefined }} class:list={[(Object.getOwnPropertyDescriptor(d ?? {}, 'class') ?? Object.getOwnPropertyDescriptor(a.b ?? {}, 'class') ?? { value: c }).value, { on: on }]}></span>`],
    // an element without a class or a style of its own leaves the spread alone
    [`span {...o}`, `<span {...o}></span>`],
    // a style: the spread's style is a string or an object, and the directives win
    [`span style="top: 1px" {...o}`, `<span {...{ ...o, style: undefined }} style={(Object.getOwnPropertyDescriptor(o ?? {}, 'style') ?? { value: { top: '1px' } }).value}></span>`],
    [`span {...o} style="top: 1px"`, `<span {...{ ...o, style: undefined }} style={{ top: '1px' }}></span>`],
  ];

  it.each(cases)('%s', async (source, expected) => {
    const out = compileAstro(source);
    expect(out).toBe(`${expected}\n`);
    const { diagnostics } = await transform(out, { filename: 'x.astro' });
    expect(diagnostics.filter((d) => d.severity === 1)).toEqual([]);
  });

  it('merges the style: directives into a string or an object style', async () => {
    const out = compileAstro(`span style="top: 1px" {...o} style:color={c} style:font-size="2px" class:on={on} 'x'`);
    expect(out).toContain(`{...{ ...o, class: undefined, style: undefined }}`);
    expect(out).toContain(`(Object.getOwnPropertyDescriptor(o ?? {}, 'style') ?? { value: { top: '1px' } }).value, Object.entries({ color: c, fontSize: '2px' })`);
    const { code, diagnostics } = await transform(out, { filename: 'x.astro' });
    expect(diagnostics.filter((d) => d.severity === 1)).toEqual([]);
    transformSync(code, { loader: 'ts' });
  });

  it('does not touch a component, which takes the last of two props', () => {
    expect(compileAstro(`Card {...o} class="a"`)).toBe('<Card {...o} class="a" />\n');
    expect(compileAstro(`Card class="a" {...o}`)).toBe('<Card class="a" {...o} />\n');
  });

  it('wants a name or a member chain to read the spread from', () => {
    expect(() => compileAstro(`span {...f()} class:on={on}`)).toThrow('use @const attrs = … and {...attrs}');
    expect(() => compileAstro(`span class="a" {...f()} style:color="red"`)).toThrow('must be a name or a member chain');
    // without a directive the spread is kept as it was, and so is an expression before the element's own class
    expect(compileAstro(`span class="a" {...f()}`)).toBe('<span class="a" {...f()}></span>\n');
    expect(compileAstro(`span {...f()} class="a"`)).toBe('<span {...{ ...f(), class: undefined }} class="a"></span>\n');
    expect(compileAstro(`div {\n  @const attrs = f()\n  span {...attrs} class:on={on}\n}`)).toContain('{...{ ...attrs, class: undefined }}');
  });
});
