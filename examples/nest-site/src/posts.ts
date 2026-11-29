export interface Post {
  slug: string;
  title: string;
  date: Date;
  tags: string[];
  /** trusted HTML */
  body: string;
}

export const posts: Post[] = [
  {
    slug: 'hello-braceml',
    title: 'Hello, BraceML',
    date: new Date('2026-11-20'),
    tags: ['news'],
    body: '<p>BraceML templates render on the server too.</p><p>This page is a NestJS view.</p>',
  },
  {
    slug: 'layouts-and-components',
    title: 'Layouts and components',
    date: new Date('2026-11-25'),
    tags: ['guide', 'layouts'],
    body: '<p>A layout is a component that renders its children.</p>',
  },
];

export const formatDate = (date: Date) => date.toLocaleDateString('en', { dateStyle: 'medium' });
