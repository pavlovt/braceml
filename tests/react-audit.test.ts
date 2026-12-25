import { fileURLToPath } from 'node:url';
import { createElement, Fragment } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { transformSync } from 'esbuild';
import ts from 'typescript';
import { describe, expect, it } from 'vitest';
import { Await, cx } from '@braceml/react';
import { compileJsx } from '@braceml/react/compiler';

// Audit 12-20, work package 8: the React printer. Each test runs the claim with the audit's values.

/** Compiles a template and evaluates it with `scope` as its variables. */
function element(source: string, scope: Record<string, unknown> = {}): any {
  const { code } = compileJsx(source, { names: { Await: 'Await', cx: 'cx' } });
  const js = transformSync(`const output = (${code});`, { loader: 'jsx', jsxFactory: 'createElement', jsxFragment: 'Fragment' }).code;
  const names = ['createElement', 'Fragment', 'Await', 'cx', ...Object.keys(scope)];
  return new Function(...names, `${js}\nreturn output;`)(createElement, Fragment, Await, cx, ...Object.values(scope));
}

const render = (source: string, scope: Record<string, unknown> = {}): string => renderToStaticMarkup(element(source, scope));

/** the type errors of `code`, a JSX expression, in a `.tsx` file where `declarations` are in scope */
function typeErrors(code: string, declarations = ''): string[] {
  // beside this file, so that `react` resolves; with `/`, as TypeScript writes paths
  const file = fileURLToPath(new URL('./__wp8_virtual__.tsx', import.meta.url)).replaceAll('\\', '/');
  const text = `import * as React from 'react';\ndeclare const cx: (...a: unknown[]) => string;\n${declarations}\nexport const output = (\n${code}\n);\n`;
  const options: ts.CompilerOptions = {
    strict: true,
    noEmit: true,
    skipLibCheck: true,
    jsx: ts.JsxEmit.React,
    jsxFactory: 'React.createElement',
    jsxFragmentFactory: 'React.Fragment',
    module: ts.ModuleKind.ESNext,
    moduleResolution: ts.ModuleResolutionKind.Bundler,
    target: ts.ScriptTarget.ES2022,
    types: [],
  };
  const host = ts.createCompilerHost(options);
  const read = host.readFile.bind(host);
  const exists = host.fileExists.bind(host);
  const source = ts.createSourceFile(file, text, ts.ScriptTarget.ES2022, true, ts.ScriptKind.TSX);
  host.fileExists = (name) => name === file || exists(name);
  host.readFile = (name) => (name === file ? text : read(name));
  host.getSourceFile = ((original) => (name: string, lang: ts.ScriptTarget | ts.CreateSourceFileOptions, onError?: (m: string) => void) =>
    name === file ? source : original(name, lang, onError))(host.getSourceFile.bind(host));
  const program = ts.createProgram([file], options, host);
  return ts.getPreEmitDiagnostics(program, source).map((d) => ts.flattenDiagnosticMessageText(d.messageText, '\n'));
}

describe('class:name={expr} in the react target (audit 2.3)', () => {
  it('tests the whole expression, not its last operand', () => {
    // a='admin', b=false: the old output was cx(a || b && 'active'), which is 'admin'
    expect(render(`div class:active={a || b} 'x'`, { a: 'admin', b: false })).toBe('<div class="active">x</div>');
    // a=true, b=false: the old output dropped 'active'
    expect(render(`div class:active={a || b} 'x'`, { a: true, b: false })).toBe('<div class="active">x</div>');
    expect(render(`div class:active={a || b} 'x'`, { a: false, b: false })).toBe('<div class="">x</div>');
  });

  it('prints `??` and a ternary as valid code', () => {
    expect(render(`div class:active={a ?? b} 'x'`, { a: null, b: true })).toBe('<div class="active">x</div>');
    expect(render(`div class:active={a ? b : c} 'x'`, { a: true, b: false, c: true })).toBe('<div class="">x</div>');
    expect(render(`div class:active={n = 0} 'x'`, { n: 1 })).toBe('<div class="">x</div>');
  });

  it('prints a quoted expression in the same way, and next to a spread', () => {
    expect(render(`div class:active="{a || b}" 'x'`, { a: 'admin', b: false })).toBe('<div class="active">x</div>');
    expect(render(`div class:active={a || b} {...props} 'x'`, { a: false, b: true, props: { id: 'i' } })).toBe('<div id="i" class="active">x</div>');
  });

  it('adds no parentheses where the expression does not need them', () => {
    const { code } = compileJsx(`div class:on={a && b} class:off={!c} class:x={o.p?.q} class:y={f(a, b)} class:z={a == b} 'x'`);
    expect(code).toContain(`cx(a && b && 'on', !c && 'off', o.p?.q && 'x', f(a, b) && 'y', a == b && 'z')`);
  });
});

