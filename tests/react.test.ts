import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createElement, Fragment } from 'react';
import type { ReactElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { transformSync } from 'esbuild';
import { describe, expect, it, vi } from 'vitest';
import { markdown } from '@braceml/markdown';
import { Await, braceml, cx } from '@braceml/react';
import { compileAstro } from '../packages/astro/src/index.js';
import { compileJsx } from '@braceml/react/compiler';
import { createTransformer } from '../packages/react/src/jest.js';
import { transformBraceML } from '@braceml/react/vite';

// the real compiler, with its calls counted by the Jest transform tests
vi.mock('../packages/react/src/compiler.js', async (original) => {
  const compiler = await original<typeof import('../packages/react/src/compiler.js')>();
  return { ...compiler, compileJsx: vi.fn(compiler.compileJsx) };
});

// checked by `pnpm typecheck`: a template has the type of JSX, which props and return types ask for
export const typed = (): ReactElement => braceml`p 'x'`;

/** Compiles a template and evaluates it with `scope` as its variables. */
function element(source: string, scope: Record<string, unknown> = {}): any {
  const { code } = compileJsx(source, { names: { Await: 'Await', cx: 'cx' } });
  const js = transformSync(`const output = (${code});`, {
    loader: 'jsx',
    jsxFactory: 'createElement',
    jsxFragment: 'Fragment',
  }).code;
  const names = ['createElement', 'Fragment', 'Await', 'cx', ...Object.keys(scope)];
  const fn = new Function(...names, `${js}
return output;`);
  return fn(createElement, Fragment, Await, cx, ...Object.values(scope));
}

const render = (source: string, scope: Record<string, unknown> = {}): string => renderToStaticMarkup(element(source, scope));

describe('react output', () => {
  it('applies class values as clsx does', () => {
    const scope = { on: false, yes: true };
    expect(render(`p class={{ active: yes, off: on }} 'x'`, scope)).toBe('<p class="active">x</p>');
    expect(render(`p.card class={['a', [on && 'b', { c: yes }], 0, null]} 'x'`, scope)).toBe('<p class="card a c">x</p>');
    expect(render(`p.card class={on && 'b'} class:sel={yes} 'x'`, scope)).toBe('<p class="card sel">x</p>');
    expect(render(`p class={on && 'b'} 'x'`, scope)).toBe('<p class="">x</p>');
    expect(cx('a', 1, 0n, true, false, undefined, ['b', ['c']], { d: 1, e: 0 })).toBe('a 1 b c d');
  });

  it('renders attributes the way React expects', () => {
    expect(render(`label.a for=x class="b {c}" 'Hi'`, { c: 'd' })).toBe('<label class="a b d" for="x">Hi</label>');
    expect(render(`p style="color: red" style:width="{w}px" 'x'`, { w: 3 })).toBe('<p style="color:red;width:3px">x</p>');
    expect(render(`a href="/u/{id}" 'x'`, { id: 7 })).toBe('<a href="/u/7">x</a>');
  });

  it('loops over iterables, as Svelte does', () => {
    const scope = { set: new Set(['a', 'b']), map: new Map([['k', 1]]), none: new Set() };
    expect(render(`div {\n  each set as x {\n    p '{x}'\n  }\n}`, scope)).toBe('<div><p>a</p><p>b</p></div>');
    expect(render(`div {\n  each map as [k, v] (k) {\n    p '{k}={v}'\n  }\n}`, scope)).toBe('<div><p>k=1</p></div>');
    expect(render(`div {\n  each set as x, i {\n    p '{i}{x}'\n  } else {\n    p 'none'\n  }\n}`, scope)).toBe('<div><p>0a</p><p>1b</p></div>');
    expect(render(`div {\n  each none as x {\n    p '{x}'\n  } else {\n    p 'none'\n  }\n}`, scope)).toBe('<div><p>none</p></div>');
  });

  it('spreads the collection, so that TypeScript types the items of a union or an any', () => {
    const code = (source: string, options = {}) => compileJsx(source, options).code;
    expect(code('each xs as x (x) { p x }')).toContain('[...(xs ?? [])].map((x) =>');
    expect(code('each a ? b : c as x { p x }')).toContain('[...((a ? b : c) ?? [])].map(');
    expect(code('each [1, 2] as x { p x }')).toContain('([1, 2]).map(');
    expect(code('each { length: 3 } as _, i { p i }')).toContain('Array.from({ length: 3 }, (_, i) =>');
    expect(code("each xs as x { p x } else { p 'none' }")).toContain('[...(xs ?? [])]');
    expect(compileAstro('ul { each xs as x { li x } }')).toContain('Array.from(xs ?? [], ');
  });

  it('reads the collection of an each block once, and treats null as empty', () => {
    const list = `ul {\n  each xs as x {\n    li '{x}'\n  } else {\n    li 'none'\n  }\n}`;
    expect(render(list, { xs: (function* () { yield 'a'; yield 'b'; })() })).toBe('<ul><li>a</li><li>b</li></ul>');
    expect(render(list, { xs: null })).toBe('<ul><li>none</li></ul>');
    expect(render(`ul {\n  each xs as x {\n    li '{x}'\n  }\n}`, { xs: undefined })).toBe('<ul></ul>');
    let calls = 0;
    const load = () => (calls++, ['a']);
    render(`ul {\n  each load() as x {\n    li '{x}'\n  } else {\n    li 'none'\n  }\n}`, { load });
    expect(calls).toBe(1);
  });

  it('splits a style only between declarations', () => {
    expect(render(`p style="background: url(data:image/png;base64,AA); content: 'a;b'; color: red" 'x'`)).toBe(
      `<p style="background:url(data:image/png;base64,AA);content:&#x27;a;b&#x27;;color:red">x</p>`,
    );
  });

  it('renders switch blocks', () => {
    const source = "switch s { case 'a', 'b' { p 'ab' } case 'c' { p 'c' } default { p 'other' } }";
    expect(['a', 'b', 'c', 'z'].map((s) => render(source, { s }))).toEqual(['<p>ab</p>', '<p>ab</p>', '<p>c</p>', '<p>other</p>']);
    expect(render("switch s { case 1 { p 'one' } }", { s: 2 })).toBe('');
  });

  it('keeps line breaks in multi-line text inside pre', () => {
    expect(render("pre > code '''\n  a {x}\n    b\n  '''", { x: 1 })).toBe('<pre><code>a 1\n  b</code></pre>');
  });

  it('keeps a falsy class out of className', () => {
    expect(render(`p.a class:on={on} class={extra} 'x'`, { on: false, extra: undefined })).toBe('<p class="a">x</p>');
  });

  it('renders blocks', () => {
    const list = `ul { each xs as x (x) { li '{x}' } else { li 'None' } }`;
    expect(render(list, { xs: [1, 2] })).toBe('<ul><li>1</li><li>2</li></ul>');
    expect(render(list, { xs: [] })).toBe('<ul><li>None</li></ul>');
    expect(render(`if a { p 'A' } else if b { p 'B' }`, { a: false, b: false })).toBe('');
    expect(render(`if a { p 'A' } else { p 'B' }`, { a: 0 })).toBe('<p>B</p>');
  });

  it('declares snippets and @const', () => {
    const source = `
      snippet cell(v) {
        td '{v}'
      }
      @const n = 1 + 1
      table > tbody > tr { @render cell(n) }
    `;
    expect(render(source)).toBe('<table><tbody><tr><td>2</td></tr></tbody></table>');
  });

  it('passes snippets to components as props', () => {
    const Box = ({ title, children }: { title: (t: string) => unknown; children: unknown }) =>
      createElement('div', null, title('T') as never, children as never);
    const source = `
      Box {
        snippet title(t) {
          h1 '{t}'
        }
        p 'Body'
      }
    `;
    expect(render(source, { Box })).toBe('<div><h1>T</h1><p>Body</p></div>');
  });

  it('renders children as a value', () => {
    expect(render(`section { @render children?.() }`, { children: 'x' })).toBe('<section>x</section>');
  });

  it('keeps explicit spaces around text', () => {
    expect(render(`p {\n  'Hello '\n  strong 'you'\n  ' there'\n}`)).toBe('<p>Hello <strong>you</strong> there</p>');
  });

  it('sets @html on the parent', () => {
    expect(render(`div { @html raw }`, { raw: '<b>x</b>' })).toBe('<div><b>x</b></div>');
  });
});

describe('vite plugin', () => {
  const file = '/src/App.tsx';

  it('replaces the template and adds helper imports', () => {
    const code = [
      `import { braceml } from '@braceml/react';`,
      `// braceml\`not me\``,
      `export const App = ({ xs }: { xs: string[] }) => braceml\``,
      `  each xs as x (x) {`,
      `    p '{x}'`,
      "    p '\\`done\\`'",
      `  }`,
      `\`;`,
    ].join('\n');
    const out = transformBraceML(code, file)!.code;
    expect(out).toContain('[...(xs ?? [])].map((x) =>');
    expect(out).toContain('<p>`done`</p>');
    expect(out).toContain('// braceml`not me`');
    expect(out).toContain(`import { Fragment as __BraceML_Fragment } from 'react';`);
    expect(() => transformSync(out, { loader: 'tsx' })).not.toThrow();
  });

  it('imports cx under its own name for class values', () => {
    const code = `import { braceml } from '@braceml/react';\nconst a = braceml\`await p { p.a class={x} 'x' }\`;`;
    const out = transformBraceML(code, '/a.jsx')!.code;
    expect(out).toContain(`import { Await as __BraceML_Await, cx as __BraceML_cx } from '@braceml/react';`);
    expect(out).toContain(`className={__BraceML_cx('a', x)}`);
  });

  it('follows an import alias and leaves other tags alone', () => {
    const code = `import { braceml as t } from '@braceml/react';\nconst a = t\`p 'x'\`;\nconst b = braceml\`p 'y'\`;`;
    const out = transformBraceML(code, '/a.jsx')!.code;
    expect(out).toContain('<p>x</p>');
    expect(out).toContain("braceml`p 'y'`");
  });

  it('skips files without the import', () => {
    expect(transformBraceML('const a = braceml`p`;', file)).toBeNull();
  });

  it('reports errors at the line in the source file', () => {
    const code = `import { braceml } from '@braceml/react';\n\nconst a = braceml\`\n  p {x}\n\`;`;
    expect(() => transformBraceML(code, file)).toThrow(`${file}:4`);
  });

  it('reports an error at its column in the file after escaped backticks', () => {
    const code = ["import { braceml } from '@braceml/react';", 'const a = braceml`', "  p title='\\`\\`' 'x' 'y' {", '`;', ''].join('\n');
    expect(() => transformBraceML(code, 'a.jsx')).toThrow('a.jsx:3:26');
  });

  it('rejects ${} holes', () => {
    const code = 'import { braceml } from "@braceml/react";\nconst a = braceml`p ${x}`;';
    expect(() => transformBraceML(code, file)).toThrow('Use {expression}');
  });
});

it('the tag throws when the plugin is missing', () => {
  expect(() => braceml`p 'x'`).toThrow("wasn't compiled");
});

describe('directives', () => {
  it("stay first when a template needs a helper, with or without a semicolon", () => {
    for (const directive of ["'use client';", "'use client'"]) {
      const code = `${directive}\nimport { braceml } from '@braceml/react';\nexport const x = (on) => braceml\`\n  p class:on={on}\n\`;\n`;
      const out = transformBraceML(code, 'x.jsx')!.code;
      expect(out.startsWith(directive)).toBe(true);
      expect(out.split('\n')[0]).toContain('__BraceML_cx');
      expect(() => transformSync(out, { loader: 'jsx' })).not.toThrow();
    }
  });
});

describe('backtick text', () => {
  it('is written with an escaped backtick in a tagged template', () => {
    const code = "import { braceml } from '@braceml/react';\nexport const x = braceml`\n  p \\`Don't say \"no\"\\`\n`;\n";
    expect(transformBraceML(code, 'x.jsx')!.code).toContain(`Don't say "no"`);
  });
});

describe('class and style next to a spread', () => {
  const props = { className: 'theirs', style: { color: 'blue' } };

  it('override the spread when written after it, and are overridden when written before it', () => {
    expect(render(`p {...props} class="mine" style="color: red" 'x'`, { props })).toBe('<p class="mine" style="color:red">x</p>');
    expect(render(`p {...props} style={mine} 'x'`, { props, mine: { color: 'red' } })).toBe('<p class="theirs" style="color:red">x</p>');
    expect(render(`p class="mine" style="color: red" {...props} 'x'`, { props })).toBe('<p class="theirs" style="color:blue">x</p>');
  });

  it('keep their place in the astro target too', () => {
    expect(compileAstro(`p {...props} style="color: red" class="mine"`)).toContain(`style={{ color: 'red' }} class="mine"`);
  });

  describe('with class: and style: directives', () => {
    const o = { className: 'p' };
    const s = { style: { left: 0 } };
    const on = true;
    const none = {};
    const cases: [string, Record<string, unknown>, string][] = [
      // the spread's className replaces the selector classes written before it; the directive is added
      [`p.a {...o} class:on={on} 'x'`, { o, on }, '<p class="p on">x</p>'],
      [`p {...o} class:on={on} 'x'`, { o, on }, '<p class="p on">x</p>'],
      [`p class:on={on} {...o} 'x'`, { o, on }, '<p class="p on">x</p>'],
      [`p class="a" {...o} class:on={on} 'x'`, { o, on }, '<p class="p on">x</p>'],
      [`p class="a" {...o} class:on={on} 'x'`, { o: none, on }, '<p class="a on">x</p>'],
      [`p.a class="b" {...o} class:on={on} 'x'`, { o: none, on }, '<p class="a b on">x</p>'],
      [`p class={mine} {...o} class:on={on} 'x'`, { o: none, on, mine: ['m', 'n'] }, '<p class="m n on">x</p>'],
      [`p class="a" {...o} class:on={on} 'x'`, { o: { className: undefined }, on }, '<p class="on">x</p>'],
      [`p class="a {t}" {...o} class:on={on} 'x'`, { o: none, on, t: 'z' }, '<p class="a z on">x</p>'],
      [`p {...o} class="a" class:on={on} 'x'`, { o, on }, '<p class="a on">x</p>'],
      [`p {...o} class:on={on} 'x'`, { o: none, on: false }, '<p class="">x</p>'],
      [`p {...o} class:on={on} 'x'`, { o: undefined, on }, '<p class="on">x</p>'],
      // the last spread that has a className wins
      [`p {...a} {...b} class:on={on} 'x'`, { a: { className: 'A' }, b: none, on }, '<p class="A on">x</p>'],
      [`p {...a} {...b} class:on={on} 'x'`, { a: { className: 'A' }, b: { className: 'B' }, on }, '<p class="B on">x</p>'],
      [`p class="k" {...a} title="x" {...b} class:on={on} 'x'`, { a: none, b: { title: 't' }, on }, '<p title="t" class="k on">x</p>'],
      [`p {...r.attrs} class:on={on} 'x'`, { r: { attrs: o }, on }, '<p class="p on">x</p>'],
      // style: the directive wins, the spread's style replaces the own one
      [`p style="top: 1px" {...s} style:color="red" 'x'`, { s }, '<p style="left:0;color:red">x</p>'],
      [`p style="top: 1px" {...s} style:color="red" 'x'`, { s: none }, '<p style="top:1px;color:red">x</p>'],
      [`p {...s} style="top: 1px" style:color="red" 'x'`, { s }, '<p style="top:1px;color:red">x</p>'],
      [`p style:color={c} {...s} 'x'`, { s, c: 'red' }, '<p style="left:0;color:red">x</p>'],
      [`p style={mine} {...s} style:color="red" 'x'`, { s: none, mine: { top: 2 } }, '<p style="top:2px;color:red">x</p>'],
      [`p {...o} {...s} class:on={on} style:color="red" 'x'`, { o, s, on }, '<p class="p on" style="left:0;color:red">x</p>'],
    ];
    it.each(cases)('%s', (source, scope, html) => {
      expect(render(source, scope)).toBe(html);
    });

    it('leaves a spread without a directive as it is', () => {
      expect(render(`p.a {...o} 'x'`, { o })).toBe('<p class="p">x</p>');
      expect(compileJsx(`p {...f()} class="a" 'x'`).code).toContain('{...f()} className="a"');
    });

    it('wants a name or a member chain to read the spread from', () => {
      expect(() => render(`p {...f()} class:on={on} 'x'`, { f: () => o, on })).toThrow('use @const attrs = … and {...attrs}');
      expect(() => render(`p class="a" {...{ b: 1 }} style:color="red" 'x'`)).toThrow("must be a name or a member chain");
      expect(render(`div {\n  @const attrs = f()\n  p {...attrs} class:on={on} 'x'\n}`, { f: () => o, on })).toBe('<div><p class="p on">x</p></div>');
      // before the element's own class or style, a spread is overridden: any expression is fine
      expect(render(`p {...f()} class="a" class:on={on} 'x'`, { f: () => o, on })).toBe('<p class="a on">x</p>');
    });
  });
});

describe('the packages', () => {
  // Vite loads the config of a package without "type": "module" with require, as other tools do
  const names = ['angular', 'astro', 'convert', 'core', 'eleventy', 'express', 'html', 'language-server', 'markdown', 'prettier-plugin', 'react', 'svelte', 'vue'];
  it.each(names)('%s has every entry resolvable by require', (name) => {
    const require = createRequire(new URL(`../packages/${name}/package.json`, import.meta.url));
    const { exports } = require('./package.json') as { exports: Record<string, unknown> };
    for (const entry of Object.keys(exports)) {
      expect(require.resolve(`@braceml/${name}${entry.slice(1)}`)).toContain('dist');
    }
  });
});

describe('the Jest transform', () => {
  /** a project whose own transformer, `fake`, says what it was given */
  function project(): string {
    const root = mkdtempSync(join(tmpdir(), 'braceml-jest-'));
    const fake = join(root, 'node_modules', 'fake');
    mkdirSync(fake, { recursive: true });
    writeFileSync(join(root, 'package.json'), '{}');
    writeFileSync(
      join(fake, 'index.js'),
      `exports.createTransformer = (config) => ({
        process: (source, filename, options) => ({ code: source, config, seen: options.transformerConfig }),
        getCacheKey: () => 'same',
      });`,
    );
    return root;
  }
  const source = "import { braceml } from '@braceml/react';\nexport const A = ({ name }) => braceml`p 'Hi {name}'`;\n";

  it('compiles the templates and hands the code to the transformer of the project', () => {
    const root = project();
    const options = { config: { rootDir: root }, configString: '{}' };
    const transformer = createTransformer({ transformer: 'fake', transformerOptions: { a: 1 } });
    const out = transformer.process(source, join(root, 'a.jsx'), options) as { code: string; config: unknown; seen: unknown };
    expect(out.code).toContain('<p>Hi {name}</p>');
    expect(out.config).toEqual({ a: 1 });
    expect(out.seen).toEqual({ a: 1 });
    // other files go through as they are
    expect(transformer.process('const a = 1;', join(root, 'a.ts'), options)).toMatchObject({ code: 'const a = 1;' });
    // the key follows the compiled code, which a new version of BraceML may change
    const key = transformer.getCacheKey(source, join(root, 'a.jsx'), options);
    expect(transformer.getCacheKey(source, join(root, 'a.jsx'), options)).toBe(key);
    expect(transformer.getCacheKey(source.replace('Hi', 'Yo'), join(root, 'a.jsx'), options)).not.toBe(key);
    rmSync(root, { recursive: true, force: true });
  });

  it('reports an error at its column in the file after escaped backticks', () => {
    const root = project();
    const code = ["import { braceml } from '@braceml/react';", 'const a = braceml`', "  p title='\\`\\`' 'x' 'y' {", '`;', ''].join('\n');
    const transformer = createTransformer({ transformer: 'fake' });
    expect(() => transformer.process(code, join(root, 'a.jsx'), { config: { rootDir: root }, configString: '{}' })).toThrow('a.jsx:3:26');
    rmSync(root, { recursive: true, force: true });
  });

  it('forwards the source map of the compiled code', () => {
    const root = project();
    const options = { config: { rootDir: root }, configString: '{}' };
    const out = createTransformer({ transformer: 'fake' }).process(source, join(root, 'a.jsx'), options) as { map?: { sources: string[] } };
    expect(out.map?.sources).toHaveLength(1);
    rmSync(root, { recursive: true, force: true });
  });

  const mdSource = "import { braceml } from '@braceml/react';\nexport const A = () => braceml`\n  div {\n    md'''\n    # Title\n    '''\n  }\n`;\n";

  it('reads md texts as Markdown with the markdown option, given or loaded by its module name', () => {
    const root = project();
    const options = { config: { rootDir: root }, configString: '{}' };
    const code = (t: ReturnType<typeof createTransformer>) => (t.process(mdSource, join(root, 'a.jsx'), options) as { code: string }).code;
    expect(code(createTransformer({ transformer: 'fake', markdown: markdown() }))).toContain('<h1');
    // a module in the project, so that a JSON config can name it
    mkdirSync(join(root, 'node_modules', '@braceml', 'markdown'), { recursive: true });
    writeFileSync(join(root, 'node_modules', '@braceml', 'markdown', 'index.js'), 'exports.markdown = () => globalThis.__converter;');
    (globalThis as { __converter?: unknown }).__converter = markdown();
    expect(code(createTransformer({ transformer: 'fake', markdown: '@braceml/markdown' }))).toContain('<h1');
    expect(() => createTransformer({ transformer: 'fake', markdown: 'no-such-markdown' }).process(mdSource, join(root, 'a.jsx'), options)).toThrow(
      'needs no-such-markdown',
    );
    rmSync(root, { recursive: true, force: true });
  });

  it('compiles a file once for its cache key and its transform', () => {
    const root = project();
    const options = { config: { rootDir: root }, configString: '{}' };
    const transformer = createTransformer({ transformer: 'fake' });
    const file = join(root, 'a.jsx');
    transformer.getCacheKey(source, file, options);
    // Jest asks for the key of each file and then transforms it
    transformer.getCacheKey(source, file, options);
    vi.mocked(compileJsx).mockClear();
    transformer.getCacheKey(source, file, options);
    expect(compileJsx).toHaveBeenCalledTimes(0);
    vi.mocked(compileJsx).mockClear();
    const other = join(root, 'b.jsx');
    transformer.getCacheKey(source, other, options);
    transformer.process(source, other, options);
    expect(compileJsx).toHaveBeenCalledTimes(1);
    rmSync(root, { recursive: true, force: true });
  });

  it('has a different key for another option or version of BraceML', () => {
    const root = project();
    const options = { config: { rootDir: root }, configString: '{}' };
    const file = join(root, 'a.jsx');
    const key = (o: object) => createTransformer({ transformer: 'fake', ...o }).getCacheKey(mdSource, file, options);
    expect(key({ markdown: '@braceml/markdown' })).not.toBe(key({}));
    expect(key({ indent: '    ' })).not.toBe(key({}));
    rmSync(root, { recursive: true, force: true });
  });

  it('asks for the transformer to hand the code to', () => {
    expect(() => createTransformer()).toThrow('["@braceml/react/jest", { "transformer": "@swc/jest" }]');
  });
});

describe('a branch that is one expression', () => {
  // Radix's asChild clones its only child: a fragment around the element would be cloned instead
  it('is that value, and not a fragment around it', () => {
    const child = createElement('b');
    const source = "if on {\n  '{child}'\n} else {\n  p 'other'\n}";
    expect(element(source, { on: true, child })).toBe(child);
    expect(element(source, { on: false, child }).type).toBe('p');
    expect(element("if on {\n  ' {child} '\n}", { on: true, child }).type).toBe(Fragment);
  });
});

describe('the children array', () => {
  // react-i18next numbers the children of a Trans by position
  it('has one string for each text, and one value for each expression in it', () => {
    const children = (source: string) => element(source).props.children;
    const br = expect.anything();
    expect(children(`p {\n  'All '\n  br\n  ' and '\n  br\n  ' now'\n}`)).toEqual(['All ', br, ' and ', br, ' now']);
    expect(children(`p {\n  ' {1} left '\n  br\n}`)).toEqual([' ', 1, ' left ', br]);
    expect(children(`p {\n  'named'\n  " '"\n  br\n}`)).toEqual(['named', " '", br]);
    // an entity is read in JSX text only
    expect(children(`p {\n  br\n  ' &amp; more '\n  br\n}`)).toEqual([br, ' & more ', br]);
  });
});

describe('an interpolated attribute value', () => {
  const jsx = (source: string) => compileJsx(source, { names: { Await: 'Await', cx: 'cx' } }).code;

  it('keeps a template literal in its expression', () => {
    const code = jsx("a href=\"/u/{ok ? '}' : `x`}\" 'x'");
    expect(code).toContain('href={`/u/${ok ? \'}\' : `x`}`}');
  });

  it('is valid JSX with a template literal in its expression', () => {
    const code = jsx("a href=\"/u/{ok ? '}' : `x`}\" 'x'");
    expect(() => transformSync(`const output = (${code});`, { loader: 'jsx' })).not.toThrow();
  });

  it('splits two expressions after a property named like a keyword and a division', () => {
    expect(jsx("a href=\"{s.new / 2} and {t / 3}\" 'x'")).toContain('href={`${s.new / 2} and ${t / 3}`}');
  });

  it('keeps an unclosed brace as text', () => {
    expect(jsx('a href="a {b" \'x\'')).toContain('href={`a {b`}');
  });

  it('keeps a quoted brace in its expression', () => {
    expect(jsx("a href=\"/u/{ok ? '}' : 1}\" 'x'")).toContain("href={`/u/${ok ? '}' : 1}`}");
  });
});

describe('a static class over several lines', () => {
  it('escapes a carriage return in the JavaScript string, in react and astro', () => {
    const source = 'div class="a\r\nb" class:x={y}';
    const jsx = compileJsx(source).code;
    expect(jsx).toContain("cx('a\\r\\nb', y && 'x')");
    expect(jsx).not.toContain('\r');
    expect(compileAstro(source)).toContain("['a\\r\\nb', { x: y }]");
  });
});

describe('event and attribute names with no JSX alias in the react target', () => {
  it('maps onscrollend, fetchpriority and popovertarget to their JSX names', () => {
    const { code } = compileJsx("div onscrollend={f}\nimg fetchpriority=high\nbutton popovertarget=x popovertargetaction=hide 'Close'");
    expect(code).not.toContain('onScrollend');
    expect(code).toContain('onScrollEnd');
    expect(code).toContain('fetchPriority');
    expect(code).toContain('popoverTarget');
    expect(code).toContain('popoverTargetAction');
  });
});

// 29.2 step 10: the type checker reads these in the compiled copy that `braceml check` makes
describe('a @ts-expect-error or @ts-ignore comment in a group of attributes, in the react target', () => {
  const jsx = (source: string) => compileJsx(source).code.trimEnd();

  it('is printed on its own line above the attribute after it, and each attribute has its own line', () => {
    expect(jsx('Box(\n  bare\n  // @ts-expect-error why\n  a="x"\n  b={1}\n)')).toBe('<Box\n  bare\n  // @ts-expect-error why\n  a="x"\n  b={1} />');
    expect(jsx('Box(\n  /* @ts-ignore */\n  a="x"\n)')).toBe('<Box\n  /* @ts-ignore */\n  a="x" />');
    // the comment of the first attribute comes after the ones the printer puts first
    expect(jsx('Box#top(\n  // @ts-ignore\n  a="x"\n)')).toBe('<Box\n  id="top"\n  // @ts-ignore\n  a="x" />');
    // a text child is not on the line of the last attribute, where the comment would cover it too
    expect(jsx("Box(\n  // @ts-ignore\n  {...rest}\n) 'x'")).toBe('<Box\n  // @ts-ignore\n  {...rest}>\n  x\n</Box>');
    expect(jsx("Box(\n  // @ts-ignore\n  a=1\n) '{x}'")).toBe('<Box\n  // @ts-ignore\n  a="1">\n  {x}\n</Box>');
    // with no directive the text stays on the line of the tag, as it did
    expect(jsx("Box(\n  a=1\n) '{x}'")).toBe('<Box a="1">{x}</Box>');
  });

  it('leaves a plain note dropped and the one-line layout as it was', () => {
    expect(jsx('Box(\n  bare\n  // a note\n  a="x"\n  b={1}\n)')).toBe('<Box bare a="x" b={1} />');
    expect(jsx('Box bare a="x" b={1}')).toBe('<Box bare a="x" b={1} />');
  });

  it('is an error above an attribute that is printed somewhere else', () => {
    for (const name of ['class="a"', 'style="b: c"', 'class:on={x}', 'style:color="red"', 'bind:this={el}', '{@attach tip}']) {
      expect(() => compileJsx(`p(\n  // @ts-expect-error\n  ${name}\n)`), name).toThrow(/@ts-expect-error or @ts-ignore comment can't be above/);
    }
    expect(() => compileJsx('p(\n  /* @ts-ignore\n  */\n  id2="a"\n)')).toThrow(/can't be on more than one line/);
  });
});
