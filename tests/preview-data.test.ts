import { existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { compileHtmlFunction } from '@braceml/html';
import { inferFilePreviewData, inferPreviewData, writePreviewData } from '../packages/cli/src/preview-data.js';
import { startPreview } from '../packages/cli/src/preview.js';
import type { Preview } from '../packages/cli/src/preview.js';

const infer = (source: string, script = '') => inferPreviewData([source], script);

describe('made-up preview data', () => {
  it('finds the names a template reads, and what shape they have', () => {
    const { data } = infer(
      [
        "h1 '{title}'",
        'each users as user, i (user.id) {',
        "  li '{i}: {user.name} {user.email}'",
        "  a href={user.profile} 'profile'",
        '}',
        "p '{users.length} users'",
      ].join('\n'),
    );
    expect(data.title).toBe('Customer satisfaction survey');
    expect(data.users).toEqual([
      { id: '1001', name: 'Ada Lovelace', email: 'ada@example.com', profile: 'https://example.com/1' },
      { id: '1002', name: 'Grace Hopper', email: 'grace@example.com', profile: 'https://example.com/2' },
      { id: '1003', name: 'Alan Turing', email: 'alan@example.com', profile: 'https://example.com/3' },
    ]);
  });

  it('reads types from comparisons, attributes and methods', () => {
    const { data } = infer(
      [
        "if status === 'open' { p 'o' } else if status === 'closed' { p 'c' }",
        "if count > 3 { p '{count}' }",
        'input disabled={busy} value={query} bind:value={text}',
        "p '{tags.map((t) => t.label).join(', ')}'",
        "p '{price.toFixed(2)} {name.toUpperCase()}'",
      ].join('\n'),
    );
    expect(data.status).toBe('open');
    expect(data.count).toBe(12);
    expect(data.busy).toBe(false);
    expect(typeof data.query).toBe('string');
    expect(typeof data.text).toBe('string');
    expect(data.tags).toEqual([{ label: 'Alpha' }, { label: 'Bravo' }, { label: 'Charlie' }]);
    expect(data.price).toBe(19.99);
    expect(data.name).toBe('Ada Lovelace');
  });

  it('leaves out locals, globals and snippets, and gives called names as functions', () => {
    const { data, functions } = infer(
      [
        '@const doubled = n * 2',
        "snippet row(item) { li '{item.name}' }",
        "p '{doubled} {Math.max(1, n)} {JSON.stringify(n)}'",
        "p '{label(n)} {n -> format(2)}'",
        '@render row(first)',
        'button onclick={save} class:on={active} \'x\'',
      ].join('\n'),
    );
    expect(Object.keys(data).sort()).toEqual(['active', 'first', 'n']);
    expect(functions.sort()).toEqual(['format', 'label']);
  });

  it('gives a name that is an Object.prototype member a value of its own', () => {
    const { data, functions } = infer("p '{toString} {constructor} {hasOwnProperty(1)}'\nspan '{__proto__}'");
    expect(Object.getOwnPropertyNames(data).sort()).toEqual(['__proto__', 'constructor', 'toString']);
    expect(Object.hasOwn(data, 'toString')).toBe(true);
    expect(functions).toEqual(['hasOwnProperty']);
  });

  it('uses constants of the script, and what a $state starts as', () => {
    const script = "const GAP = 'kv:flex kv:gap-2';\nlet open = $state(true);\nlet note = $state<string | null>(null);\nlet size = $state(4);";
    const { data } = infer("div class={GAP} { if open { p '{note}' } }\np '{size}'", script);
    expect(data).toEqual({ GAP: 'kv:flex kv:gap-2', open: true, note: null, size: 4 });
  });

  it('makes an object for a value read by another value’s key', () => {
    const { data } = infer("each columns as c { td '{cells[c.key]}' }");
    expect(data.columns).toEqual([{ key: 'k_1001' }, { key: 'k_1002' }, { key: 'k_1003' }]);
    expect(data.cells).toEqual({ k_1001: 'Sample cell', k_1002: 'Sample cell 2', k_1003: 'Sample cell 3' });
  });

  it('names props as @props does', () => {
    const { data } = infer("@props title, class: className, items = []\nh1 class={className} '{title}'\neach items as i { p '{i}' }");
    expect(Object.keys(data).sort()).toEqual(['class', 'items', 'title']);
  });

  it('reads the templates of a component file, and not its script', () => {
    const text = '<script>\n  let { rows } = $props();\n  const CLASS = "box";\n</script>\n<template lang="braceml">\n  div class={CLASS} { each rows as r { p \'{r.title}\' } }\n</template>\n';
    const { data } = inferFilePreviewData('C.svelte', text);
    expect(data.CLASS).toBe('box');
    expect(data.rows).toHaveLength(3);
    expect(inferFilePreviewData('notes.txt', 'x')).toEqual({ data: {}, functions: [] });
  });

  it('gives nothing for a template that does not parse', () => {
    expect(infer('div {')).toEqual({ data: {}, functions: [] });
  });
});

describe('placeholders for names that are still missing', () => {
  const render = (source: string, data: Record<string, unknown> = {}) => compileHtmlFunction(source, { preview: true })(data) as string;

  it('print their name, have three items and give placeholders for what is read from them', () => {
    const html = render("each rows as row { li '{row.name} {row.tags.length}' }\np '{a.b.c}'");
    expect(html).toBe('<li>rows 1.name 3</li>\n<li>rows 2.name 3</li>\n<li>rows 3.name 3</li>\n<p>a.b.c</p>\n');
  });

  it('keep what the data has, even null, and JavaScript’s globals', () => {
    expect(render("p '{a} {b} {Math.max(1, 2)}'", { a: null, b: 'x' })).toBe('<p> x 2</p>\n');
  });

  it('stop at a depth, so a template that uses itself ends', () => {
    const html = render("snippet node(n) { li '{n}' each n.children as c { @render node(c) } }\n@render node(tree)");
    expect(html.length).toBeLessThan(20000);
    expect(html).toContain('tree');
  });

  it('are not rendered as snippets that were passed in', () => {
    expect(render("div {\n  @render children()\n}")).toBe('<div>\n</div>\n');
  });
});

describe('the data written to a file', () => {
  let preview: Preview | undefined;
  afterEach(async () => {
    await preview?.close();
    preview = undefined;
  });
  const project = (files: Record<string, string>) => {
    const dir = mkdtempSync(join(tmpdir(), 'braceml-data-'));
    for (const [name, text] of Object.entries(files)) writeFileSync(join(dir, name), text);
    return dir;
  };
  const page = async () => (await fetch(preview!.url)).text();

  it('is written once, and a file that is there is left alone', () => {
    const dir = project({ 'A.braceml': "each rows as r { p '{r.title}' }\n" });
    const file = join(dir, 'A.braceml');
    const first = writePreviewData(file, readFileSync(file, 'utf8'));
    expect(first).toEqual({ path: join(dir, 'A.preview.json'), created: true });
    expect(JSON.parse(readFileSync(first.path, 'utf8')).rows).toHaveLength(3);
    writeFileSync(first.path, '{ "rows": [] }');
    expect(writePreviewData(file, readFileSync(file, 'utf8')).created).toBe(false);
    expect(readFileSync(first.path, 'utf8')).toBe('{ "rows": [] }');
  });

  it('renders a template with no data, says so, and fills in only what the data file lacks', async () => {
    const dir = project({ 'A.braceml': "h1 '{title}'\neach rows as r { p '{r.title}' }\nsmall '{note}'\n" });
    preview = await startPreview({ file: join(dir, 'A.braceml'), editHint: 'edit it here.' });
    const first = await page();
    expect(first).toContain('<h1>Customer satisfaction survey</h1>');
    expect(first).toContain('<p>Customer satisfaction survey</p>');
    expect(first).toContain('Sample data was made up for: title, rows, note. To edit it, edit it here.');

    // what the file gives is shown as it is; the rest is still made up
    writeFileSync(join(dir, 'A.preview.json'), JSON.stringify({ title: 'Mine', rows: [{ title: 'One' }] }));
    for (let i = 0; i < 50 && !(await page()).includes('Mine'); i++) await new Promise((r) => setTimeout(r, 100));
    const second = await page();
    expect(second).toContain('<h1>Mine</h1>');
    expect(second).toContain('<p>One</p>');
    expect(second).toContain('<small>The quick brown fox jumps over the lazy dog.</small>');
    expect(second).toContain('Sample data was made up for: note.');

    writeFileSync(join(dir, 'A.preview.json'), JSON.stringify({ title: 'Mine', rows: [], note: '' }));
    for (let i = 0; i < 50 && (await page()).includes('Sample data'); i++) await new Promise((r) => setTimeout(r, 100));
    expect(await page()).not.toContain('Sample data was made up');
  });

  it('calls a function the template needs, and gives back its first text', async () => {
    const dir = project({ 'A.braceml': "p '{label('a')} {when(5, 'x')}'\n" });
    preview = await startPreview({ file: join(dir, 'A.braceml') });
    expect(await page()).toContain('<p>a 5</p>');
    expect(existsSync(join(dir, 'A.preview.json'))).toBe(false);
  });
});

describe('preview data edge cases', () => {
  it('leaves out the expression of an on: handler', () => {
    const { data } = infer("button on:click={save} 'Save'\np '{title}'");
    expect(Object.keys(data)).toEqual(['title']);
  });

  it('decodes the escapes of a string constant of the script', () => {
    const script = String.raw`const A = 'one\ntwo\tthree';
const B = "q\"uote \\ \x41é\u{1F600}";`;
    const { data } = infer("p '{A}'\np '{B}'", script);
    expect(data.A).toBe('one\ntwo\tthree');
    expect(data.B).toBe('q"uote \\ Aé😀');
  });
});

describe('preview data of @props (audit 12-20 WP17)', () => {
  it('keeps the default of a prop that has one', () => {
    const { data } = infer("@props count as number = 5, label = 'Save', on = true, nothing = null\np '{count}'\nbutton '{label}'\ni '{on}{nothing}'");
    expect(data).toEqual({ count: 5, label: 'Save', on: true, nothing: null });
  });

  it('leaves a default that is not a literal (an arrow, a sum) to the renderer, and does not make up a value over it', () => {
    const { data, functions } = infer('@props items = [], pick = () => 1, other = 2 + 3\neach items as i { p \'{i}\' }\np \'{pick()}{other}\'');
    expect(data).toEqual({ items: [] });
    expect(functions).toEqual([]);
  });

  it('renders the default in the preview page, and a made-up value only for a prop with none', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'braceml-props-'));
    writeFileSync(join(dir, 'A.braceml'), "@props count as number = 5, label = 'Save', title as string\np '{count}'\nbutton '{label}'\nh1 '{title}'\n");
    const preview = await startPreview({ file: join(dir, 'A.braceml') });
    try {
      const page = await (await fetch(preview.url)).text();
      expect(page).toContain('<p>5</p>');
      expect(page).toContain('<button>Save</button>');
      expect(page).toContain('<h1>Customer satisfaction survey</h1>');
      expect(page).toContain('Sample data was made up for: title.');
    } finally {
      await preview.close();
    }
  });

  it('lets a declared type win over a guess from how the name is used', () => {
    expect(infer("@props status as number\ninput value={status}").data.status).toBeTypeOf('number');
    expect(infer("@props open as string\ndetails open={open}").data.open).toBeTypeOf('string');
    expect(infer("@props size as 'sm' | 'lg'\ninput size={size}").data.size).toBe('sm');
  });

  it('reads an array of functions as an array, not a function', () => {
    const { data, functions } = infer('@props handlers as (() => void)[]\neach handlers as h { p \'{h}\' }');
    expect(Array.isArray(data.handlers)).toBe(true);
    expect(functions).toEqual([]);
  });

  it('reads a function type with a return type that holds brackets', () => {
    const { data, functions } = infer("@props pick as (a: { x: number }) => string[]\np '{pick(1)}'");
    expect(data).toEqual({});
    expect(functions).toEqual(['pick']);
  });

  it('merges the fields of an intersection of object types', () => {
    const { data } = infer("@props item as { a: number } & { b: string }\np '{item.a}{item.b}'");
    expect(data.item).toEqual({ a: 12, b: 'Sample b' });
  });

  it('reads a tuple-free object type whose fields hold brackets and strings', () => {
    const { data } = infer("@props o as { 'a;b': number; c: { d: string }[] }\np '{o.c.length}'");
    expect(data.o).toEqual({ 'a;b': 12, c: [{ d: 'Sample d' }, { d: 'Sample d 2' }, { d: 'Sample d 3' }] });
  });
});

describe('preview tokens (audit 12-20 WP17)', () => {
  it('reads a regex that holds a quote, and the names after it', () => {
    const { data } = infer("p '{title.replace(/'/g, '') + other}'");
    expect(Object.keys(data).sort()).toEqual(['other', 'title']);
  });

  it('reads a template literal whose ${…} holds a } in a string', () => {
    const { data } = infer('p `{label(`${a + "}" + c} ${b}`)}`');
    expect(Object.keys(data).sort()).toEqual(['a', 'b', 'c']);
  });

  it('reads a ${…} that holds a template literal that holds a }', () => {
    const { data } = infer("p '{`x ${fn(`}${a}`)} ${b}`}'");
    expect(Object.keys(data).sort()).toEqual(['a', 'b']);
  });
});
