# BraceML blog: Express

A small blog whose views are `.braceml` files, rendered by Express 5 with the
`@braceml/express` view engine. [hono-site](../hono-site), [nest-site](../nest-site) and
[eleventy-site](../eleventy-site) are the same blog on other servers.

```sh
pnpm install
pnpm build
pnpm --filter braceml-example-express-site start
```

- `views/home.braceml`, `post.braceml` and `not-found.braceml` are the pages.
- `views/Layout.braceml` and `views/PostCard.braceml` are components, found in the views
  directory.
- `app.locals.site` and the `formatDate` global reach the components too.
- Outside production, an edited view shows up on the next request without a restart.
