import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { BraceMLError } from '@braceml/core';
import { compileHtmlCheck, compileHtmlFunction, compileHtmlModule } from '@braceml/html';
import { componentResolver, createRenderer } from '@braceml/html/node';

/** Writes `files` to a new directory and returns its path. */
function project(files: Record<string, string>): string {
  const dir = mkdtempSync(join(tmpdir(), 'braceml-views-'));
  for (const [name, source] of Object.entries(files)) write(join(dir, name), source);
  return dir;
}

function write(file: string, source: string): void {
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, source);
}

describe('createRenderer', () => {
  it('renders views by name, in subdirectories, with components from the views directory', async () => {
    const views = project({
      'Layout.braceml': `main {\n  h1 '{title}'\n  @render children()\n}`,
      'blog/post.braceml': `Layout title={post.title} {\n  p '{post.body}'\n}`,
    });
    const { render } = createRenderer({ views });
    expect(await render('blog/post', { post: { title: 'Hi', body: 'Text' } })).toBe(
      '<main>\n  <h1>Hi</h1>\n  <p>Text</p>\n</main>\n',
    );
    expect(await render('blog/post.braceml', { post: { title: 'A', body: 'B' } })).toContain('<h1>A</h1>');
  });

  it('reads components from the components option', async () => {
    const views = project({ 'home.braceml': `Card` });
    const components = project({ 'Card.braceml': `p 'card'` });
    expect(await createRenderer({ views, components }).render('home')).toBe('<p>card</p>\n');
  });

  it('passes globals, which the data overrides', async () => {
    const views = project({ 'home.braceml': `p '{site} {upper(name)}'` });
    const { render } = createRenderer({ views, globals: { site: 'Blog', name: 'x', upper: (s: string) => s.toUpperCase() } });
    expect(await render('home', { name: 'ada' })).toBe('<p>Blog ADA</p>\n');
    expect(await render('home')).toBe('<p>Blog X</p>\n');
  });

  it('lets components read globals, but not the page data', async () => {
    const views = project({ 'Footer.braceml': `footer '{site} {name ?? "-"}'`, 'home.braceml': `Footer` });
    const { render } = createRenderer({ views, globals: { site: 'Blog' } });
    expect(await render('home', { name: 'page only' })).toBe('<footer>Blog -</footer>\n');
    expect(await render('home', {}, { site: 'Docs' })).toBe('<footer>Docs -</footer>\n');
  });

  it('awaits async views', async () => {
    const views = project({ 'home.braceml': `await load() {\n  p '…'\n} then v {\n  p '{v}'\n}` });
    expect(await createRenderer({ views }).render('home', { load: async () => 'done' })).toBe('<p>done</p>\n');
  });

  it('rejects views outside the views directory', async () => {
    const root = project({ 'secret.braceml': `p 'secret'`, 'views/home.braceml': `p 'home'` });
    const { render, renderFile } = createRenderer({ views: join(root, 'views') });
    await expect(render('../secret')).rejects.toThrow('outside the views directory');
    await expect(renderFile(join(root, 'secret.braceml'))).rejects.toThrow('outside the views directory');
  });

  it('reports a missing view and template errors with the file', async () => {
    const views = project({ 'bad.braceml': `p {name}` });
    const { render } = createRenderer({ views });
    await expect(render('nope')).rejects.toThrow('View not found');
    await expect(render('bad')).rejects.toThrow(/bad\.braceml/);
  });

  it('compiles a view again when it or a component it uses changes', async () => {
    const views = project({ 'home.braceml': `Card`, 'Card.braceml': `p 'one'` });
    const { render } = createRenderer({ views, cache: false });
    expect(await render('home')).toBe('<p>one</p>\n');
    write(join(views, 'Card.braceml'), `p 'two, longer'`);
    expect(await render('home')).toBe('<p>two, longer</p>\n');
    write(join(views, 'home.braceml'), `Card\nhr`);
    expect(await render('home')).toBe('<p>two, longer</p>\n<hr>\n');
  });

  it('compiles a view again when a component appears earlier in the search path', async () => {
    const views = project({ 'home.braceml': `Card`, 'shared/Card.braceml': `p 'shared'` });
    const { render } = createRenderer({ views, components: [join(views, 'own'), join(views, 'shared')], cache: false });
    expect(await render('home')).toBe('<p>shared</p>\n');
    write(join(views, 'own', 'Card.braceml'), `p 'own'`);
    expect(await render('home')).toBe('<p>own</p>\n');
  });

  it('keeps compiled views without checking files when cache is on', async () => {
    const views = project({ 'home.braceml': `p 'one'` });
    const { render } = createRenderer({ views, cache: true });
    expect(await render('home')).toBe('<p>one</p>\n');
    write(join(views, 'home.braceml'), `p 'two, longer'`);
    expect(await render('home')).toBe('<p>one</p>\n');
  });

  // a case-insensitive file system finds one file under 2^k spellings (audit S10); one compile serves them all
  it.runIf(process.platform === 'win32' || process.platform === 'darwin')('compiles a file once for every spelling of its name when cache is on', async () => {
    const views = project({ 'home.braceml': `p 'one'` });
    const { render } = createRenderer({ views, cache: true });
    expect(await render('home')).toBe('<p>one</p>\n');
    write(join(views, 'home.braceml'), `p 'two, longer'`);
    for (let n = 1; n < 16; n++) {
      const name = [...'home'].map((c, i) => (n & (1 << i) ? c.toUpperCase() : c)).join('');
      expect(await render(name), name).toBe('<p>one</p>\n');
    }
  });
});

