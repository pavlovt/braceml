import { mkdirSync, mkdtempSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { describe, expect, it } from 'vitest';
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
