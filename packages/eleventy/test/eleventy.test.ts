import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import Eleventy from '@11ty/eleventy';
import { afterAll, describe, expect, it } from 'vitest';
import braceml from '@braceml/eleventy';

// Eleventy wants an input path relative to the working directory, and ignores node_modules
const sites = relative(process.cwd(), join(import.meta.dirname, '.sites'));
afterAll(() => rmSync(sites, { recursive: true, force: true }));

function project(files: Record<string, string>): string {
  mkdirSync(sites, { recursive: true });
  const dir = mkdtempSync(join(sites, 'site-'));
  for (const [name, source] of Object.entries(files)) {
    mkdirSync(dirname(join(dir, name)), { recursive: true });
    writeFileSync(join(dir, name), source);
  }
  return dir;
}

async function build(input: string, options = {}) {
  const elev = new Eleventy(input, join(input, '_site'), {
    quietMode: true,
    config: (config: any) => config.addPlugin(braceml, options),
  });
  const pages = (await elev.toJSON()) as { url: string; content: string }[];
  return Object.fromEntries(pages.map((p) => [p.url, p.content]));
}

describe('Eleventy plugin', () => {
  it('builds pages with front matter, a BraceML layout, components and collections', async () => {
    const input = project({
      '_includes/base.braceml': `main {\n  h1 '{title}'\n  @html content\n}`,
      '_includes/Tag.braceml': `span.tag '{name}'`,
      'index.braceml': `---\ntitle: Home\nlayout: base.braceml\n---\nul {\n  each collections.post as post {\n    li > a href={post.url} '{post.data.title}'\n  }\n}`,
      'posts/one.braceml': `---\ntitle: One\ntags: post\nlayout: base.braceml\n---\nTag name="news"\np 'At {page.url}'`,
    });
    const pages = await build(input);
    expect(pages['/']).toBe('<main>\n  <h1>Home</h1>\n  <ul>\n  <li>\n    <a href="/posts/one/">One</a>\n  </li>\n</ul>\n\n</main>\n');
    expect(pages['/posts/one/']).toContain('<span class="tag">news</span>\n<p>At /posts/one/</p>');
  });

  it('passes globals to pages and components', async () => {
    const input = project({ '_includes/Site.braceml': `b '{site}'`, 'index.braceml': `Site` });
    expect((await build(input, { globals: { site: 'Blog' } }))['/']).toBe('<b>Blog</b>\n');
  });

  it('passes indent to the generated markup', async () => {
    const input = project({ 'index.braceml': `div {\n  p 'x'\n}` });
    expect((await build(input, { indent: '\t' }))['/']).toBe('<div>\n\t<p>x</p>\n</div>\n');
  });

  it('watches each components directory', () => {
    const watched: string[] = [];
    const config: any = {
      directories: { includes: 'inc' },
      addTemplateFormats() {},
      addExtension() {},
      addWatchTarget: (p: string) => watched.push(p),
    };
    braceml(config, { components: ['/a/comps', '/b/more'] });
    expect(watched).toEqual(['/a/comps', '/b/more']);
  });

  it('reports template errors with the file', async () => {
    const input = project({ 'bad.braceml': `p {name}` });
    await expect(build(input)).rejects.toThrow(/bad\.braceml/);
  });
});
