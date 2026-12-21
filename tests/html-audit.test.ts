import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, relative } from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { BraceMLError, originalOffset, positionAt } from '@braceml/core';
import type { Segment } from '@braceml/core';
import { compileHtmlCheck, compileHtmlFunction } from '@braceml/html';
import { createRenderer } from '@braceml/html/node';
import { braceml } from '@braceml/express';

// the `views` option of every renderer the Express engine makes
const created = vi.hoisted(() => [] as string[]);
vi.mock('@braceml/html/node', async (original) => {
  const real = await original<typeof import('@braceml/html/node')>();
  return { ...real, createRenderer: (options: Parameters<typeof real.createRenderer>[0]) => (created.push(options.views), real.createRenderer(options)) };
});

// audit 12-20, section 2.2 (WP11): the server renderer and its check

const run = (source: string, data: Record<string, unknown> = {}, components: Record<string, string> = {}, options: Record<string, unknown> = {}) =>
  compileHtmlFunction(source, { resolveComponent: (name) => (components[name] ? { source: components[name], filename: `/v/${name}.braceml` } : null), ...options })(data) as string;

describe('scanNames and usesAwait read what a pattern holds', () => {
  it('reads a destructuring default of an each pattern from the data', () => {
    expect(run(`each items as { name = fallback } {\n  p '{name}'\n}`, { items: [{}, { name: 'b' }], fallback: 'x' })).toBe('<p>x</p>\n<p>b</p>\n');
  });

  it('reads a computed key of an each pattern from the data', () => {
    expect(run(`each items as { [key]: v } {\n  p '{v}'\n}`, { items: [{ a: 1 }], key: 'a' })).toBe('<p>1</p>\n');
  });

  it('reads a destructuring default of a then pattern from the data', async () => {
    const out = run(`await p {\n  p 'wait'\n} then { name = fallback } {\n  p '{name}'\n}`, { p: Promise.resolve({}), fallback: 'x' });
    expect(await out).toBe('<p>x</p>\n');
  });

  it('is async when a default of an each pattern awaits', async () => {
    const out = run(`each items as { name = await dflt() } {\n  p '{name}'\n}`, { items: [{}], dflt: async () => 'late' });
    expect(await out).toBe('<p>late</p>\n');
  });

  it('is async when a default of a then pattern awaits', async () => {
    const out = run(`await p {\n} then { name = await dflt() } {\n  p '{name}'\n}`, { p: Promise.resolve({}), dflt: async () => 'late' });
    expect(await out).toBe('<p>late</p>\n');
  });

  it('is async when the default of a prop awaits', async () => {
    const out = run(`@props x = await load()\np '{x}'`, { load: async () => 'late' });
    expect(await out).toBe('<p>late</p>\n');
  });

});

describe('a quoted single expression in a directive keeps its value', () => {
  it('drops class:on="{flag}" when the flag is false', () => {
    expect(run(`p class:on="{flag}" 'hi'`, { flag: false })).toBe('<p>hi</p>\n');
    expect(run(`p class:on="{flag}" 'hi'`, { flag: true })).toBe('<p class="on">hi</p>\n');
    expect(run(`p.a class:on="{flag}" {...rest} 'hi'`, { flag: false, rest: {} })).toBe('<p class="a">hi</p>\n');
  });

  it('drops style:color="{c}" when the value is false, and keeps it when it is a string', () => {
    expect(run(`p style:color="{c}" 'hi'`, { c: false })).toBe('<p>hi</p>\n');
    expect(run(`p style:color="{c}" 'hi'`, { c: 'red' })).toBe('<p style="color: red">hi</p>\n');
  });

  it('still joins text and expressions in a quoted value', () => {
    expect(run(`p class:on="{a}{b}" 'hi'`, { a: 'x', b: '' })).toBe('<p class="on">hi</p>\n');
    expect(run(`p style:width="{n}px" 'hi'`, { n: 3 })).toBe('<p style="width: 3px">hi</p>\n');
  });
});

