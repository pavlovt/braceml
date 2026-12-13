import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import express from 'express';
import { afterAll, describe, expect, it } from 'vitest';
import { braceml } from '@braceml/express';

function project(files: Record<string, string>): string {
  const dir = mkdtempSync(join(tmpdir(), 'braceml-express-'));
  for (const [name, source] of Object.entries(files)) {
    mkdirSync(dirname(join(dir, name)), { recursive: true });
    writeFileSync(join(dir, name), source);
  }
  return dir;
}

const views = project({
  'Layout.braceml': `html {\n  head > title '{title} · {site}'\n  body {\n    @render children()\n  }\n}`,
  'home.braceml': `Layout title="Home" {\n  h1 'Hello {name}'\n  p '{user}'\n}`,
  'bad.braceml': `p {name}`,
});

const app = express();
app.engine('braceml', braceml());
app.set('view engine', 'braceml');
app.set('views', views);
app.locals.site = 'Blog';
app.get('/', (req, res) => {
  res.locals.user = 'ada';
  res.render('home', { name: 'World' });
});
app.get('/bad', (req, res) => res.render('bad'));

const server = app.listen(0);
const base = `http://localhost:${(server.address() as AddressInfo).port}`;
afterAll(() => void server.close());

describe('Express view engine', () => {
  it('renders a view with a layout, app locals and response locals', async () => {
    const res = await fetch(base);
    expect(res.status).toBe(200);
    expect(await res.text()).toBe(
      '<html>\n  <head>\n    <title>Home · Blog</title>\n  </head>\n  <body>\n    <h1>Hello World</h1>\n    <p>ada</p>\n  </body>\n</html>\n',
    );
  });

  it('passes BraceML errors to Express', async () => {
    const res = await fetch(`${base}/bad`);
    expect(res.status).toBe(500);
    expect(await res.text()).toContain('Unknown element');
  });

  it('works without Express by calling the engine directly', async () => {
    const engine = braceml({ globals: { site: 'Docs' } });
    const html = await new Promise<string>((done, fail) =>
      engine(join(views, 'home.braceml'), { settings: { views }, name: 'x', user: 'y', title: 'T' }, (err, out) =>
        err ? fail(err) : done(out!),
      ),
    );
    expect(html).toContain('<title>Home · Docs</title>');
  });
});

describe('Express view engine without a views setting', () => {
  it('finds components next to the view', async () => {
    const dir = project({ 'Card.braceml': `p 'card'`, 'page.braceml': `Card` });
    const html = await new Promise<string>((done, fail) =>
      braceml()(join(dir, 'page.braceml'), {}, (err, out) => (err ? fail(err) : done(out!))),
    );
    expect(html).toBe('<p>card</p>\n');
  });
});
