import { createElement, Fragment } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { transformSync } from 'esbuild';
import { transform } from '@astrojs/compiler';
import { describe, expect, it } from 'vitest';
import { compileAstro } from '../packages/astro/src/index.js';

// Audit 12-20, work package 8: the astro target, which prints with the react printer. Astro markup is JSX-like,
// so the printed expression is run as JSX; the Astro compiler checks what only it reads (slots, class:list).

/** the value of the expression a template compiles to, with `scope` as its variables */
function value(source: string, scope: Record<string, unknown> = {}): any {
  let code = compileAstro(source).trim();
  if (code.startsWith('{') && code.endsWith('}')) code = code.slice(1, -1);
  const js = transformSync(`const output = (${code});`, { loader: 'jsx', jsxFactory: 'createElement', jsxFragment: 'Fragment' }).code;
  const names = ['createElement', 'Fragment', ...Object.keys(scope)];
  return new Function(...names, `${js}\nreturn output;`)(createElement, Fragment, ...Object.values(scope));
}

const html = (node: unknown) => renderToStaticMarkup(createElement(Fragment, null, node as never));

/** the errors the Astro compiler reports for `markup`, and the code it makes */
async function astro(markup: string) {
  const { code, diagnostics } = await transform(markup, { filename: 'x.astro' });
  transformSync(code, { loader: 'ts' });
  return { code, errors: diagnostics.filter((d) => d.severity === 1).map((d) => d.text) };
}

describe('if with a conditional expression in the astro target (audit 2.3)', () => {
  it('tests the whole expression', () => {
    expect(html(value(`if flag ? a : b { p 'yes' }`, { flag: true, a: true, b: false }))).toBe('<p>yes</p>');
    expect(html(value(`if flag ? a : b { p 'yes' } else { p 'no' }`, { flag: true, a: false, b: true }))).toBe('<p>no</p>');
    expect(html(value(`if x { p 'x' } else if flag ? a : b { p 'y' } else { p 'z' }`, { x: false, flag: true, a: true, b: false }))).toBe('<p>y</p>');
  });
});

describe('await in the astro target (audit 2.3)', () => {
  it('awaits the whole expression', async () => {
    // old output: `await ok ? p1 : p2`, which awaits `ok` and gives the Promise to `v`
    const scope = { ok: true, p1: Promise.resolve('A'), p2: Promise.resolve('B') };
    expect(html(await value(`await ok ? p1 : p2 then v { p '{v}' }`, scope))).toBe('<p>A</p>');
    expect(html(await value(`await ok ? p1 : p2 then v { p '{v}' }`, { ...scope, ok: false }))).toBe('<p>B</p>');
    expect(html(await value(`await a || b then v { p '{v}' }`, { a: null, b: Promise.resolve('C') }))).toBe('<p>C</p>');
    expect(html(await value(`await a ?? b then v { p '{v}' }`, { a: null, b: Promise.resolve('D') }))).toBe('<p>D</p>');
  });

  it('adds no parentheses to an operand', () => {
    for (const expression of ['p', 'load(id)', 'api.users.get(id)', 'new Promise(go)', 'items[0]', 'fetch(`/a/${id}`)', 'a?.b']) {
      expect(compileAstro(`await ${expression} then v { p '{v}' }`)).toContain(`const v = await ${expression};`);
    }
  });
});

describe('style: directives in the astro target (audit 2.3)', () => {
  const style = (source: string, scope: Record<string, unknown> = {}) => value(source, scope).props.style;

  it('keeps a style: written before style= next to a spread', () => {
    // old output: the directive was dropped
    expect(style(`div style:color="red" style="font-size: 12px" {...props}`, { props: { id: 'p' } })).toEqual({ fontSize: '12px', color: 'red' });
    expect(style(`div style:color="red" style="font-size: 12px" {...props}`, { props: { style: 'top: 1px' } })).toBe('top: 1px; color: red');
  });

  it('lets a style: directive win over style=, whichever is written first', () => {
    expect(style(`div style:color="blue" style="color: red; top: 1px"`)).toEqual({ top: '1px', color: 'blue' });
    expect(style(`div style="color: red" style:color="blue"`)).toEqual({ color: 'blue' });
  });
});

describe('@html in a void element in the astro target (audit 2.3)', () => {
  it('is the void element error', () => {
    expect(() => compileAstro(`img { @html raw }`)).toThrow('<img> is a void element and cannot have children');
    expect(compileAstro(`div { @html raw }`)).toBe('<div set:html={raw} />\n');
  });
});

describe('@const next to a snippet in a component in the astro target (audit 2.3)', () => {
  it('declares the @const where the component and its slots are, so the slot sees it', async () => {
    const markup = compileAstro(`Card {\n  @const x = 1\n  snippet header() {\n    h1 '{x}'\n  }\n  p '{x}'\n}`);
    const { code, errors } = await astro(markup);
    expect(errors).toEqual([]);
    // `x` is declared in the function that holds the component, so the header slot (and the children) read it
    const declared = code.indexOf('const x = 1');
    expect(declared).toBeGreaterThan(-1);
    expect(code.indexOf(`"header"`)).toBeGreaterThan(declared);
    expect(code.indexOf('renderComponent($$result,\'Card\'')).toBeGreaterThan(declared);
    expect(code).toMatch(/"default": \(\) => \$\$render`[^`]*<p>\$\{x\}<\/p>/);
  });

  it('does the same in an element, and leaves a component without @const as it was', async () => {
    const { errors } = await astro(compileAstro(`div {\n  Card {\n    @const x = 1\n    snippet header() {\n      h1 '{x}'\n    }\n  }\n}`));
    expect(errors).toEqual([]);
    expect(compileAstro(`Card {\n  snippet header() {\n    h1 'x'\n  }\n}`)).toBe(`<Card>\n  <Fragment slot="header">\n    <h1>x</h1>\n  </Fragment>\n</Card>\n`);
  });
});

