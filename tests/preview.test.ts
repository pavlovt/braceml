import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { get } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { compileHtmlFunction } from '@braceml/html';
import { startPreview } from '../packages/cli/src/preview.js';
import type { Preview } from '../packages/cli/src/preview.js';

const render = (source: string, data: Record<string, unknown> = {}) => compileHtmlFunction(source, { preview: true })(data) as string;

describe('the preview option of the html renderer', () => {
  it('leaves out handlers, directives and attachments, and prints bound values', () => {
    const source = [
      'form onsubmit={save} on:reset={clear} use:enhance transition:fade @keyup={go} (change)="go()" {@attach tip(x)} {',
      '  input bind:value={name} bind:this={el} oninput={() => touch()}',
      '  input type=checkbox bind:checked={done} animate:flip',
      '}',
    ].join('\n');
    expect(render(source, { name: 'Ana', done: true })).toBe('<form>\n  <input value="Ana">\n  <input type="checkbox" checked>\n</form>\n');
  });

  it('draws a box for a component that has no file, with its name and children', () => {
    const html = render('Card title={title} onpick={pick} {\n  p \'Inside {title}\'\n}', { title: 'T' });
    expect(html).toContain('dashed');
    expect(html).toContain('<small>Card</small>');
    expect(html).toContain('<p>Inside T</p>');
  });

  it('reads a snippet signature with types that hold commas, and defaults with quotes (audit B13)', () => {
    const row = (sig: string) => render(`snippet row${sig} { p 'x{a}{b}' }\n@render row(1, 2)`, {});
    expect(row('(a: Map<string, number>, b: number)')).toBe('<p>x12</p>\n');
    expect(row('(a: (x: number, y: string) => void, b: number)')).toContain('<p>x');
    expect(row('<T>(a: Array<Map<string, T>>, b?: number = 2)')).toBe('<p>x12</p>\n');
    expect(row('(a?: Foo<Bar<string, number>>, b?)')).toContain('<p>x');
    expect(row("(a = 'x,y', b = /'/)")).toBe('<p>x12</p>\n');
    expect(row('(a: string = `a,${1}`, b = 2)')).toBe('<p>x12</p>\n');
  });

  it('prints nothing for a snippet that was not passed, and skips svelte:window', () => {
    const source = 'svelte:window onkeydown={key}\ndiv {\n  @render children()\n  snippet row() { b \'r\' }\n  @render row()\n}';
    expect(render(source)).toBe('<div>\n  <b>r</b>\n</div>\n');
  });

  it('changes nothing without the option', () => {
    expect(() => compileHtmlFunction('button onclick={save}')).toThrow("Event handlers can't be rendered");
  });
});