describe('the strict option', () => {
  const strict = (files: Record<string, string>) => createRenderer({ views: project(files), strict: true });

  it('throws on a name that is in neither the data nor the globals, naming the file', async () => {
    const { render } = strict({ 'home.braceml': `p '{usr}'` });
    await expect(render('home', { user: 'ada' })).rejects.toThrow(/'usr' is not in the data or the globals of .*home\.braceml/);
    expect(() => compileHtmlFunction(`p '{x}'`, { strict: true })()).toThrow("'x' is not in the data or the globals of the template");
  });

  it('is off unless turned on', async () => {
    expect(await createRenderer({ views: project({ 'home.braceml': `p '{usr}'` }) }).render('home')).toBe('<p></p>\n');
  });

  it('reads the data, the globals, JavaScript globals and the names the template declares', () => {
    const render = compileHtmlFunction(
      [
        '@const count = items.length',
        'snippet row(label) {',
        "  li '{label} {Math.max(count, 0)}'",
        '}',
        'ul class={{ on: count > 1 }} title={empty} {',
        '  each items as { name }, i (name) {',
        '    @render row([name].map((x) => x + i).join(JSON.stringify(site)))',
        '  }',
        '}',
      ].join('\n'),
      { strict: true },
    );
    expect(render({ items: [{ name: 'a' }, { name: 'b' }], empty: undefined }, { site: 'S' })).toBe(
      '<ul class="on">\n  <li>a0 2</li>\n  <li>b1 2</li>\n</ul>\n',
    );
  });

  it('checks components too: each reads only what it is passed, and the globals', async () => {
    const { render } = strict({
      'Card.braceml': `@props title, note\np '{title} {note ?? "-"}'\n@render children?.()`,
      'Loose.braceml': `p '{name}'`,
      'home.braceml': `Card title="t"`,
      'other.braceml': `Loose`,
    });
    expect(await render('home')).toBe('<p>t -</p>\n');
    await expect(render('other', { name: 'page only' })).rejects.toThrow(/'name' is not in .*Loose\.braceml/);
  });

  it('renders async views, and a view that uses itself', async () => {
    const { render } = strict({
      'home.braceml': `await load() {\n  p '…'\n} then v {\n  p '{v}'\n}`,
      'Tree.braceml': `@props node\nli {\n  '{node.name}'\n  each node.children ?? [] as child {\n    Tree node={child}\n  }\n}`,
    });
    expect(await render('home', { load: async () => 'done' })).toBe('<p>done</p>\n');
    expect(await render('Tree', { node: { name: 'a', children: [{ name: 'b' }] } })).toContain('<li>b</li>');
  });

  it("can't be used for an ES module", () => {
    expect(() => compileHtmlModule(`p 'x'`, { strict: true })).toThrow("The strict option can't be used for an ES module");
  });
});

