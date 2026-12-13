import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { compileHtmlFunction } from '@braceml/html';
import { createRenderer } from '@braceml/html/node';

function project(files: Record<string, string>): string {
  const dir = mkdtempSync(join(tmpdir(), 'braceml-robust-'));
  for (const [name, source] of Object.entries(files)) {
    mkdirSync(dirname(join(dir, name)), { recursive: true });
    writeFileSync(join(dir, name), source);
  }
  return dir;
}

describe('html views with CRLF line endings', () => {
  const crlf = (s: string) => s.replace(/\n/g, '\r\n');

  it('renders the same output as with LF', async () => {
    const files = {
      'Layout.braceml': `main {\n  h1 '{title}'\n  @render children()\n}`,
      'home.braceml': `Layout title="T" {\n  each items as item {\n    p '{item}'\n  }\n  pre '''\n    a\n    b\n  '''\n}`,
    };
    const lf = createRenderer({ views: project(files) });
    const cr = createRenderer({ views: project(Object.fromEntries(Object.entries(files).map(([k, v]) => [k, crlf(v)]))) });
    const data = { items: ['x', 'y'] };
    const expected = await lf.render('home', data);
    expect(await cr.render('home', data)).toBe(expected);
    expect(expected).not.toContain('\r');
  });

  it('reports an error at the same line and column as with LF', async () => {
    const source = `div {\n  p 'ok'\n  p {name}\n}`;
    const message = async (text: string) => {
      const { render } = createRenderer({ views: project({ 'bad.braceml': text }) });
      return render('bad').then(() => '', (e: Error) => e.message.replace(/.*bad\.braceml/, 'bad.braceml'));
    };
    const lf = await message(source);
    expect(lf).toMatch(/:3:/);
    expect(await message(crlf(source))).toBe(lf);
  });

  it('reads @props and components from CRLF files', async () => {
    const views = project({
      'Card.braceml': crlf(`@props title, note = 'n'\np '{title} {note}'`),
      'home.braceml': crlf(`Card title="t"`),
    });
    expect(await createRenderer({ views }).render('home')).toBe('<p>t n</p>\n');
  });
});

describe('html render with names of Object.prototype', () => {
  const render = (source: string, data: Record<string, unknown> = {}, globals: Record<string, unknown> = {}) =>
    compileHtmlFunction(source)(data, globals);

  it('reads __proto__, valueOf and hasOwnProperty as missing', () => {
    expect(render("p '{__proto__}'")).toBe('<p></p>\n');
    expect(render("p '{valueOf}'", {})).toBe('<p></p>\n');
    expect(render("p '{hasOwnProperty}'", {})).toBe('<p></p>\n');
  });

  it('reads an own constructor or toString of the data', () => {
    expect(render("p '{constructor} {toString}'", { constructor: 'c', toString: 't' })).toBe('<p>c t</p>\n');
  });

  it('does not take a name from the prototype of the globals', () => {
    expect(render("p '{constructor}'", {}, {})).toBe('<p></p>\n');
  });

  it('prints an own __proto__ key of a spread, and no inherited one', () => {
    const o = JSON.parse('{"__proto__": "x", "a": "1"}') as Record<string, string>;
    expect(render('div {...o}', { o })).toBe('<div __proto__="x" a="1"></div>\n');
  });

  it('declares @props with the names of Object.prototype', () => {
    expect(render("@props constructor = 'dflt'\np '{constructor}'")).toBe('<p>dflt</p>\n');
    expect(render("@props toString = 'dflt'\np '{toString}'", { toString: 'own' })).toBe('<p>own</p>\n');
  });
});