describe('style: directives in the react target (audit 2.3)', () => {
  const style = (source: string, scope: Record<string, unknown> = {}) => element(source, scope).props.style;

  it('keeps a style: written before style= next to a spread', () => {
    // old output: the directive was dropped and font-size was added twice
    expect(style(`div style:color="red" style="font-size: 12px" {...props}`, { props: { id: 'p' } })).toEqual({ fontSize: '12px', color: 'red' });
    expect(style(`div style:color="red" style="font-size: 12px" {...props}`, { props: { style: { fontSize: '1px' } } })).toEqual({ fontSize: '1px', color: 'red' });
  });

  it('lets a style: directive win over style=, whichever is written first', () => {
    expect(style(`div style:color="blue" style="color: red; top: 1px"`)).toMatchObject({ color: 'blue', top: '1px' });
    expect(style(`div style="color: red" style:color="blue"`)).toMatchObject({ color: 'blue' });
    expect(render(`div style:color="blue" style="color: red" 'x'`)).toBe('<div style="color:blue">x</div>');
  });
});

describe('if with a conditional expression (audit 2.3)', () => {
  it('tests the whole expression', () => {
    // old output: flag ? a : b ? (<p>yes</p>) : null, which is `a`
    expect(render(`if flag ? a : b { p 'yes' }`, { flag: true, a: true, b: false })).toBe('<p>yes</p>');
    expect(render(`if flag ? a : b { p 'yes' }`, { flag: false, a: true, b: false })).toBe('');
    expect(render(`if flag ? a : b { p 'yes' } else { p 'no' }`, { flag: true, a: false, b: true })).toBe('<p>no</p>');
  });

  it('does the same for an else if', () => {
    const source = `if x { p 'x' } else if flag ? a : b { p 'y' } else { p 'z' }`;
    expect(render(source, { x: false, flag: true, a: true, b: false })).toBe('<p>y</p>');
    expect(render(source, { x: false, flag: false, a: true, b: false })).toBe('<p>z</p>');
    expect(render(source, { x: true, flag: false, a: true, b: false })).toBe('<p>x</p>');
  });

  it('adds no parentheses to a test that does not need them', () => {
    const { code } = compileJsx(`if a || b { p 'x' } else if c && d { p 'y' }`);
    expect(code).toContain(`a || b ? (`);
    expect(code).toContain(`) : c && d ? (`);
  });
});

describe('@debug in the react target (audit 2.3)', () => {
  it('is accepted by TypeScript where a ReactNode is wanted', () => {
    const { code } = compileJsx(`div { @debug count }`);
    expect(typeErrors(code, 'declare const count: number;')).toEqual([]);
  });

  it('logs a member expression and several expressions', () => {
    const logged: unknown[] = [];
    const scope = { count: 2, user: { name: 'Ada' }, console: { log: (v: unknown) => void logged.push(v) } };
    expect(render(`div { @debug user.name }`, scope)).toBe('<div></div>');
    expect(render(`div { @debug count, user.name }`, scope)).toBe('<div></div>');
    expect(logged).toEqual([{ 'user.name': 'Ada' }, { count: 2, 'user.name': 'Ada' }]);
    const { code } = compileJsx(`div { @debug user.name, count }`);
    expect(typeErrors(code, 'declare const count: number; declare const user: { name: string };')).toEqual([]);
  });

  it('without an expression is a statement that returns nothing to render', () => {
    expect(render(`div { @debug }`)).toBe('<div></div>');
    expect(typeErrors(compileJsx(`div { @debug }`).code)).toEqual([]);
  });
});

describe('generic snippets in the react target (audit 2.3)', () => {
  it('prints `<T,>` once for a trailing comma', () => {
    const { code } = compileJsx(`Card {\n  snippet row<T,>(x: T) {\n    p '{x}'\n  }\n}`);
    expect(code).not.toContain(',,');
    expect(() => transformSync(code, { loader: 'tsx' })).not.toThrow();
  });

  it.each([['<T>', '<T,>'], ['<T,>', '<T,>'], ['<T, U>', '<T, U,>'], ['<T extends object,>', '<T extends object,>']])('%s', (generics, printed) => {
    const { code } = compileJsx(`Card {\n  snippet row${generics}(x: T) {\n    p '{x}'\n  }\n}`);
    expect(code).toContain(`row={${printed}(x: T) =>`);
    expect(() => transformSync(code, { loader: 'tsx' })).not.toThrow();
  });
});

describe('@html in a void element (audit 2.3)', () => {
  it('is the void element error, as in the other targets', () => {
    expect(() => compileJsx(`img { @html raw }`)).toThrow('<img> is a void element and cannot have children');
    expect(() => compileJsx(`div { br { @html raw } }`)).toThrow('<br> is a void element and cannot have children');
  });

  it('is still innerHTML of any other element', () => {
    expect(render(`div { @html raw }`, { raw: '<b>x</b>' })).toBe('<div><b>x</b></div>');
    expect(compileJsx(`p { @html raw }`).code).toContain('dangerouslySetInnerHTML');
  });
});