describe('createRenderer and symbolic links', () => {
  it('rejects a view reached through a link to a directory outside the views directory', async () => {
    const root = project({ 'secret/s.braceml': `p 'secret'`, 'views/home.braceml': `p 'home'` });
    // a junction needs no privilege on Windows
    symlinkSync(join(root, 'secret'), join(root, 'views', 'link'), 'junction');
    const { render } = createRenderer({ views: join(root, 'views') });
    await expect(render('link/s')).rejects.toThrow('outside the views directory');
    expect(await render('home')).toBe('<p>home</p>\n');
  });

  it('says a missing view is not found when the views directory is a link', async () => {
    const root = project({ 'real/home.braceml': `p 'home'` });
    symlinkSync(join(root, 'real'), join(root, 'alias'), 'junction');
    await expect(createRenderer({ views: join(root, 'alias') }).render('nope')).rejects.toThrow('View not found');
  });

  it('accepts a view name that starts with two dots, and still rejects ../', async () => {
    const root = project({ 'secret.braceml': `p 'secret'`, 'views/..x.braceml': `p 'dots'` });
    const { render } = createRenderer({ views: join(root, 'views') });
    expect(await render('..x')).toBe('<p>dots</p>\n');
    await expect(render('../secret')).rejects.toThrow('outside the views directory');
  });

  it('accepts views when the views directory is itself reached through a link', async () => {
    const root = project({ 'real/home.braceml': `p 'home'` });
    symlinkSync(join(root, 'real'), join(root, 'alias'), 'junction');
    expect(await createRenderer({ views: join(root, 'alias') }).render('home')).toBe('<p>home</p>\n');
  });
});

// a file link needs a privilege on Windows: probe once
const canLink = (() => {
  const dir = project({ 'a.txt': 'a' });
  try {
    symlinkSync(join(dir, 'a.txt'), join(dir, 'b.txt'), 'file');
    return true;
  } catch {
    return false;
  }
})();

describe('components and links (audit S3)', () => {
  it.skipIf(!canLink)('refuses a component file that is a link to a file outside its directory', async () => {
    const root = project({ 'outside/Secret.braceml': `p 'secret'`, 'views/home.braceml': `Card`, 'views/Card.braceml': `p 'x'` });
    rmSync(join(root, 'views', 'Card.braceml'));
    symlinkSync(join(root, 'outside', 'Secret.braceml'), join(root, 'views', 'Card.braceml'), 'file');
    expect(() => componentResolver(join(root, 'views'))('Card', undefined)).toThrow('outside the components directory');
    await expect(createRenderer({ views: join(root, 'views') }).render('home')).rejects.toThrow('outside the components directory');
  });

  it('refuses a name with a path, which leads out of the components directory', () => {
    const root = project({ 'outside/Secret.braceml': `p 'secret'`, 'views/Card.braceml': `p 'x'` });
    const resolver = componentResolver(join(root, 'views'));
    expect(() => resolver('../outside/Secret', undefined)).toThrow('not a component name');
    expect(() => resolver('..\\outside\\Secret', undefined)).toThrow('not a component name');
    expect(() => resolver(join(root, 'outside', 'Secret'), undefined)).toThrow('not a component name');
    expect(resolver('Card', undefined)?.source).toBe(`p 'x'`);
  });

  it.skipIf(!canLink)('reads a component that is a link to a file inside its directory, and names it by the link', () => {
    const root = project({ 'views/real/Card.braceml': `p 'card'` });
    symlinkSync(join(root, 'views', 'real', 'Card.braceml'), join(root, 'views', 'Card.braceml'), 'file');
    const found = componentResolver(join(root, 'views'))('Card', undefined);
    expect(found?.source).toBe(`p 'card'`);
    expect(found?.filename).toBe(join(root, 'views', 'Card.braceml'));
  });

  it('still reads a member component name, and reports a missing one as not found', () => {
    const views = project({ 'Tabs.Root.braceml': `p 'root'` });
    const resolver = componentResolver(views);
    expect(resolver('Tabs.Root', undefined)?.source).toBe(`p 'root'`);
    expect(resolver('Tabs.Nope', undefined)).toBeNull();
  });

  it('reads components from a directory that is a link, or reached through one', async () => {
    const root = project({ 'real/Card.braceml': `p 'card'`, 'views/home.braceml': `Card` });
    symlinkSync(join(root, 'real'), join(root, 'alias'), 'junction');
    expect(await createRenderer({ views: join(root, 'views'), components: join(root, 'alias') }).render('home')).toBe('<p>card</p>\n');
    expect(componentResolver(join(root, 'alias'))('Card', undefined)?.source).toBe(`p 'card'`);
  });

  it('says a missing view named by an empty string is not found', async () => {
    const views = project({ 'home.braceml': `p 'home'` });
    await expect(createRenderer({ views }).render('')).rejects.toThrow('View not found');
  });

  it('says a directory is not a view, not EISDIR', async () => {
    const views = project({ 'dir.braceml/x.braceml': `p 'x'` });
    const { render, renderFile } = createRenderer({ views });
    await expect(render('dir')).rejects.toThrow('View not found');
    await expect(renderFile(views)).rejects.toThrow('View not found');
  });
});

