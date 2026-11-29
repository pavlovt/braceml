import { fileURLToPath } from 'node:url';
import { serve } from '@hono/node-server';
import { serveStatic } from '@hono/node-server/serve-static';
import { Hono } from 'hono';
import { createRenderer } from '@braceml/html/node';
import { formatDate, posts } from './posts.js';

// views and their components (Layout, PostCard) live in ./views
const { render } = createRenderer({
  views: fileURLToPath(new URL('./views', import.meta.url)),
  globals: { site: 'BraceML on Hono', formatDate },
});

const app = new Hono();

// c.html takes the promise render returns
app.get('/', (c) => c.html(render('home', { posts })));

app.get('/posts/:slug', (c) => {
  const post = posts.find((p) => p.slug === c.req.param('slug'));
  if (!post) return c.notFound();
  return c.html(render('post', { post }));
});

app.use('/*', serveStatic({ root: fileURLToPath(new URL('./public', import.meta.url)) }));

app.notFound((c) => c.html(render('not-found', { path: c.req.path }), 404));

const port = Number(process.env.PORT ?? 3002);
serve({ fetch: app.fetch, port }, () => console.log(`http://localhost:${port}`));