describe('svelte:element with comments (audit 2.3)', () => {
  it('puts a @ts-expect-error above the attribute it was written above, after this={tag}', () => {
    const { code } = compileJsx(`svelte:element(\n  this={tag}\n  // @ts-expect-error\n  foo={1}\n  bar={2}\n)`);
    expect(code).toMatch(/\n\s*\/\/ @ts-expect-error\n\s*foo=\{1\}\n\s*bar=\{2\}/);
  });

  it('keeps the comment above the first attribute when this={tag} comes last', () => {
    const { code } = compileJsx(`svelte:element(\n  // @ts-expect-error\n  foo={1}\n  this={tag}\n)`);
    expect(code).toMatch(/\/\/ @ts-expect-error\n\s*foo=\{1\}/);
  });

  it('does not move a comment above this={tag} to the next attribute', () => {
    expect(() => compileJsx(`svelte:element(\n  // @ts-expect-error\n  this={tag}\n  foo={1}\n)`)).toThrow("can't be above 'this'");
  });
});

describe('@const next to a snippet in a component (audit 2.3)', () => {
  const Card = ({ header, children }: { header?: () => unknown; children?: unknown }) => createElement('section', null, header?.() as never, children as never);

  it('lets the snippet read the @const', () => {
    const source = `Card {\n  @const x = 1\n  snippet header() {\n    h1 '{x}'\n  }\n  p '{x}'\n}`;
    expect(render(source, { Card })).toBe('<section><h1>1</h1><p>1</p></section>');
  });

  it('reads a @const that uses an earlier one, and a snippet with parameters', () => {
    const source = `Card {\n  @const a = n + 1\n  @const b = a * 2\n  snippet header() {\n    h1 '{a} {b}'\n  }\n  'ok'\n}`;
    expect(render(source, { Card, n: 2 })).toBe('<section><h1>3 6</h1>ok</section>');
  });

  it('does it inside an element, where the component is a child', () => {
    const source = `div {\n  Card {\n    @const x = 1\n    snippet header() {\n      h1 '{x}'\n    }\n  }\n}`;
    expect(render(source, { Card })).toBe('<div><section><h1>1</h1></section></div>');
  });

  it('leaves a component with a snippet and no @const as it was', () => {
    const { code } = compileJsx(`Card {\n  snippet header() {\n    h1 'x'\n  }\n}`);
    expect(code).toBe(`<Card\n  header={() => (\n    <h1>x</h1>\n  )}\n/>\n`);
  });
});

describe('style declarations with a template literal (audit 2.3)', () => {
  it('splits a style on the ; outside {…}, template literals included', () => {
    expect(element("div style=\"content: {`a};b`}; color: red\"").props.style).toEqual({ content: 'a};b', color: 'red' });
    expect(element(`div style="content: {'a;b'}; color: {c}"`, { c: 'red' }).props.style).toEqual({ content: 'a;b', color: 'red' });
    expect(element(`div style="content: {x ? \`;\` : ''}; top: 1px"`, { x: true }).props.style).toEqual({ content: ';', top: '1px' });
  });

  it('still splits on the ; of a CSS with url(), strings and a // in a url', () => {
    expect(element(`div style="background: url(http://a/b;c); color: red; content: 'a;b'"`).props.style).toEqual({
      background: 'url(http://a/b;c)',
      color: 'red',
      content: "'a;b'",
    });
  });
});

describe('each over an expression that starts with [ or { (audit 2.3)', () => {
  it('reads an index of an array literal as an expression that may be undefined', () => {
    expect(render(`each [a, b][idx] as x { p '{x}' }`, { a: [1], b: [2, 3], idx: 1 })).toBe('<p>2</p><p>3</p>');
    expect(render(`each [a, b][idx] as x { p '{x}' }`, { a: [1], b: [2, 3], idx: 5 })).toBe('');
  });

  it('reads an object literal in parentheses as an array-like', () => {
    expect(render(`each ({ length: 2 }) as x, i { p '{i}' }`)).toBe('<p>0</p><p>1</p>');
    expect(render(`each { length: 2 } as x, i { p '{i}' }`)).toBe('<p>0</p><p>1</p>');
  });

  it('keeps an array literal, with or without parentheses, as it was', () => {
    expect(render(`each [1, 2] as x { p '{x}' }`)).toBe('<p>1</p><p>2</p>');
    expect(render(`each ([1, 2]) as x { p '{x}' }`)).toBe('<p>1</p><p>2</p>');
    expect(compileJsx(`each [1, 2] as x { p '{x}' }`).code).toContain('([1, 2]).map(');
    expect(render(`each [a, b].filter(Boolean) as x { p '{x}' }`, { a: 1, b: 0 })).toBe('<p>1</p>');
  });
});
