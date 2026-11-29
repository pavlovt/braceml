import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Hono } from 'hono';
import { describe, expect, it } from 'vitest';
import { createRenderer } from '@braceml/html/node';

const views = mkdtempSync(join(tmpdir(), 'braceml-hono-'));
writeFileSync(join(views, 'Layout.braceml'), `main {\n  h1 '{title} · {site}'\n  @render children()\n}`);
writeFileSync(join(views, 'home.braceml'), `Layout title="Home" {\n  p 'Hi {name}'\n}`);
writeFileSync(join(views, 'bad.braceml'), `p {name}`);

const { render } = createRenderer({ views, globals: { site: 'Blog' } });
const app = new Hono();
app.get('/', (c) => c.html(render('home', { name: c.req.query('name') ?? 'you' })));
app.get('/bad', (c) => c.html(render('bad')));

describe('Hono with createRenderer', () => {
  it('renders a view with c.html', async () => {
    const res = await app.request('/?name=Ada');
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toContain('text/html');
    expect(await res.text()).toBe('<main>\n  <h1>Home · Blog</h1>\n  <p>Hi Ada</p>\n</main>\n');
  });

  it('turns a template error into a 500', async () => {
    const res = await app.request('/bad');
    expect(res.status).toBe(500);
  });
});