describe('component children', () => {
  const Card = `section {\n  @render children()\n}`;

  it('prints the children of a component on one line when they mix text with elements, as an element does', () => {
    expect(run(`Card { 'Hello ' strong 'world' '!' }`, {}, { Card })).toBe('<section>\n  Hello <strong>world</strong>!\n</section>\n');
    expect(run(`section { 'Hello ' strong 'world' '!' }`)).toBe('<section>Hello <strong>world</strong>!</section>\n');
  });

  it('prints the children of a component inside an if as the if does', () => {
    expect(run(`Card {\n  if ok { 'a ' b 'c' }\n}`, { ok: true }, { Card })).toBe('<section>\n  a <b>c</b>\n</section>\n');
  });

  it('keeps one element per line when the children are only elements', () => {
    expect(run(`Card {\n  p 'a'\n  p 'b'\n}`, {}, { Card })).toBe('<section>\n  <p>a</p>\n  <p>b</p>\n</section>\n');
  });
});

describe('a bare class on a component', () => {
  it('reaches the component as true, as any bare attribute does', () => {
    const Show = `@props class: c\np '{c}'`;
    expect(run(`Show class`, {}, { Show })).toBe('<p>true</p>\n');
    expect(run(`Show class=""`, {}, { Show })).toBe('<p></p>\n');
    expect(run(`Show`, {}, { Show })).toBe('<p></p>\n');
    expect(run(`Show disabled`, {}, { Show: `@props disabled\np '{disabled}'` })).toBe('<p>true</p>\n');
  });

  it('keeps the other classes when it is next to them', () => {
    expect(run(`Show.a class`, {}, { Show: `@props class: c\np '{c}'` })).toBe('<p>a</p>\n');
  });
});

describe('@const with a rune in a preview', () => {
  it('reads $derived and $state as the value they are given', () => {
    const page = `@const a = $derived(n * 2)\n@const b = $derived.by(() => n + 1)\n@const c = $state(5)\np '{a} {b} {c}'`;
    expect(run(page, { n: 2 }, {}, { preview: true })).toBe('<p>4 3 5</p>\n');
  });

  it('is still an error when it is not a preview', () => {
    expect(() => run(`@const a = $derived(1)\np '{a}'`)).toThrow("'$derived' in '@const' is not supported by the 'html' target");
  });
});

describe('where the errors of a rendering are', () => {
  const file = (source: string, data: Record<string, unknown> = {}, components: Record<string, string> = {}) =>
    compileHtmlFunction(source, { filename: 'views/page.braceml', resolveComponent: (name) => (components[name] ? { source: components[name] } : null) })(data);

  it('names the line of a component that is not defined', () => {
    expect(() => file(`p 'a'\n  Card`)).toThrow("Component 'Card' is not defined. Pass it in the data. (views/page.braceml:2:3)");
  });

  it('names the line of a component that returned a promise', () => {
    expect(() => file(`p 'a'\nAsync`, { Async: async () => 'x' })).toThrow("'Async' returned a promise. Use await in this template, or call it from an async one. (views/page.braceml:2:1)");
  });

  it('names the line of a snippet that returned a promise', () => {
    expect(() => file(`p 'a'\n@render row()`, { row: async () => 'x' })).toThrow("'row()' returned a promise. Use await in this template, or call it from an async one. (views/page.braceml:2:1)");
  });

  it('names the line of a dynamic void element with children', () => {
    expect(() => file(`p 'a'\nsvelte:element this={t} { 'x' }`, { t: 'br' })).toThrow('<br> is a void element and cannot have children (views/page.braceml:2:1)');
  });
});

