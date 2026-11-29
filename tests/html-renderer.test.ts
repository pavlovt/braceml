import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { createRenderer } from '@braceml/html/node';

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

  it('keeps compiled views without checking files when cache is on', async () => {
    const views = project({ 'home.braceml': `p 'one'` });
    const { render } = createRenderer({ views, cache: true });
    expect(await render('home')).toBe('<p>one</p>\n');
    write(join(views, 'home.braceml'), `p 'two, longer'`);
    expect(await render('home')).toBe('<p>one</p>\n');
  });
});