describe('braceml preview', () => {
  let preview: Preview | undefined;
  afterEach(async () => {
    await preview?.close();
    preview = undefined;
  });

  const project = (files: Record<string, string>) => {
    const dir = mkdtempSync(join(tmpdir(), 'braceml-preview-'));
    for (const [name, text] of Object.entries(files)) writeFileSync(join(dir, name), text);
    return dir;
  };
  const page = async () => (await fetch(preview!.url)).text();
  /** waits for the server to notice a change on disk */
  const until = async (text: string) => {
    for (let i = 0; i < 50 && !(await page()).includes(text); i++) await new Promise((r) => setTimeout(r, 100));
    expect(await page()).toContain(text);
  };

  it('renders each entry of the sibling data file, with components and css, and follows changes', async () => {
    const dir = project({
      'Card.braceml': "article.card {\n  h2 '{title}'\n  Badge text={title}\n}\n",
      'Badge.braceml': "em 'badge {text}'\n",
      'Card.preview.json': JSON.stringify([{ title: 'Laptop' }, { title: 'Phone' }]),
      'site.css': '.card { color: red }',
    });
    preview = await startPreview({ file: join(dir, 'Card.braceml'), css: join(dir, 'site.css') });
    const first = await page();
    expect(first).toContain('<h2>Laptop</h2>');
    expect(first).toContain('<h2>Phone</h2>');
    expect(first).toContain('<em>badge Phone</em>');
    expect(first).toContain('.card { color: red }');
    expect(first).toContain('EventSource');

    writeFileSync(join(dir, 'Badge.braceml'), "em 'changed {text}'\n");
    await until('changed Phone');
    writeFileSync(join(dir, 'Card.preview.json'), JSON.stringify({ title: 'Tablet' }));
    await until('<h2>Tablet</h2>');
  });

  it('shows a component whose file is written after the preview started', async () => {
    const dir = project({ 'Page.braceml': "div {\n  Badge text='x'\n}\n" });
    preview = await startPreview({ file: join(dir, 'Page.braceml') });
    expect(await page()).toContain('dashed');
    writeFileSync(join(dir, 'Badge.braceml'), "em 'now {text}'\n");
    await until('<em>now x</em>');
  });

  it("renders the template's @preview data when there is no data file", async () => {
    const dir = project({
      'Card.braceml': "@preview [\n  { title: 'Laptop', money: (n) => `${n} EUR` },\n  { title: 'Phone', money: String },\n]\n@preview { title: 'Tablet', money: String }\nh2 '{title} {money(2)}'\n",
    });
    preview = await startPreview({ file: join(dir, 'Card.braceml') });
    const first = await page();
    expect(first).toContain('<h2>Laptop 2 EUR</h2>');
    expect(first).toContain('<h2>Phone 2</h2>');
    expect(first).toContain('<h2>Tablet 2</h2>');

    // a data file wins
    writeFileSync(join(dir, 'Card.preview.json'), JSON.stringify({ title: 'From the file' }));
    writeFileSync(join(dir, 'Card.braceml'), "@preview { title: 'Ignored' }\nh2 '{title}'\n");
    await until('<h2>From the file</h2>');
    expect(await page()).not.toContain('Ignored');
  });

  it('shows what is wrong in @preview', async () => {
    const dir = project({ 'A.braceml': "@preview { title: nope }\nh2 '{title}'\n" });
    preview = await startPreview({ file: join(dir, 'A.braceml') });
    expect(await page()).toMatch(/A\.braceml: @preview: nope is not defined/);
  });

  it('says to add sample data when the template reads props the preview does not have', async () => {
    // the made-up data can't help a template that fails on a value no name gives
    const dir = project({ 'A.braceml': "p '{Math.max().a.b}'\n" });
    preview = await startPreview({ file: join(dir, 'A.braceml') });
    expect(await page()).toMatch(/Cannot read properties of undefined[\s\S]*@preview \{ items: \[\] \}[\s\S]*A\.preview\.json/);
    // with a data file there is nothing to suggest
    writeFileSync(join(dir, 'A.preview.json'), '{}');
    for (let i = 0; i < 50 && (await page()).includes('@preview {'); i++) await new Promise((r) => setTimeout(r, 100));
    expect(await page()).toContain('Cannot read properties of undefined');
    expect(await page()).not.toContain('@preview {');
  });

  it('shows an error in the page and recovers', async () => {
    const dir = project({ 'A.braceml': 'div {\n' });
    preview = await startPreview({ file: join(dir, 'A.braceml') });
    expect(await page()).toContain('Unclosed');
    writeFileSync(join(dir, 'A.braceml'), "p 'fixed'\n");
    await until('<p>fixed</p>');
  });

  it('previews the templates of a component file, and unsaved text', async () => {
    const dir = project({ 'App.vue': '<script setup></script>\n<template lang="braceml">\n  p \'from vue {n}\'\n</template>\n' });
    const file = join(dir, 'App.vue');
    let unsaved: string | undefined;
    preview = await startPreview({ file, data: join(dir, 'none.json'), read: (path) => (path === file ? unsaved : undefined) });
    expect(await page()).toContain('none.json');

    await preview.close();
    preview = await startPreview({ file, read: (path) => (path === file ? unsaved : undefined) });
    expect(await page()).toContain('<p>from vue Sample n</p>');
    unsaved = readFileSync(file, 'utf8').replace('from vue', 'typed');
    preview.refresh();
    expect(await page()).toContain('<p>typed Sample n</p>');
  });

  it('answers only requests addressed to this machine', async () => {
    const dir = project({ 'A.braceml': "p 'x'\n" });
    preview = await startPreview({ file: join(dir, 'A.braceml') });
    const status = await new Promise<number | undefined>((done) => {
      get(preview!.url, { headers: { host: 'attacker.example' } }, (res) => done(res.statusCode)).end();
    });
    expect(status).toBe(403);
  });
});

describe('braceml preview --css (audit 12-20 WP17)', () => {
  it('keeps a stylesheet that holds </style> inside the style element', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'braceml-preview-css-'));
    writeFileSync(join(dir, 'A.braceml'), "p 'Hi'\n");
    writeFileSync(join(dir, 'site.css'), '/* </style><script>window.hacked = 1</script> */\np::before { content: "</STYLE>" }\np { color: red }\n');
    const preview = await startPreview({ file: join(dir, 'A.braceml'), css: join(dir, 'site.css') });
    try {
      const page = await (await fetch(preview.url)).text();
      // the one closing tag is the page's own
      expect(page.match(/<\/style/gi)).toHaveLength(1);
      expect(page).not.toContain('</style><script>');
      expect(page).toContain('content: "<\\/STYLE>"');
      expect(page).toContain('p { color: red }');
      expect(page).toContain('<p>Hi</p>');
    } finally {
      await preview.close();
    }
  });
});