describe('a hyphen in the name of a component', () => {
  // R2 did not reproduce this, but `My--Card` was a SyntaxError of `new Function` and `My-Card` was `My - Card`
  it('is an error at the element, not broken JavaScript or a subtraction', () => {
    for (const name of ['My-Card', 'My--Card']) {
      const call = () => compileHtmlFunction(`p 'a'\n${name} title="x"`, { filename: 'views/page.braceml' });
      expect(call).toThrow(BraceMLError);
      expect(call).toThrow(`'${name}' is not a component name`);
      expect(call).toThrow('views/page.braceml:2:1');
    }
  });

  it('is fine in a component found by the resolver, which has its own file', () => {
    expect(run(`My-Card`, {}, { 'My-Card': `p 'ok'` })).toBe('<p>ok</p>\n');
  });

  it('is not an error for a member name, or in a preview, which draws a box', () => {
    expect(run(`Ui.Card`, { Ui: { Card: () => 'x' } })).toBe('x');
    expect(run(`My-Card`, {}, {}, { preview: true })).toContain('My-Card');
  });
});

describe('not reproduced', () => {

  it('svelte:element this={t} with pre prints no whitespace inside', () => {
    expect(run(`svelte:element this={t} {\n  'a'\n  b 'c'\n}`, { t: 'pre' })).toBe('<pre>a<b>c</b></pre>\n');
    expect(run(`svelte:element this={t} { 'x' }`, { t: 'textarea' })).toBe('<textarea>x</textarea>\n');
  });
});

describe('createRenderer.render', () => {
  const root = mkdtempSync(join(tmpdir(), 'braceml-audit-'));
  afterAll(() => rmSync(root, { recursive: true, force: true, maxRetries: 3, retryDelay: 100 }));
  const put = (rel: string, text: string) => {
    mkdirSync(dirname(join(root, rel)), { recursive: true });
    writeFileSync(join(root, rel), text);
  };
  put('views/home.braceml', `p 'home'`);
  put('views/blog.braceml/x', '');

  it('says a name is not a view when it is empty or a directory, not EISDIR', async () => {
    const { render } = createRenderer({ views: join(root, 'views') });
    for (const name of ['', '.', 'blog.braceml']) {
      const err = await render(name).then(() => null, (e: Error) => e);
      expect(err, name).toBeInstanceOf(Error);
      expect(String(err), name).not.toMatch(/EISDIR|EACCES|EPERM/);
      expect(String(err), name).toMatch(/View not found/);
    }
  });
});

describe('the Express engine', () => {
  const root = mkdtempSync(join(tmpdir(), 'braceml-express-'));
  afterAll(() => rmSync(root, { recursive: true, force: true, maxRetries: 3, retryDelay: 100 }));
  const put = (rel: string, text: string) => {
    mkdirSync(dirname(join(root, rel)), { recursive: true });
    writeFileSync(join(root, rel), text);
  };
  put('views/Layout.braceml', `main { @render children() }`);
  put('views/..sub/page.braceml', `Layout { p 'in a folder that starts with dots' }`);
  put('views/sub/page.braceml', `Layout { p 'plain' }`);
  put('elsewhere/page.braceml', `p 'outside'`);

  const render = (file: string) =>
    new Promise<string>((resolve, reject) =>
      braceml().call({ root: join(root, 'views'), path: file }, file, {}, (err, html) => (err ? reject(err) : resolve(html!))),
    );

  it('finds the components of the views directory for a view in a folder whose name starts with two dots', async () => {
    expect(await render(join(root, 'views', 'sub', 'page.braceml'))).toBe('<main>\n  <p>plain</p>\n</main>\n');
    expect(await render(join(root, 'views', '..sub', 'page.braceml'))).toBe('<main>\n  <p>in a folder that starts with dots</p>\n</main>\n');
  });

  it('gives the renderer of a view in such a folder the views directory as its root, as for any other view', async () => {
    const roots = (file: string) => {
      created.length = 0;
      return render(file).then(() => [...created]);
    };
    expect(await roots(join(root, 'views', 'sub', 'page.braceml'))).toEqual([join(root, 'views')]);
    expect(await roots(join(root, 'views', '..sub', 'page.braceml'))).toEqual([join(root, 'views')]);
  });

  it('still takes a view outside the views directory for its own root', async () => {
    expect(await render(join(root, 'elsewhere', 'page.braceml'))).toBe('<p>outside</p>\n');
  });
});

