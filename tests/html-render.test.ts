import { existsSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { describe, expect, it } from 'vitest';
import { compileHtml, compileHtmlFunction, compileHtmlModule } from '@braceml/html';
import { compileHtmlFile, compileHtmlFileModule } from '@braceml/html/node';
import { hasInterpolation, parse, walk } from '@braceml/core';
import { fixtureOptions } from './targets.js';

const render = (source: string, data: Record<string, unknown> = {}) => compileHtmlFunction(source)(data);

describe('html render functions', () => {
  it('prints what compileHtml prints for templates without expressions', () => {
    const root = fileURLToPath(new URL('../spec/fixtures/', import.meta.url));
    let checked = 0;
    for (const name of readdirSync(root)) {
      const expected = join(root, name, 'expected.html');
      if (!existsSync(expected)) continue;
      const input = readFileSync(join(root, name, 'input.braceml'), 'utf8');
      // components, and `{expr}` in text or attribute values, which compileHtml prints as written
      let skip = false;
      const options = fixtureOptions(join(root, name));
      walk(parse(input, options), (node) => {
        if (node.type === 'Element' && node.component) skip = true;
        if (node.type === 'Text' && hasInterpolation(node.value)) skip = true;
        if (node.type === 'Element' && node.attributes.some((a) => a.kind === 'static' && hasInterpolation(a.value ?? ''))) skip = true;
      });
      if (skip) continue;
      expect(compileHtmlFunction(input, options)({}), name).toBe(readFileSync(expected, 'utf8'));
      checked++;
    }
    expect(checked).toBeGreaterThan(3);
  });

  it('renders svelte:element from the data and checks the name', () => {
    expect(render(`svelte:element this={tag} class=a 'hi'`, { tag: 'section' })).toBe('<section class="a">hi</section>\n');
    expect(render('svelte:element this={tag} {...p}', { tag: 'input', p: { type: 'text' } })).toBe('<input type="text">\n');
    expect(render('svelte:element this={tag}', { tag: 'div' })).toBe('<div></div>\n');
    expect(render("svelte:element this={tag} {\n  p 'x'\n}", { tag: 'div' })).toBe('<div>\n  <p>x</p>\n</div>\n');
    expect(() => render('svelte:element this={tag}', { tag: 'a b' })).toThrow('not a valid tag name');
    expect(() => render("svelte:element this={tag} 'x'", { tag: 'br' })).toThrow('void element');
    expect(() => compileHtmlFunction('svelte:element')).toThrow("needs this={tag}");
  });

  it('reads plain names from the data and escapes expressions', () => {
    expect(render(`p 'Hello {name}'`, { name: '<b>Ada</b>' })).toBe('<p>Hello &lt;b&gt;Ada&lt;/b&gt;</p>\n');
    expect(render(`p 'Hi {user?.name ?? "guest"}'`, {})).toBe('<p>Hi guest</p>\n');
    expect(render(`p '{Math.max(a, 2)} {JSON.stringify(o)}'`, { a: 1, o: { x: 1 } })).toBe(
      '<p>2 {&quot;x&quot;:1}</p>\n',
    );
    expect(render(`p '{\`\${a}-\${b.c}\`}'`, { a: 1, b: { c: 2 } })).toBe('<p>1-2</p>\n');
    expect(render(`p 'Missing: {nothing}.'`)).toBe('<p>Missing: .</p>\n');
  });

  it('reads names from the data even when a global has the same name', () => {
    expect(render(`p '{performance.score}'`, { performance: { score: 9 } })).toBe('<p>9</p>\n');
    expect(render(`p '{typeof globalThis} {typeof performance.now}'`)).toBe('<p>object function</p>\n');
  });

  it('reads names that are not ASCII', () => {
    expect(render(`p '{año}'`, { año: 2026 })).toBe('<p>2026</p>\n');
  });

  it('leaves literal text as written', () => {
    expect(render(`p 'a &amp; <em>b</em>'`)).toBe('<p>a &amp; <em>b</em></p>\n');
  });

  it('renders attributes', () => {
    expect(render(`a href="/u/{id}" title={t} 'x'`, { id: 7, t: 'a "b"' })).toBe(
      '<a href="/u/7" title="a &quot;b&quot;">x</a>\n',
    );
    expect(render(`input disabled={off} checked={on} value={v}`, { off: false, on: true, v: null })).toBe(
      '<input checked>\n',
    );
    expect(render(`p.a class="b {c}" class:on={on} class:off={!on} 'x'`, { c: 'd', on: true })).toBe(
      '<p class="a b d on">x</p>\n',
    );
    expect(render(`p class={['a', { b: true, c: false }]} 'x'`)).toBe('<p class="a b">x</p>\n');
    expect(render(`p class={none} 'x'`, {})).toBe('<p>x</p>\n');
    expect(render(`p style="color: red" style:width="{w}px" style:top={none} 'x'`, { w: 3 })).toBe(
      '<p style="color: red; width: 3px">x</p>\n',
    );
    expect(render(`input {...attrs}`, { attrs: { type: 'text', required: true, hidden: false, onclick() {} } })).toBe(
      '<input type="text" required>\n',
    );
  });

  it('renders blocks', () => {
    const list = `ul {\n  each users as user, i (user.id) {\n    li '{i + 1}. {user.name}'\n  } else {\n    li 'No users'\n  }\n}`;
    expect(render(list, { users: [{ id: 1, name: 'Ada' }, { id: 2, name: 'Grace' }] })).toBe(
      '<ul>\n  <li>1. Ada</li>\n  <li>2. Grace</li>\n</ul>\n',
    );
    expect(render(list, { users: [] })).toBe('<ul>\n  <li>No users</li>\n</ul>\n');
    expect(render(`each slots as _, i { p '{i}' }`, { slots: { length: 2 } })).toBe('<p>0</p>\n<p>1</p>\n');
    expect(render(`each letters as l { p '{l}' }`, { letters: new Set(['a']) })).toBe('<p>a</p>\n');
    expect(render(`each entries as [k, v] { p '{k}={v}' }`, { entries: [['a', 1]] })).toBe('<p>a=1</p>\n');
    const branch = `if n > 1 { p 'many' } else if n === 1 { p 'one' } else { p 'none' }`;
    expect([0, 1, 2].map((n) => render(branch, { n }))).toEqual(['<p>none</p>\n', '<p>one</p>\n', '<p>many</p>\n']);
    expect(render(`key k { p 'x' }`, { k: 1 })).toBe('<p>x</p>\n');
    const choice = `switch s { case 'a', 'b' { p 'ab' } default { p 'other' } }`;
    expect(['b', 'z'].map((s) => render(choice, { s }))).toEqual(['<p>ab</p>\n', '<p>other</p>\n']);
    expect(render(`switch s { default { p 'always' } }`, { s: 1 })).toBe('<p>always</p>\n');
  });

  it('renders snippets and @const', () => {
    const source = `snippet row(user) {\n  td '{user.name}'\n}\ntable > tbody {\n  each users as user {\n    @const label = user.name.toUpperCase()\n    tr {\n      @render row(user)\n      td '{label}'\n    }\n  }\n}`;
    expect(render(source, { users: [{ name: 'Ada' }] })).toBe(
      '<table>\n  <tbody>\n    <tr>\n      <td>Ada</td>\n      <td>ADA</td>\n    </tr>\n  </tbody>\n</table>\n',
    );
  });

  it('reads the types in a snippet signature, as a .svelte or .tsx component has them', () => {
    const source = `snippet cell(text: string | undefined) {\n  td '{text}'\n}\nsnippet pair<T>({ a, b }: { a: T; b?: number }, n?: number = 2, ...rest: T[]) {\n  td '{a}{b}{n}'\n}\ntable > tr {\n  @render cell('x')\n  @render pair({ a: 1, b: 2 })\n}`;
    expect(render(source, {})).toBe('<table>\n  <tr>\n    <td>x</td>\n    <td>122</td>\n  </tr>\n</table>\n');
  });

  it('adds no whitespace inside pre', () => {
    expect(render("div > pre > code '''\n  a {x}\n    b\n  '''", { x: '<' })).toBe(
      '<div>\n  <pre><code>a &lt;\n  b</code></pre>\n</div>\n',
    );
  });

  it('adds no whitespace inside pre and textarea in children of a component', () => {
    const Layout = compileHtmlFunction(`main {\n  @render children()\n}`);
    const page = `div {\n  Layout {\n    pre > code '''\n      a\n        b\n      '''\n    textarea '{v}'\n    p 'x'\n  }\n}`;
    expect(render(page, { Layout, v: 'x\ny' })).toBe(
      '<div>\n  <main>\n    <pre><code>a\n  b</code></pre>\n    <textarea>x\ny</textarea>\n    <p>x</p>\n  </main>\n</div>\n',
    );
  });

  it('lets spread attributes override earlier ones and drops unsafe keys', () => {
    const attrs = { 'x><img src=x onerror=alert(1)>': 1, onclick: 'alert(2)', title: 'a "b"', class: 'b', hidden: true };
    expect(render(`div.a#x title=t {...attrs} 'x'`, { attrs })).toBe('<div id="x" class="b" title="a &quot;b&quot;" hidden>x</div>\n');
    expect(render(`div {...attrs} title="t &amp; u" 'x'`, { attrs: { title: 'no' } })).toBe('<div title="t &amp; u">x</div>\n');
    expect(render(`div {...a} {...b} 'x'`, { a: { id: 'p', lang: 'en' }, b: { id: 'q' } })).toBe('<div id="q" lang="en">x</div>\n');
  });

  it('requires @render to call something', () => {
    expect(() => render(`div > @render s`, { s: '<b>x</b>' })).toThrow("'@render s' must call a snippet or function");
  });

  it('inserts @html unescaped', () => {
    expect(render(`div { @html body }`, { body: '<b>x</b>' })).toBe('<div>\n  <b>x</b>\n</div>\n');
  });

  it('calls components from the data with props, children and snippets', () => {
    const Card = compileHtmlFunction(`section.card {\n  h2 '{title}'\n  @render children?.()\n  @render footer?.()\n}`);
    const page = `main {\n  Card title="Hi {name}" {\n    p 'Body'\n    snippet footer() {\n      small 'End'\n    }\n  }\n}`;
    expect(render(page, { Card, name: 'Ada' })).toBe(
      '<main>\n  <section class="card">\n    <h2>Hi Ada</h2>\n    <p>Body</p>\n    <small>End</small>\n  </section>\n</main>\n',
    );
    expect(() => render(`Card`)).toThrow("Component 'Card' is not defined");
  });

  it('awaits promises', async () => {
    const source = `await load() {\n  p 'Loading'\n} then v {\n  p '{v}'\n} catch e {\n  p.error '{e.message}'\n}`;
    const fn = compileHtmlFunction(source);
    await expect(fn({ load: async () => 'done' })).resolves.toBe('<p>done</p>\n');
    await expect(fn({ load: async () => { throw new Error('nope'); } })).resolves.toBe('<p class="error">nope</p>\n');
    await expect(compileHtmlFunction(`p '{await v}'`)({ v: Promise.resolve(1) })).resolves.toBe('<p>1</p>\n');
  });

  it('reports a sync template rendering an async component', () => {
    const Async = compileHtmlFunction(`p '{await v}'`);
    expect(() => render(`Async`, { Async, v: Promise.resolve(1) })).toThrow("'Async' returned a promise");
  });

  it('does not take a component from the globals of JavaScript (audit B11)', () => {
    for (const strict of [false, true]) {
      for (const name of ['Date', 'String', 'Function', 'Object', 'Error', 'Map']) {
        expect(() => compileHtmlFunction(`${name} title="x"`, { strict })({})).toThrow(`Component '${name}' is not defined`);
      }
      const Date = compileHtmlFunction(`p 'mine {title}'`, { strict });
      expect(compileHtmlFunction(`Date title="x"`, { strict })({ Date })).toBe('<p>mine x</p>\n');
      expect(compileHtmlFunction(`Date title="y"`, { strict })({}, { Date })).toBe('<p>mine y</p>\n');
      expect(() => compileHtmlFunction(`Intl.DateTimeFormat title="x"`, { strict })({})).toThrow("Component 'Intl.DateTimeFormat' is not defined");
      const Ui = { Card: compileHtmlFunction(`p 'card {title}'`, { strict }) };
      expect(compileHtmlFunction(`Ui.Card title="x"`, { strict })({ Ui })).toBe('<p>card x</p>\n');
      expect(compileHtmlFunction(`Intl.DateTimeFormat title="x"`, { strict })({ Intl: { DateTimeFormat: Ui.Card } })).toBe('<p>card x</p>\n');
      // a non-enumerable name is not in the scope the template reads
      expect(() => compileHtmlFunction(`Date title="x"`, { strict })(Object.defineProperty({}, 'Date', { value: Ui.Card }))).toThrow("Component 'Date' is not defined");
      expect(compileHtmlFunction(`p '{Math.max(1, 2)} {typeof process}'`, { strict })({})).toBe('<p>2 object</p>\n');
    }
  });

  it('reports invalid expressions at their position', () => {
    expect(() => render(`p 'ok'\np '{a +}'`)).toThrow(/Invalid JavaScript in 'a \+'.*\(2:3\)/s);  });

  it('rejects an each over a value that is not a list, at the template position', () => {
    const src = `p 'a'\neach xs as x { b '{x}' } else { i 'none' }`;
    expect(() => render(src, { xs: 3 })).toThrow(/each needs a list, got number \(2:1\)/);
    expect(() => render(src, { xs: { a: 1 } })).toThrow(/each needs a list, got object \(2:1\)/);
    expect(() => render(src, { xs: true })).toThrow('each needs a list, got boolean');
    expect(() => render(src, { xs: () => [] })).toThrow('each needs a list, got function');
  });

  it('keeps looping over lists, strings, Map, Set, typed arrays and array-likes', () => {
    const src = `each xs as x { b '{x}' } else { i 'none' }`;
    expect(render(src, { xs: null })).toBe('<i>none</i>\n');
    expect(render(src, { xs: undefined })).toBe('<i>none</i>\n');
    expect(render(src, { xs: [] })).toBe('<i>none</i>\n');
    expect(render(src, { xs: ['a', 'b'] })).toBe('<b>a</b>\n<b>b</b>\n');
    expect(render(src, { xs: 'hi' })).toBe('<b>h</b>\n<b>i</b>\n');
    expect(render(src, { xs: new Set(['a']) })).toBe('<b>a</b>\n');
    expect(render(src, { xs: new Map([['k', 'v']]) })).toBe('<b>k,v</b>\n');
    expect(render(src, { xs: new Uint8Array([1, 2]) })).toBe('<b>1</b>\n<b>2</b>\n');
    expect(render(src, { xs: { length: 2, 0: 'a', 1: 'b' } })).toBe('<b>a</b>\n<b>b</b>\n');
  });

  it('rejects what HTML cannot hold', () => {
    expect(() => render(`button onclick={save} 'x'`)).toThrow("Event handlers can't be rendered to HTML");
    expect(() => render(`input bind:value={v}`)).toThrow("'bind:' directives can't be rendered to HTML");
    expect(() => render(`div {@attach f} 'x'`)).toThrow("'{@attach}' is not supported by the html target");
    expect(() => render(`svelte:head { title 'x' }`)).toThrow('is not supported by the html target');
  });

  it('keeps compileHtml static', () => {
    expect(() => compileHtml(`if a { p 'x' }`)).toThrow("'if' block is not supported");
  });

  it('writes a standalone ES module', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'braceml-'));
    const file = join(dir, 'page.mjs');
    writeFileSync(file, compileHtmlModule(`ul { each xs as x { li '{x}' } }`));
    const mod = await import(pathToFileURL(file).href);
    expect(mod.default({ xs: ['a', 'b'] })).toBe('<ul>\n  <li>a</li>\n  <li>b</li>\n</ul>\n');
  });

  it('is available from the CLI with --module', () => {
    const root = fileURLToPath(new URL('..', import.meta.url));
    const dir = mkdtempSync(join(tmpdir(), 'braceml-'));
    const input = join(dir, 'page.braceml');
    writeFileSync(input, `p '{x}'`);
    const run = (...args: string[]) =>
      spawnSync(process.execPath, ['--import', 'tsx', 'packages/cli/src/index.ts', ...args], { cwd: root, encoding: 'utf8' });
    const ok = run(input, '--module');
    expect(ok.status).toBe(0);
    expect(ok.stdout).toContain('export default render;');
    const bad = run(input, '--module', '-t', 'svelte');
    expect(bad.status).toBe(1);
    expect(bad.stderr.trim()).toBe('--module works only with the html target.');
  });
});

