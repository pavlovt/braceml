import { fileURLToPath } from 'node:url';
import express from 'express';
import { braceml } from '@braceml/express';
import { formatDate, posts } from './posts.js';

const app = express();

// components (Layout, PostCard) are found in the views directory
app.engine('braceml', braceml({ globals: { formatDate } }));
app.set('view engine', 'braceml');
app.set('views', fileURLToPath(new URL('./views', import.meta.url)));
app.use(express.static(fileURLToPath(new URL('./public', import.meta.url))));
app.locals.site = 'BraceML on Express';

app.get('/', (req, res) => res.render('home', { posts }));

app.get('/posts/:slug', (req, res, next) => {
  const post = posts.find((p) => p.slug === req.params.slug);
  if (!post) return next();
  res.render('post', { post });
});

app.use((req, res) => res.status(404).render('not-found', { path: req.path }));

const port = Number(process.env.PORT ?? 3000);
app.listen(port, () => console.log(`http://localhost:${port}`));