/**
 * Views compiled with `compileHtmlCheck` and checked with the repo's tsc, as `braceml check` does in a server project;
 * a diagnostic is returned at its place in the .braceml file: `views/Card.braceml:3:7 TS2551 message`.
 */
function typeCheck(files: Record<string, string>, dir: string, root = dir): string[] {
  const maps = new Map<string, { source: string; segments: Segment[][] }>();
  const write = (rel: string, text: string) => {
    mkdirSync(dirname(join(dir, rel)), { recursive: true });
    writeFileSync(join(dir, rel), text);
  };
  const resolveComponent = (name: string) => {
    const text = files[`views/${name}.braceml`];
    return text === undefined ? null : { source: text, filename: join(root, 'views', `${name}.braceml`) };
  };
  for (const [rel, text] of Object.entries(files)) {
    if (!rel.endsWith('.braceml')) write(rel, text);
    else {
      const { code, segments } = compileHtmlCheck(text, { filename: join(root, rel), resolveComponent });
      maps.set(rel + '.ts', { source: text, segments });
      write(rel + '.ts', code);
    }
  }
  write('tsconfig.json', JSON.stringify({
    compilerOptions: { strict: true, target: 'es2022', module: 'esnext', moduleResolution: 'bundler', noEmit: true, skipLibCheck: true, noImplicitAny: false, noUnusedLocals: false },
    include: ['**/*.ts'],
  }));
  let output = '';
  try {
    execFileSync(process.execPath, [join(__dirname, '..', 'node_modules', 'typescript', 'bin', 'tsc'), '-p', dir, '--pretty', 'false'], { encoding: 'utf8' });
  } catch (err) {
    if (!(err as { stdout?: string }).stdout) throw err;
    output = (err as { stdout: string }).stdout;
  }
  if (/^error TS/m.test(output)) throw new Error(output);
  const found: string[] = [];
  for (const line of output.split(/\r?\n/)) {
    const d = /^(.+?)\((\d+),(\d+)\): error (TS\d+): (.*)$/.exec(line);
    if (!d) {
      if (/^\s/.test(line) && found.length) found[found.length - 1] += ` ${line.trim()}`;
      continue;
    }
    const rel = relative(dir, d[1]).replace(/\\/g, '/');
    const map = maps.get(rel);
    const offset = map ? originalOffset(map.segments, Number(d[2]) - 1, Number(d[3]) - 1) : null;
    const at = map && offset !== null ? positionAt(map.source, offset) : { line: Number(d[2]), column: Number(d[3]) };
    found.push(`${rel.replace(/\.ts$/, '')}:${at.line}:${at.column} ${d[4]} ${d[5]}`);
  }
  return found;
}

