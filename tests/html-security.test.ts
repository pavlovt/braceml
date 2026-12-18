import { mkdirSync, mkdtempSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import type { AddressInfo } from 'node:net';
import express from 'express';
import { afterAll, describe, expect, it } from 'vitest';
import { braceml } from '@braceml/express';
import { compileHtmlFunction } from '@braceml/html';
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
