# BraceML blog: Eleventy

The [Express blog](../express-site) as a static site built by Eleventy 3 with
`@braceml/eleventy`.

```sh
pnpm install
pnpm build
pnpm --filter braceml-example-eleventy-site build
```

- `src/index.braceml` is a BraceML page that lists the `post` collection with the
  `PostCard` component from `src/_includes`.
- The posts are Markdown. Their layout, `post.braceml`, is BraceML and uses
  `base.braceml` in turn; each layout prints the page with `@html content`.