describe('class:list next to a spread in the astro target (audit 2.3)', () => {
  it('prints one class:list on an element, with the one written as a part of it', async () => {
    // old output: two class:list attributes, so two class attributes in the HTML
    const markup = compileAstro(`span.x {...o} class:list={['y']}`);
    expect(markup.match(/class:list=/g)).toHaveLength(1);
    const { code, errors } = await astro(markup);
    expect(errors).toEqual([]);
    expect(code.match(/"class:list"/g)).toHaveLength(1);
    expect(code).toContain(`['y']`);
  });

  it.each([
    `span {...o} class:list={['y']} class:on={b}`,
    `span.x class:list={['y']} {...o}`,
    `span.x class:on={b} class:list={['y']}`,
    `span class={c} class:list={['y']} {...o} class:on={b}`,
  ])('%s has one class:list', async (source) => {
    const markup = compileAstro(source);
    expect(markup.match(/class:list=/g)).toHaveLength(1);
    expect((await astro(markup)).errors).toEqual([]);
  });

  it('merges the list with the spread class, the classes and the directives', () => {
    const classes = (source: string, scope: Record<string, unknown>) => value(source, scope).props['class:list'];
    const scope = { o: { class: 'from-o' }, b: true };
    expect(classes(`span.x {...o} class:list={['y']} class:on={b}`, scope)).toEqual(['from-o', { on: true }, ['y']]);
    expect(classes(`span.x {...o} class:list={['y']}`, { o: {} })).toEqual(['x', ['y']]);
  });

  it('keeps an element with only class:list as it was', () => {
    expect(compileAstro(`span class:list={['y']}`)).toBe(`<span class:list={['y']}></span>\n`);
    expect(compileAstro(`span.x class:list={['y']}`)).toBe(`<span class="x" class:list={['y']}></span>\n`);
  });

  it('merges the class:list of an element with a spread with the spread class, which Astro would print beside it', () => {
    expect(compileAstro(`span {...o} class:list={['y']}`)).toBe(
      `<span {...{ ...o, class: undefined }} class:list={[Object.getOwnPropertyDescriptor(o ?? {}, 'class')?.value, ['y']]}></span>\n`,
    );
  });

  // Astro turns the class:list of a component into its `class`, replacing the class a spread brings (audit 2.3, R2)
  it('merges the class: directives of a component with the class of its spread', async () => {
    const markup = compileAstro(`Card.a class:on={x} {...props}`);
    expect(markup).toBe(
      `<Card {...props} class:list={[(Object.getOwnPropertyDescriptor(props ?? {}, 'class') ?? { value: 'a' }).value, { on: x }]} />\n`,
    );
    const { code, errors } = await astro(markup);
    expect(errors).toEqual([]);
    expect(code.match(/"class:list"/g)).toHaveLength(1);
    expect(compileAstro(`Card class:on={x} {...props}`)).toContain(`Object.getOwnPropertyDescriptor(props ?? {}, 'class')?.value, { on: x }`);
  });

  it('keeps a component whose spread comes before its class: directive and one with no directive as they were', () => {
    expect(compileAstro(`Card {...props} class="a" class:on={x}`)).toBe(`<Card {...props} class:list={['a', { on: x }]} />\n`);
    expect(compileAstro(`Card class={c} {...props}`)).toBe(`<Card class:list={[c]} {...props} />\n`);
  });

  it('does not move the selector classes of a component after its spread', () => {
    expect(compileAstro(`Card.card {...props} class:list={['x']}`)).toBe(`<Card class="card" {...props} class:list={['x']} />\n`);
  });
});

describe('style declarations and each in the astro target (audit 2.3)', () => {
  it('splits a style on the ; outside {…}, template literals included', () => {
    expect(value("div style=\"content: {`a};b`}; color: red\"").props.style).toEqual({ content: 'a};b', color: 'red' });
  });

  it('reads an index of an array literal as an expression, and an object literal as an array-like', () => {
    expect(html(value(`each [a, b][idx] as x { p '{x}' }`, { a: [1], b: [2, 3], idx: 1 }))).toBe('<p>2</p><p>3</p>');
    expect(html(value(`each [a, b][idx] as x { p '{x}' }`, { a: [1], b: [2, 3], idx: 5 }))).toBe('');
    expect(html(value(`each ({ length: 2 }) as x, i { p '{i}' }`))).toBe('<p>0</p><p>1</p>');
  });
});

describe('snippets of different scopes in the astro target (audit 2.3, Low)', () => {
  it('renders a slot for a name that is a snippet in another scope only', () => {
    // `header` is a snippet inside the div, so the one outside it renders the slot of the same name
    const markup = compileAstro(`@render header()\ndiv {\n  snippet header() {\n    p 'x'\n  }\n  @render header()\n}`);
    const outside = markup.split('\n')[0];
    expect(outside).toBe('<slot name="header" />');
    expect(markup).toMatch(/return \(\n\s+header\(\)\n/);
  });

  it('renders a snippet of an enclosing scope where it is read in a nested one', () => {
    const markup = compileAstro(`div {\n  snippet row(x) {\n    p '{x}'\n  }\n  ul {\n    @render row(1)\n  }\n}`);
    expect(markup).toContain('{row(1)}');
  });
});