// an error of a component resolver has no place of its own: it is thrown again at the tag that uses the component, so that
// `braceml check`, which rethrows what is not a BraceMLError, and the build report a file and a line (audit 12-20 R1-5)
describe('an error of a component resolver points at the component tag', () => {
  const source = "div {\n  Card title=\"t\"\n}";
  const where = (e: unknown) => [(e as BraceMLError).filename, (e as BraceMLError).line, (e as BraceMLError).column];
  const throws = () => {
    throw new Error('Component is outside the components directory');
  };

  it('is a BraceMLError with the file and the line of the tag, when compiling', () => {
    let error: unknown;
    try {
      compileHtmlFunction(source, { filename: 'home.braceml', resolveComponent: throws });
    } catch (e) {
      error = e;
    }
    expect(error).toBeInstanceOf(BraceMLError);
    expect((error as BraceMLError).reason).toBe('Component is outside the components directory');
    expect(where(error)).toEqual(['home.braceml', 2, 3]);
  });

  it('is one in a component that uses a component, at the tag in that component', () => {
    const resolveComponent = (name: string) => {
      if (name === 'Card') return { source: "section {\n  Inner\n}", filename: 'Card.braceml' };
      throw new Error('no way');
    };
    expect(() => compileHtmlFunction(source, { filename: 'home.braceml', resolveComponent })).toThrow(BraceMLError);
    try {
      compileHtmlFunction(source, { filename: 'home.braceml', resolveComponent });
    } catch (e) {
      expect(where(e)).toEqual(['Card.braceml', 2, 3]);
    }
  });

  it('is one for the type check of a view too', () => {
    let error: unknown;
    try {
      compileHtmlCheck(source, { filename: 'home.braceml', resolveComponent: throws });
    } catch (e) {
      error = e;
    }
    expect(error).toBeInstanceOf(BraceMLError);
    expect(where(error)).toEqual(['home.braceml', 2, 3]);
  });

  it('is one for what componentResolver refuses, in a build with components', () => {
    const views = project({ 'Card.braceml': `p 'x'` });
    const pathName = (_: string, importer: string | undefined) => componentResolver(views)('../outside/Secret', importer);
    expect(() => compileHtmlFunction(source, { filename: 'home.braceml', resolveComponent: pathName })).toThrow(BraceMLError);
    expect(() => compileHtmlFunction(source, { filename: 'home.braceml', resolveComponent: pathName })).toThrow('not a component name');
  });

  it('leaves an error that already has a place as it is', () => {
    const own = new BraceMLError('own', 'x', 0, 'other.braceml');
    try {
      compileHtmlFunction(source, { filename: 'home.braceml', resolveComponent: () => { throw own; } });
    } catch (e) {
      expect(e).toBe(own);
    }
    expect.assertions(1);
  });

  it.skipIf(!canLink)('is one for a component file that is a link out of its directory', () => {
    const root = project({ 'outside/Secret.braceml': `p 'secret'`, 'views/Card.braceml': `p 'x'` });
    rmSync(join(root, 'views', 'Card.braceml'));
    symlinkSync(join(root, 'outside', 'Secret.braceml'), join(root, 'views', 'Card.braceml'), 'file');
    const resolveComponent = componentResolver(join(root, 'views'));
    expect(() => compileHtmlFunction(source, { filename: 'home.braceml', resolveComponent })).toThrow(BraceMLError);
    expect(() => compileHtmlFunction(source, { filename: 'home.braceml', resolveComponent })).toThrow('outside the components directory');
  });
});