describe('compileHtmlCheck', () => {
  const dir = mkdtempSync(join(tmpdir(), 'braceml-audit-check-'));
  afterAll(() => rmSync(dir, { recursive: true, force: true, maxRetries: 3, retryDelay: 100 }));

  const restSource = `@props count as number, ...rest as Record<string, string>\narticle {...rest} {\n  p '{count + 1}'\n  @render children()\n}\n`;
  const restCaller = `div {\n  Rest count={3} data-x='y'\n  Rest count={3} { p 'child' }\n  Rest count='no'\n}\n`;
  const finite = `@props id as number, ...rest as { href: string; title?: string }\na {...rest} 'x'\n`;
  const finiteCaller = `div {\n  Finite id={1} href='/a'\n  Finite id={1} href='/a' title='t'\n  Finite id={1} href={7}\n}\n`;
  const awaited = `@props load as () => Promise<{ name: string }>\nawait load() {\n  p '...'\n} then v {\n  p '{v.nme}'\n} catch e {\n  p '{e.message}'\n}\n`;
  const twice = `@props a as { x: number }, n as number = a.y\np '{n}'\n`;
  const aliasName = `@props Item as Item\np 'x'\n`;
  const keyed = `@props items as { id: number }[]\neach items as item (item.idd) {\n  p '{item.id}'\n}\n`;
  const files = {
    'views/Rest.braceml': restSource,
    'views/restcaller.braceml': restCaller,
    'views/Finite.braceml': finite,
    'views/finitecaller.braceml': finiteCaller,
    'views/awaited.braceml': awaited,
    'views/twice.braceml': twice,
    'views/alias.braceml': aliasName,
    'views/keyed.braceml': keyed,
  };
  let found: string[] = [];
  beforeAll(() => {
    found = typeCheck(files, dir);
  }, 60_000);
  const at = (source: string, text: string, plus = 0) => {
    const { line, column } = positionAt(source, source.indexOf(text) + plus);
    return `${line}:${column}`;
  };
  const of = (view: string) => found.filter((line) => line.startsWith(`views/${view}.braceml:`));

  it('types the declared props and children of a view whose ...rest has a type', () => {
    expect(of('Rest')).toEqual([]);
    expect(of('restcaller')).toEqual([expect.stringContaining(`views/restcaller.braceml:${at(restCaller, "count='no'")} TS2322`)]);
  });

  it('keeps the type of ...rest for the attributes it names', () => {
    expect(of('finitecaller')).toEqual([expect.stringContaining(`views/finitecaller.braceml:${at(finiteCaller, 'href={7}')} TS2322`)]);
  });

  it('keeps the type of an awaited value, and of the error of a catch as any', () => {
    expect(of('awaited')).toEqual([expect.stringMatching(new RegExp(`^views/awaited\\.braceml:${at(awaited, 'v.nme', 2)} TS2551 .*Did you mean 'name'`))]);
  });

  it('reports a mistake in the default of a typed prop once', () => {
    expect(of('twice')).toEqual([expect.stringMatching(new RegExp(`^views/twice\\.braceml:${at(twice, 'a.y', 2)} TS2339 `))]);
  });

  it('reports a type that is named like its prop at the type', () => {
    expect(of('alias')).toEqual([expect.stringMatching(new RegExp(`^views/alias\\.braceml:${at(aliasName, 'Item', 'Item as '.length)} TS2304 `))]);
  });

  it('checks the key of an each block', () => {
    expect(of('keyed')).toEqual([expect.stringMatching(new RegExp(`^views/keyed\\.braceml:${at(keyed, 'item.idd', 5)} TS2339 `))]);
  });

  it('imports a view by a path that does not depend on the case of a drive letter', () => {
    const resolveComponent = () => ({ source: 'p', filename: 'd:\\work\\views\\Card.braceml' });
    const { code } = compileHtmlCheck('Card\n', { filename: 'D:\\work\\views\\home.braceml', resolveComponent });
    expect(code).toContain('from "./Card.braceml.js"');
  });

  it('imports a view by its absolute path when the filename of the view is relative', () => {
    const resolveComponent = () => ({ source: 'p', filename: '/work/views/Card.braceml' });
    const { code } = compileHtmlCheck('Card\n', { filename: 'home.braceml', resolveComponent });
    expect(code).toContain('from "/work/views/Card.braceml.js"');
  });
});

describe('each key and strict names', () => {
  it('syntax-checks the key of an each block', () => {
    const source = `each items as item (item.id +) {\n  p '{item.id}'\n}`;
    expect(() => run(source)).toThrow(BraceMLError);
    expect(() => run(source)).toThrow(/Invalid JavaScript/);
  });

  it('reads a name of a key from the data', () => {
    expect(run(`each items as item (item[idKey]) {\n  p '{item.id}'\n}`, { items: [{ id: 1 }], idKey: 'id' })).toBe('<p>1</p>\n');
  });
});