describe('html components from files', () => {
  /** Writes `files` to a new directory and returns its path. */
  const project = (files: Record<string, string>) => {
    const dir = mkdtempSync(join(tmpdir(), 'braceml-'));
    for (const [name, source] of Object.entries(files)) writeFileSync(join(dir, name), source);
    return dir;
  };

  it('renders a layout with children, props and named snippets', () => {
    const dir = project({
      'Layout.braceml': `html lang=en {\n  head > title '{title}'\n  body {\n    @render children()\n    @render footer?.()\n  }\n}`,
      'page.braceml': `Layout title="Home" {\n  h1 'Hello {name}'\n  snippet footer() {\n    p 'End'\n  }\n}`,
    });
    const render = compileHtmlFile(join(dir, 'page.braceml'), { components: dir });
    expect(render({ name: 'Ada' })).toBe(
      '<html lang="en">\n  <head>\n    <title>Home</title>\n  </head>\n  <body>\n    <h1>Hello Ada</h1>\n    <p>End</p>\n  </body>\n</html>\n',
    );
  });

  it('compiles nested and recursive components once each', () => {
    const dir = project({
      'Tree.braceml': `ul {\n  each nodes as node {\n    li {\n      Label text={node.name}\n      if node.children {\n        Tree nodes={node.children}\n      }\n    }\n  }\n}`,
      'Label.braceml': `span '{text}'`,
      'page.braceml': `Tree nodes={tree}\nLabel text="done"`,
    });
    const file = join(dir, 'page.braceml');
    const code = compileHtmlFileModule(file, { components: dir });
    expect(code.match(/function \$\$c\d+_Tree\(/g)).toHaveLength(1);
    expect(code.match(/function \$\$c\d+_Label\(/g)).toHaveLength(1);
    const html = compileHtmlFile(file, { components: dir })({ tree: [{ name: 'a', children: [{ name: 'b' }] }] });
    expect(html).toBe(
      '<ul>\n  <li>\n    <span>a</span>\n    <ul>\n      <li>\n        <span>b</span>\n      </li>\n    </ul>\n  </li>\n</ul>\n<span>done</span>\n',
    );
  });

  it('lets pages and components read globals that their own data overrides', () => {
    const dir = project({
      'Layout.braceml': `main {\n  h1 '{site}: {title}'\n  @render children()\n}`,
      'page.braceml': `Layout title="Home" {\n  p '{site} {name}'\n}`,
    });
    const render = compileHtmlFile(join(dir, 'page.braceml'), { components: dir });
    expect(render({ name: 'Ada' }, { site: 'Blog', name: 'ignored' })).toBe(
      '<main>\n  <h1>Blog: Home</h1>\n  <p>Blog Ada</p>\n</main>\n',
    );
  });

  it('searches the directories in order and leaves unknown names to the data', () => {
    const a = project({ 'Card.braceml': `p 'from a'` });
    const b = project({ 'Card.braceml': `p 'from b'`, 'Note.braceml': `p 'note'`, 'page.braceml': `Card\nNote\nBadge` });
    const render = compileHtmlFile(join(b, 'page.braceml'), { components: [a, b] });
    const Badge = compileHtmlFunction(`b 'badge'`);
    expect(render({ Badge, Card: () => 'ignored' })).toBe('<p>from a</p>\n<p>note</p>\n<b>badge</b>\n');
    expect(() => render()).toThrow("Component 'Badge' is not defined");
  });

  it('makes the page async when a component awaits', async () => {
    const dir = project({ 'User.braceml': `p '{(await load()).name}'`, 'page.braceml': `main > User load={load}` });
    const result = compileHtmlFile(join(dir, 'page.braceml'), { components: dir })({ load: async () => ({ name: 'Ada' }) });
    await expect(result).resolves.toBe('<main>\n  <p>Ada</p>\n</main>\n');
  });

  it('reports errors in the component file', () => {
    const dir = project({ 'Bad.braceml': `p 'ok'\np '{a +}'`, 'page.braceml': `Bad` });
    expect(() => compileHtmlFile(join(dir, 'page.braceml'), { components: dir })).toThrow(/Bad\.braceml:2:3/);
  });

  it('works with a resolver that gives no filename', () => {
    const sources: Record<string, string> = { Item: `li '{n}'\nif n < 3 {\n  Item n={n + 1}\n}` };
    const render = compileHtmlFunction(`ul {\n  Item n={1}\n}`, {
      resolveComponent: (name) => (name in sources ? { source: sources[name] } : null),
    });
    expect(render()).toBe('<ul>\n  <li>1</li>\n  <li>2</li>\n  <li>3</li>\n</ul>\n');
  });

  it('bundles components into one module from the CLI', async () => {
    const root = fileURLToPath(new URL('..', import.meta.url));
    const dir = project({ 'Card.braceml': `section > h2 '{title}'`, 'page.braceml': `Card title={t}` });
    const out = join(dir, 'page.mjs');
    const run = (...args: string[]) =>
      spawnSync(process.execPath, ['--import', 'tsx', 'packages/cli/src/index.ts', ...args], { cwd: root, encoding: 'utf8' });
    const ok = run(join(dir, 'page.braceml'), '--module', '--components', dir, '-o', out);
    expect(ok.stderr).toBe('');
    expect(ok.status).toBe(0);
    const mod = await import(pathToFileURL(out).href);
    expect(mod.default({ t: 'Hi' })).toBe('<section>\n  <h2>Hi</h2>\n</section>\n');
    const bad = run(join(dir, 'page.braceml'), '--components', dir);
    expect(bad.status).toBe(1);
    expect(bad.stderr.trim()).toBe('--components works only with --module.');
  });
});

describe('html render compile checks', () => {
  it('emits an expression with the line break it was checked with', () => {
    expect(render("p '{a // c\n}'", { a: 'x' })).toBe('<p>\n  x\n</p>\n');
    expect(render("p class={a // c\n}", { a: 'k' })).toBe('<p class="k"></p>\n');
  });

  it('finds the end of an interpolated expression that holds a regex literal', () => {
    expect(compileHtmlFunction("p '{/}/.test(s) ? 1 : 2}'", { strict: true })({ s: 'a}' })).toBe('<p>1</p>\n');
  });

  it('finds the end of an interpolated expression that holds a comment', () => {
    expect(compileHtmlFunction("p '{a /* } */}'")({ a: 1 })).toBe('<p>1</p>\n');
  });

  // the names a template reads, as the module declares them from the data
  const namesOf = (source: string) =>
    [...compileHtmlModule(source).matchAll(/\$\$get\(\$\$scope, "([^"]+)"\)/g)].map((m) => m[1]).sort();

  it('reads the names after a regex literal with a quote', () => {
    expect(compileHtmlFunction("p title={/'/.test(who) ? 'y' : 'n'} 'x'")({ who: "it's" })).toBe('<p title="y">x</p>\n');
  });

  it('lists the names after a regex literal with a quote', () => {
    expect(namesOf("p title={/'/.test(who) ? 'y' : 'n'} 'x'")).toEqual(['who']);
  });

  it('does not read the words of a regex literal as names', () => {
    expect(namesOf("p title={/nothere/.test(a) ? 1 : 2} 'x'")).toEqual(['a']);
  });

  it('does not read the words of a regex literal with a class as names', () => {
    expect(namesOf("p title={/[/]nothere/.test(a) ? 1 : 2} 'x'")).toEqual(['a']);
  });

  it('reads the names of a division', () => {
    expect(namesOf("p title={x / y / z} 'x'")).toEqual(['x', 'y', 'z']);
  });

  it('does not read a comment as code', () => {
    expect(namesOf("p title={a /* nothere */ + b} 'x'")).toEqual(['a', 'b']);
    expect(namesOf("p title={a // nothere\n + b} 'x'")).toEqual(['a', 'b']);
  });

  it('reads the names in the holes of a template literal, and not its text', () => {
    const src = "p title={`nothere ${who} ${n + `${m} nope`}`} 'x'";
    expect(namesOf(src)).toEqual(['m', 'n', 'who']);
    expect(compileHtmlFunction(src)({ who: 'W', n: 1, m: 2 })).toBe('<p title="nothere W 12 nope">x</p>\n');
  });

  it('does not read a property after . as a name, and reads one after ...', () => {
    expect(namesOf("p '{o.nope + o . gone + o?.maybe}'")).toEqual(['o']);
    expect(namesOf("p '{[...xs, ...ys].length}'")).toEqual(['xs', 'ys']);
    expect(namesOf("p '{x1 + a2b + 0xff + 1e3 + 1.5e2}'")).toEqual(['a2b', 'x1']);
  });

  it('reads the names after a property named like a keyword and a division', () => {
    expect(compileHtmlFunction("p '{(stats.new / total) / 2}'")({ stats: { new: 4 }, total: 2 })).toBe('<p>1</p>\n');
  });

  it('lists the names after a property named like a keyword and a division', () => {
    expect(namesOf("p '{stats.in / total / 2}'")).toEqual(['stats', 'total']);
  });

  it('reports an each name used twice as a BraceML error', () => {
    expect(() => compileHtmlFunction("each xs as i, i { p '{i}' }")).toThrow(/Invalid JavaScript.*already been declared/);
    expect(() => compileHtmlFunction("each xs as { a }, a { p '{a}' }")).toThrow(/Invalid JavaScript.*already been declared/);
  });

  it('reads the names in a snippet default', () => {
    const src = "snippet row(a = b) { p '{a}' }\n@render row()";
    expect(render(src, { b: 'dflt' })).toBe('<p>dflt</p>\n');
  });

  it('checks @const as the const it emits', () => {
    expect(() => compileHtmlFunction('@const x')).toThrow(/Invalid JavaScript/);
    expect(render("each xs as x {\n  @const y = x\n  p '{y}'\n}", { xs: [1, 2] })).toBe('<p>1</p>\n<p>2</p>\n');
  });
});

describe('html render reads own properties only', () => {
  it('prints only the own keys of a spread', () => {
    const o = Object.create({ evil: 'y' }) as Record<string, string>;
    o.good = 'x';
    expect(render('div {...o}', { o })).toBe('<div good="x"></div>\n');
  });

  it('does not read names from Object.prototype', () => {
    expect(render("p '{constructor}'")).toBe('<p></p>\n');
    expect(render("p '{toString}'", {})).toBe('<p></p>\n');
    expect(() => compileHtmlFunction("p '{constructor}'", { strict: true })({})).toThrow(/'constructor' is not in the data/);
  });
});

describe('html render ignores a polluted Object.prototype', () => {
  const polluted = (run: () => void) => {
    (Object.prototype as Record<string, unknown>).title = '<polluted>';
    (Object.prototype as Record<string, unknown>).children = () => 'EVIL';
    try {
      run();
    } finally {
      delete (Object.prototype as Record<string, unknown>).title;
      delete (Object.prototype as Record<string, unknown>).children;
    }
  };

  it('does not read an inherited @props name or children', () => {
    polluted(() => {
      expect(render("@props title\np '{title}'")).toBe('<p></p>\n');
      expect(render("@props title\np '{title}'", {})).toBe('<p></p>\n');
      expect(compileHtmlFunction("@props title\np '{title}'", { strict: true })({})).toBe('<p></p>\n');
      expect(render("@props title = 'dflt'\np '{title}'")).toBe('<p>dflt</p>\n');
      expect(() => render("@props title\n@render children()")).toThrow(/children is not a function/);
    });
  });

  it('reads inherited names of globalThis as missing in strict and as placeholders in preview', () => {
    expect(() => compileHtmlFunction("p '{toString}'", { strict: true })({})).toThrow(/'toString' is not in the data/);
    expect(compileHtmlFunction("p '{constructor}'", { preview: true })({})).toBe('<p>constructor</p>\n');
  });
});

describe('class and style next to a spread', () => {
  const data = { o: { class: 'y', style: 'color: blue' }, b: true, Card: (p: Record<string, unknown>) => `<card class="${p.class}">` };
  const rows: [string, string][] = [
    ['.sel {...o} class="x"', '<div class="sel x" style="color: blue"></div>\n'],
    ['div class="x" {...o} class:on={b}', '<div class="y on" style="color: blue"></div>\n'],
    ['div class:on={b} {...o}', '<div class="y on" style="color: blue"></div>\n'],
    ['div style:color="red" {...o}', '<div class="y" style="color: blue; color: red"></div>\n'],
    ['div style="margin: 0" {...o} style:color="red"', '<div style="color: blue; color: red" class="y"></div>\n'],
    ['Card class="x" {...o}', '<card class="y">'],
    ['Card.sel {...o}', '<card class="y">'],
  ];

  it.each(rows)('renders %s as Svelte does', (src, expected) => {
    expect(render(src, data)).toBe(expected);
  });

  it('keeps a later class and the order of the other attributes', () => {
    expect(render('Card {...o} class="x"', data)).toBe('<card class="x">');
    expect(render('div.a#x title=t {...o}', data)).toBe('<div id="x" class="y" title="t" style="color: blue"></div>\n');
  });
});

describe('style:x|important', () => {
  const o = { style: 'margin: 0' };
  it('appends !important to the value, as Svelte does', () => {
    expect(render('div style:color|important="red" style:top=1px', {})).toBe('<div style="color: red !important; top: 1px"></div>\n');
  });
  it('keeps it next to a spread', () => {
    expect(render('div style:color|important="red" {...o}', { o })).toBe('<div style="margin: 0; color: red !important"></div>\n');
  });
});

describe('the order of a component\'s props', () => {
  const keys = (p: Record<string, unknown>) => Object.keys(p).join(',');
  const data = { Card: keys, t: 'x', o: { a: 1 } };
  it('puts class last when there is no spread, as before', () => {
    expect(render('Card.sel title=t', data)).toBe(`title,class`);
    expect(render('Card#i.sel title=t', data)).toBe(`id,title,class`);
  });
  it('puts class before a spread so that a later spread replaces it', () => {
    expect(render('Card.sel title=t {...o}', data)).toBe(`class,title,a`);
  });
});
