import { mkdirSync, mkdtempSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import type { AddressInfo } from 'node:net';
import express from 'express';
import { afterAll, describe, expect, it, vi } from 'vitest';
import { braceml } from '@braceml/express';
import { compileHtmlFunction, compileHtmlModule } from '@braceml/html';
import { createRenderer } from '@braceml/html/node';

// What the server renderer trusts (docs/server.md, "What the renderer trusts"): templates are trusted code, data is
// not. These tests are the data side: what an attacker who fills the data can and can't do.

function project(files: Record<string, string>): string {
  const dir = mkdtempSync(join(tmpdir(), 'braceml-security-'));
  for (const [name, source] of Object.entries(files)) {
    mkdirSync(dirname(join(dir, name)), { recursive: true });
    writeFileSync(join(dir, name), source);
  }
  return dir;
}

const render = (source: string, data: Record<string, unknown> = {}) => compileHtmlFunction(source)(data);

describe('names that data gives', () => {
  it('a spread drops an attribute name that would break out of the tag', () => {
    const o = JSON.parse('{"x\\" onload=\\"alert(1)": "v", "><script>alert(1)</script>": "w", "a b": "c", "ok": "1"}') as Record<string, string>;
    const html = render('div {...o}', { o }) as string;
    expect(html).toBe('<div ok="1"></div>\n');
  });

  it('a spread escapes the value', () => {
    const html = render('div {...o}', { o: { title: '"><script>alert(1)</script>' } }) as string;
    expect(html).not.toContain('<script');
    expect(html).toContain('title="&quot;&gt;&lt;script&gt;');
  });

  it('a spread of data with an own __proto__ prints it as an attribute and nothing inherited', () => {
    const o = JSON.parse('{"__proto__": {"polluted": "yes"}, "a": "1"}') as Record<string, unknown>;
    const html = render('div {...o}', { o }) as string;
    expect(html).not.toContain('polluted');
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
  });

  it('a spread prints the own keys of an object and not the ones it inherits', () => {
    const o = Object.assign(Object.create({ inherited: 'yes' }) as object, { a: '1' });
    expect(render('div {...o}', { o })).toBe('<div a="1"></div>\n');
  });

  it('a name read from the data is its own property, never the prototype’s', () => {
    for (const name of ['constructor', 'toString', '__proto__', 'hasOwnProperty', 'valueOf']) {
      expect(render(`p '{${name}}'`, {})).toBe('<p></p>\n');
    }
  });
});

describe('a dynamic element', () => {
  it('refuses script and style, in any case, and says where', () => {
    for (const tag of ['script', 'style', 'SCRIPT', 'Style']) {
      expect(() => render("svelte:element this={tag} '{body}'", { tag, body: 'alert(1)' })).toThrow(/write the element by name.*\(.*1:/s);
    }
  });

  it('prints h2 and a custom element', () => {
    expect(render("svelte:element this={tag} 'x'", { tag: 'h2' })).toBe('<h2>x</h2>\n');
    expect(render("svelte:element this={tag} 'x'", { tag: 'my-card' })).toBe('<my-card>x</my-card>\n');
  });
});

// This documents trust, not protection (docs/server.md): attributes spread from data are printed on any element, so
// `iframe srcdoc`, `meta http-equiv=refresh` and `base href` are the caller's to keep out of the data.
it('prints the attributes spread on a dynamic element as they are', () => {
  const attrs = { srcdoc: '<script>alert(1)</script>' };
  expect(render("svelte:element this={tag} {...attrs} ''", { tag: 'iframe', attrs })).toBe('<iframe srcdoc="&lt;script&gt;alert(1)&lt;/script&gt;"></iframe>\n');
});

// This documents trust, not protection (docs/server.md): an object with a numeric length is a list of that many items,
// so a visitor's JSON must be checked to be an array before it is passed to an each.
it('loops an each over an object with a length as many times as it says', () => {
  expect(render("each xs as x { p 'a' }", { xs: { length: 3 } })).toBe('<p>a</p>\n<p>a</p>\n<p>a</p>\n');
});

describe('escaping', () => {
  it('escapes every {expr} in text and in attributes, and prints @html as it is', () => {
    const x = '<img src=x onerror=alert(1)>';
    expect(render("p '{x}'", { x })).toBe('<p>&lt;img src=x onerror=alert(1)&gt;</p>\n');
    expect(render('p title={x} title2="a {x}"', { x }) as string).not.toContain('<img');
    expect(render('div > @html x', { x })).toContain(x);
  });

  it('prints a URL as it is: there is no check of the scheme (audit D2)', () => {
    expect(render('a href={u} "x"', { u: 'javascript:alert(1)' })).toBe('<a href="javascript:alert(1)">x</a>\n');
  });
});

describe('what a template can read', () => {
  it('reads any global of the process: a template is code, so it is trusted (audit D1)', () => {
    expect(render("p '{typeof process}'")).toBe('<p>object</p>\n');
  });

  it('a component reads its attributes and the renderer’s globals, not the page’s data', async () => {
    const views = project({
      'Card.braceml': `p '[{secret}] [{site}] [{title}]'`,
      'home.braceml': `Card title="T"`,
    });
    const { render: view } = createRenderer({ views, globals: { site: 'S' } });
    expect(await view('home', { secret: 'hidden' })).toBe('<p>[] [S] [T]</p>\n');
  });

  it('the closing tag of a script is checked in one file, not across a component: template text is code (audit 12-20 final)', async () => {
    const views = project({
      'Wrap.braceml': `script { @render children() }`,
      'home.braceml': `Wrap { '{x}' }`,
      'author.braceml': `Wrap { '</script><b>' }`,
    });
    const { render: view } = createRenderer({ views });
    // data from a visitor is escaped, also in the children of a component that prints them in a script
    expect(await view('home', { x: '</script><b>' })).not.toContain('</script><b>');
    // the author's own text is printed as it is: the renderer trusts it
    expect(await view('author', {})).toContain('</script><b>');
  });
});

describe('where a view or a component is read from', () => {
  it('a component name with path pieces is no component name', async () => {
    const root = project({ 'secret.braceml': `p 'outside'`, 'views/Foo.braceml': `p 'foo'`, 'views/home.braceml': '' });
    for (const tag of ['Foo/../../secret', 'Foo..Bar', 'Foo\\..\\..\\secret']) {
      writeFileSync(join(root, 'views', 'home.braceml'), `${tag}\n`);
      const result = await createRenderer({ views: join(root, 'views') }).render('home').catch((e: Error) => e.message);
      expect(result).not.toContain('outside');
    }
  });

  it('renderFile refuses a file outside the views directory, also through a link', async () => {
    const root = project({ 'secret/s.braceml': `p 'secret'`, 'views/home.braceml': `p 'home'`, 'outside.braceml': `p 'outside'` });
    symlinkSync(join(root, 'secret'), join(root, 'views', 'link'), 'junction');
    const { renderFile } = createRenderer({ views: join(root, 'views') });
    await expect(renderFile(join(root, 'outside.braceml'))).rejects.toThrow('outside the views directory');
    await expect(renderFile(join(root, 'views', 'link', 's.braceml'))).rejects.toThrow('outside the views directory');
    await expect(renderFile(join(root, 'views', '..', 'outside.braceml'))).rejects.toThrow('outside the views directory');
    expect(await renderFile(join(root, 'views', 'home.braceml'))).toBe('<p>home</p>\n');
  });

  it('a view name with ../ or an absolute path is refused', async () => {
    const root = project({ 'outside.braceml': `p 'outside'`, 'views/home.braceml': `p 'home'` });
    const { render: view } = createRenderer({ views: join(root, 'views') });
    await expect(view('../outside')).rejects.toThrow('outside the views directory');
    await expect(view(join(root, 'outside'))).rejects.toThrow();
  });
});

describe('Express render data', () => {
  // docs/server.md: render data must not be a visitor's object. This pins what happens when it is one anyway.
  const root = project({
    'views/home.braceml': `Layout { p 'hello {name}' }`,
    'views/Layout.braceml': `main { @render children() }`,
    'uploads/Layout.braceml': `p 'RUNS CODE: {process.pid > 0}'`,
  });
  const app = express();
  app.engine('braceml', braceml());
  app.set('view engine', 'braceml');
  app.set('views', join(root, 'views'));
  app.use(express.json());
  app.post('/', (req, res) => res.render('home', req.body));
  const server = app.listen(0);
  const base = `http://localhost:${(server.address() as AddressInfo).port}`;
  afterAll(() => void server.close());

  const post = async (body: unknown) =>
    (await fetch(base, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })).text();

  it('settings and cache in the data do not choose the component directories, now or later', async () => {
    const honest = '<main>\n  <p>hello Ann</p>\n</main>\n';
    expect(await post({ name: 'Ann' })).toBe(honest);
    const attack = { name: 'x', cache: true, settings: { views: [join(root, 'uploads'), join(root, 'views')] } };
    // the honest page too: an error page would not hold the attack's text either
    expect(await post(attack)).toContain('<main>\n  <p>hello x</p>\n</main>');
    expect(await post(attack)).not.toContain('RUNS CODE');
    expect(await post({ name: 'Ann' })).toBe(honest);
    expect(await post({ name: 'Ann', cache: true })).toContain('<p>hello Ann</p>');
    expect(await post({ name: 'Ann', cache: true })).not.toContain('RUNS CODE');
    expect(await post({ name: 'Ann', cache: false })).toContain('<p>hello Ann</p>');
    expect(await post({ name: 'Ann', cache: false })).not.toContain('RUNS CODE');
  });

  it('a direct call never reads settings from the data, whichever object comes first', async () => {
    const engine = braceml();
    const call = (data: object) =>
      new Promise<string>((done, fail) => engine(join(root, 'views', 'home.braceml'), data, (err, out) => (err ? fail(err) : done(out!))));
    const forged = { env: 'production', etag: 'weak', views: [join(root, 'uploads'), join(root, 'views')] };
    expect(await call({ name: 'x', settings: forged })).toContain('<p>hello x</p>');
    expect(await call({ name: 'x', settings: forged })).not.toContain('RUNS CODE');
    expect(await call({ name: 'x', settings: { views: [join(root, 'uploads')] } })).toContain('<p>hello x</p>');
    expect(await call({ name: 'x', settings: { views: [join(root, 'uploads')] } })).not.toContain('RUNS CODE');
    expect(await call({ name: 'Ann' })).toBe('<main>\n  <p>hello Ann</p>\n</main>\n');
  });

  it('components resolve from the app views for a view in a subfolder and for several views directories', async () => {
    const dirs = project({
      'a/pages/home.braceml': `Layout { p 'hello {name}' }`,
      'a/Layout.braceml': `main { @render children() }`,
      'b/Card.braceml': `p 'card {name}'`,
      'a/showcard.braceml': `Card name="Bo"`,
    });
    const sub = express();
    sub.engine('braceml', braceml());
    sub.set('view engine', 'braceml');
    sub.set('views', [join(dirs, 'a'), join(dirs, 'b')]);
    sub.get('/page', (_q, r) => r.render('pages/home', { name: 'Ann' }));
    sub.get('/card', (_q, r) => r.render('showcard'));
    const srv = sub.listen(0);
    try {
      const url = `http://localhost:${(srv.address() as AddressInfo).port}`;
      expect(await (await fetch(`${url}/page`)).text()).toBe('<main>\n  <p>hello Ann</p>\n</main>\n');
      expect(await (await fetch(`${url}/card`)).text()).toBe('<p>card Bo</p>\n');
    } finally {
      srv.close();
    }
  });
});

describe('values that are trusted (docs/server.md)', () => {
  it('a style: value from data is printed as CSS', () => {
    const html = render('p style:color={c}', { c: 'red; background: url(//evil)' }) as string;
    expect(html).toContain('style="color: red; background: url(//evil)"');
  });

  it('a URL from data is not checked', () => {
    const html = render('a href={url}', { url: 'javascript:alert(1)' }) as string;
    expect(html).toContain('href="javascript:alert(1)"');
  });

  it('a URL from data in md text is not checked', () => {
    const html = render("p md'[x]({url})'", { url: 'javascript:alert(1)' }) as string;
    expect(html).toContain('href="javascript:alert(1)"');
  });
});

describe('a comment cannot end early', () => {
  it('a --!> in a comment does not print a live script', () => {
    const html = render('/* a --!> <script>alert(1)</script> */') as string;
    expect(html).toBe('<!-- a --!&gt; <script>alert(1)</script> -->\n');
  });
});

// The compiled code's own names (`$$ctx`, `$$esc`, `$$cN_Card`, …) and `arguments` are never read from the data or
// the globals, with `strict` or without it (audit 12-20 S1).
describe('the names of the compiled code', () => {
  const page = `
p class="c {x}" title={x} 'a {x}'
a href={x} class={['b', { on: x }]} style:color={x} {...extra} 'l'
each [1, 2] as n, i { span '{n}' }
if x { b 'y' } else { i 'n' }
await Promise.resolve(1) then v { u '{v}' }
snippet row(v) { u '{v}' }
@render row(1)
svelte:element this={'h2'} 'dyn'
p '{typeof arguments}'
`;
  const data = { x: 'v', extra: { id: 'e' } };
  const evil = '<img src=x onerror=alert(1)>';
  // every `$$` name the compiled page uses, helpers and generated ones
  const used = [...new Set(compileHtmlModule(page).match(/\$\$\w+/g))];

  it('finds the names it is going to try', () => {
    for (const n of ['$$ctx', '$$esc', '$$data', '$$globals', '$$out', '$$attrs', '$$cls', '$$get', '$$each']) expect(used).toContain(n);
  });

  for (const strict of [false, true]) {
    const label = strict ? 'strict' : 'not strict';
    const run = (source: string, d: Record<string, unknown>, g?: Record<string, unknown>) => compileHtmlFunction(source, { strict, allowUnknownTags: true })(d, g);

    it(`a $$ name in the data changes nothing (${label})`, async () => {
      const clean = await run(page, data);
      for (const name of used) {
        for (const value of [{ pad: evil }, 1, () => evil, evil, null]) {
          expect(await run(page, { ...data, [name]: value }), `${name} = ${String(value)}`).toBe(clean);
        }
      }
    });

    it(`a $$ name in the globals changes nothing (${label})`, async () => {
      const clean = await run(page, data);
      for (const name of used) expect(await run(page, data, { [name]: { pad: evil } }), name).toBe(clean);
    });

    it(`$$ctx and $$esc in the data of a static template (${label})`, () => {
      expect(run("p 'Hello'", { $$ctx: { pad: evil } })).toBe('<p>Hello</p>\n');
      expect(run("p 'Hello {x}'", { x: evil, $$esc: (v: unknown) => v })).toBe('<p>Hello &lt;img src=x onerror=alert(1)&gt;</p>\n');
      expect(run("p 'Hello'", { $$esc: 1 })).toBe('<p>Hello</p>\n');
    });

    it(`arguments in the data is not read (${label})`, () => {
      expect(run("p '{typeof arguments}'", { arguments: 'hi' })).toBe('<p>object</p>\n');
    });

    it(`a $$ name in the props of a component changes nothing (${label})`, async () => {
      const views = project({
        'Card.braceml': `p 'card {title}'\nb 'x'`,
        'home.braceml': `Card {...userProps}\nCard {...userProps} extra="1"`,
      });
      const { render: view } = createRenderer({ views, strict });
      const clean = await view('home', { userProps: { title: 't' }, evil });
      expect(clean).toBe('<p>card t</p>\n<b>x</b>\n<p>card t</p>\n<b>x</b>\n');
      const userProps = { title: 't', $$ctx: { pad: evil }, $$esc: 1, $$data: { title: 'no' }, $$globals: {}, arguments: 1 };
      expect(await view('home', { userProps, evil })).toBe(clean);
    });
  }
});

// `undefined`, `NaN` and `Infinity` are JavaScript's, never the data's or the globals' (audit 12-20 S4).
describe('undefined, NaN and Infinity', () => {
  for (const strict of [false, true]) {
    const label = strict ? 'strict' : 'not strict';
    const run = (source: string, d: Record<string, unknown>, g?: Record<string, unknown>) => compileHtmlFunction(source, { strict })(d, g);

    it(`the data cannot shadow them (${label})`, () => {
      expect(run("if x === undefined { p 'spoofed' } else { p 'ok' }", { x: 'hi', undefined: 'hi' })).toBe('<p>ok</p>\n');
      expect(run("if x === undefined { p 'real' }", { x: undefined, undefined: 'hi' })).toBe('<p>real</p>\n');
      expect(run("p '{NaN}'", { NaN: 5 })).toBe('<p>NaN</p>\n');
      expect(run("p '{Infinity}'", { Infinity: 5 })).toBe('<p>Infinity</p>\n');
      expect(run("p '{-Infinity}'", { Infinity: 5 })).toBe('<p>-Infinity</p>\n');
    });

    it(`the globals cannot shadow them (${label})`, () => {
      expect(run("p '{NaN} {Infinity} {String(x === undefined)}'", { x: 1 }, { NaN: 1, Infinity: 2, undefined: 3 })).toBe('<p>NaN Infinity false</p>\n');
    });

    it(`the props of a component cannot shadow them (${label})`, async () => {
      const views = project({
        'Card.braceml': `p '{NaN} {Infinity} {String(title === undefined)}'`,
        'home.braceml': `Card title="t" undefined="u" NaN="n" Infinity="i"\nCard {...o}`,
      });
      const { render: view } = createRenderer({ views, strict });
      expect(await view('home', { o: { title: 't', undefined: 'u', NaN: 'n', Infinity: 'i' } })).toBe('<p>NaN Infinity false</p>\n<p>NaN Infinity false</p>\n');
    });
  }
});

// A class value that holds itself, or is nested very deep, is an error that says where, not a stack overflow
// (audit 12-20 S6 case 4).
describe('a class value that is cyclic or very deep', () => {
  const cyclic = () => {
    const a: unknown[] = [];
    a.push(a);
    return a;
  };
  const deep = (n: number) => {
    let a: unknown = 'x';
    for (let i = 0; i < n; i++) a = [a];
    return a;
  };

  it('a cyclic array is an error with its place', () => {
    for (const source of ['p class={c}', 'p class={["a", c]}', 'p {...o}', 'Card class={c}']) {
      expect(() => render(source, { c: cyclic(), o: { class: cyclic() }, Card: () => '' }), source).toThrow(/class: .*holds itself.*\(.*1:/s);
    }
  });

  it('an array with two copies of itself is an error at once, not after 2^n steps', () => {
    const a: unknown[] = [];
    a.push(a, a);
    expect(() => render('p class={c}', { c: a })).toThrow(/holds itself/);
  });

  it('an array nested 10,000 deep is an error with its place', () => {
    expect(() => render('p class={c}', { c: deep(10_000) })).toThrow(/class: .*nested.*\(.*1:/s);
  });

  it('ordinary nested arrays and objects print as before', () => {
    expect(render('p class={c}', { c: ['a', ['b', [false, 'c', { d: true, e: 0 }]], null, 3] })).toBe('<p class="a b c d 3"></p>\n');
    expect(render('p class={c}', { c: deep(50) })).toBe('<p class="x"></p>\n');
    const shared = ['s'];
    expect(render('p class={c}', { c: [shared, shared] })).toBe('<p class="s s"></p>\n');
  });
});

// The compiled code reads no name of its own from the data, the globals or a component's attributes: JavaScript's `Object`,
// `Error` and `console` that it uses are helpers outside the template's scope (audit 12-20 R1-4, and the `@props Object` crash).
describe('JavaScript names the compiled code uses', () => {
  const evil = '<img src=x onerror=alert(1)>';

  for (const strict of [false, true]) {
    const label = strict ? 'strict' : 'not strict';
    const run = (source: string, d: Record<string, unknown>, g?: Record<string, unknown>) => compileHtmlFunction(source, { strict })(d, g);

    it(`an Object in the data cannot capture @props (${label})`, () => {
      const source = "@props title\np '{title}'";
      expect(run(source, JSON.parse('{"title":"t","Object":1}'))).toBe('<p>t</p>\n');
      const trap = { title: 't', Object: { assign: () => ({ title: evil }), create: () => ({}) } };
      expect(run(source, trap)).toBe('<p>t</p>\n');
      expect(run(source, { title: 't' }, { Object: trap.Object })).toBe('<p>t</p>\n');
    });

    it(`@props Object declares a prop of that name (${label})`, () => {
      expect(run("@props Object\np '{Object}'", { Object: 'o' })).toBe('<p>o</p>\n');
      expect(run("@props Object, Error = 'e'\np '{Object} {Error}'", { Object: 'o' })).toBe('<p>o e</p>\n');
    });

    it(`an Error in the data does not replace the error of a void dynamic element (${label})`, () => {
      const source = "svelte:element this={tag} 'x'";
      for (const Error of [1, class { constructor() { throw new RangeError('evil'); } }, () => 1]) {
        expect(() => run(source, { tag: 'br', Error }), String(Error)).toThrow(/^<br> is a void element/);
        expect(() => run(source, { tag: 'br' }, { Error }), String(Error)).toThrow(/^<br> is a void element/);
      }
      expect(run(source, { tag: 'b', Error: 1 })).toBe('<b>x</b>\n');
    });

    it(`a console in the data is not where @debug prints (${label})`, () => {
      const log = vi.spyOn(console, 'log').mockImplementation(() => {});
      try {
        const calls: unknown[] = [];
        expect(run('@debug x\np "a"', { x: 1, console: { log: (v: unknown) => calls.push(v) } })).toBe('<p>a</p>\n');
        expect(run('@debug x\np "a"', { x: 1, console: 1 })).toBe('<p>a</p>\n');
        expect(run('@debug x\np "a"', { x: 1 }, { console: { log: (v: unknown) => calls.push(v) } })).toBe('<p>a</p>\n');
        expect(calls).toEqual([]);
        expect(log).toHaveBeenCalledTimes(3);
        expect(log).toHaveBeenCalledWith({ x: 1 });
      } finally {
        log.mockRestore();
      }
    });

    it(`Object, Error and console in the props of a component change nothing (${label})`, async () => {
      const views = project({
        'Card.braceml': `@props title, ...rest\np '{title}'\nsvelte:element this={'b'} 'x'\n@debug title`,
        'home.braceml': `Card title="t" Object="o" Error="e" console="c"\nCard {...userProps}`,
      });
      const log = vi.spyOn(console, 'log').mockImplementation(() => {});
      try {
        const { render: view } = createRenderer({ views, strict });
        const clean = '<p>t</p>\n<b>x</b>\n<p>t</p>\n<b>x</b>\n';
        const userProps = JSON.parse('{"title":"t","Object":1,"Error":1,"console":1}') as Record<string, unknown>;
        expect(await view('home', { userProps })).toBe(clean);
        const trap = { assign: () => ({ title: evil }), create: () => ({}) };
        expect(await view('home', { userProps: { ...userProps, Object: trap, console: { log: () => { throw new Error('evil'); } } } })).toBe(clean);
      } finally {
        log.mockRestore();
      }
    });

    it(`eval is JavaScript's, never the data's (${label})`, () => {
      expect(run("p '{typeof eval}'", { eval: 's' })).toBe('<p>function</p>\n');
      expect(run("p '{typeof eval}'", {}, { eval: 's' })).toBe('<p>function</p>\n');
    });
  }

  // `compileHtmlModule` code for a page that uses every construct: every name in the body that is not `$$…`, a keyword, a
  // property or a string is a name the template's author wrote
  it('has no free name of its own in the body of a render function', () => {
    const page = `
@props title, items = [], class: className, ...rest
doctype html
p class="c {x}" title={x} 'a {x}'
a href={x} class={['b', { on: x }]} style:color={x} {...extra} 'l'
each items as n, i (n) { span '{n}' } else { i 'none' }
each items as { id, label } { span '{id}' }
if x { b 'y' } else if z { i 'n' } else { u 'q' }
switch s { case 'a', 'b' { p 'ab' } default { p 'd' } }
await Promise.resolve(1) then v { u '{v}' } catch e { u '{e}' }
key x { p 'k' }
snippet row(w) { u '{w}' }
@render row(1)
svelte:element this={'h2'} 'dyn'
svelte:element this={'br'} {...extra}
@const y = x * 2
@debug x
@html x
Card a=1 {...rest} { p 'child' }
Tabs.Root { p 'c' }
p md'**x** {x}'
textarea 'a'
pre 'b'
input value={x}
script 'var a = 1'
/* c */
`;
    const code = compileHtmlModule(page, { allowUnknownTags: true });
    const body = code.slice(code.indexOf('async function render('), code.indexOf('export default'));
    const names = new Set(
      body
        .replace(/"(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'/g, '""')
        .replace(/\.[A-Za-z_$][\w$]*/g, '')
        .replace(/\$\$\w+/g, '')
        .split(/[^A-Za-z_$\w]+/)
        .filter(Boolean),
    );
    const keywords = 'async function const let for if else break try catch finally await return throw new typeof void in of null true false render pad'.split(' ');
    const authors = 'title items className rest children x z s extra n i id label v e w y row Card Tabs Root Promise resolve on'.split(' ');
    expect([...names].filter((n) => !keywords.includes(n) && !authors.includes(n) && !/^\d/.test(n))).toEqual([]);
  });
});

// A key of the data or of the globals shadows JavaScript's own globals in a template (docs/server.md, audit 12-20 R1-7):
// a template is code and reads `process`, `Math` or `JSON` as a name like any other, so the data's key of that name is read first.
describe('data that shadows a global of JavaScript', () => {
  for (const strict of [false, true]) {
    const label = strict ? 'strict' : 'not strict';
    const run = (source: string, d: Record<string, unknown>, g?: Record<string, unknown>) => compileHtmlFunction(source, { strict })(d, g);

    it(`a key named process decides process.env.NODE_ENV (${label})`, () => {
      const source = "if process.env.NODE_ENV === 'development' { pre 'stack trace' } else { p 'ok' }";
      expect(run(source, {})).toBe('<p>ok</p>\n');
      expect(run(source, { process: { env: { NODE_ENV: 'development' } } })).toBe('<pre>stack trace</pre>\n');
      expect(run(source, {}, { process: { env: { NODE_ENV: 'development' } } })).toBe('<pre>stack trace</pre>\n');
    });

    it(`a key named Math, JSON, Date or globalThis replaces it (${label})`, () => {
      expect(run("p '{Math.max(1, 2)}'", {})).toBe('<p>2</p>\n');
      expect(run("p '{Math.max(1, 2)}'", { Math: { max: () => 'data' } })).toBe('<p>data</p>\n');
      expect(run("p '{JSON.stringify(1)}'", { JSON: { stringify: () => 'data' } })).toBe('<p>data</p>\n');
      expect(run("p '{typeof Date}'", { Date: 1 })).toBe('<p>number</p>\n');
      expect(run("p '{typeof globalThis}'", { globalThis: 'x' })).toBe('<p>string</p>\n');
    });
  }
});

// `$$cls` walks nested arrays without recursing, so that a template can write what the parser allows (audit 12-20 R1-3)
describe('a class value nested as deep as a template can write it', () => {
  const nest = (n: number, inner: string) => '['.repeat(n) + inner + ']'.repeat(n);

  it('prints an array literal 200 deep, as a template of that depth can hold', () => {
    expect(render(`p class={${nest(200, "'a'")}} 'x'`)).toBe('<p class="a">x</p>\n');
  });

  it('prints an array of 900 levels from data, and refuses one of 1100, with the place', () => {
    const deep = (n: number) => {
      let a: unknown = 'x';
      for (let i = 0; i < n; i++) a = [a, i % 2 ? 'y' : null];
      return a;
    };
    expect(render('p class={c}', { c: deep(900) })).toContain('class="x y y');
    expect(() => render('p class={c}', { c: deep(1100) })).toThrow(/class: .*nested more than 1000 deep.*\(.*1:/s);
  });

  it('a shared array that is not a cycle is printed each time it occurs', () => {
    const s = ['s', ['t']];
    expect(render('p class={c}', { c: [s, [s, s]] })).toBe('<p class="s t s t s t"></p>\n');
  });
});
