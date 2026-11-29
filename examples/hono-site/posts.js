export const posts = [
  {
    slug: 'hello-braceml',
    title: 'Hello, BraceML',
    date: new Date('2026-11-20'),
    tags: ['news'],
    body: '<p>BraceML templates render on the server too.</p><p>This page is rendered by Hono.</p>',
  },
  {
    slug: 'layouts-and-components',
    title: 'Layouts and components',
    date: new Date('2026-11-25'),
    tags: ['guide', 'layouts'],
    body: '<p>A layout is a component that renders its children.</p>',
  },
];

export const formatDate = (date) => date.toLocaleDateString('en', { dateStyle: 'medium' });
