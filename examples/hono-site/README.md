# BraceML blog: Hono

The [Express blog](../express-site) on Hono 4 and Node. Hono needs no adapter: `c.html()`
takes the promise that `render()` from `createRenderer` returns.

```sh
pnpm install
pnpm build
pnpm --filter braceml-example-hono-site start
```

See `server.js`: `createRenderer` from `@braceml/html/node` reads the views and components
from `views/`, and `globals` gives every view the site name and `formatDate`.
