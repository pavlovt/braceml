# BraceML blog: NestJS

The [Express blog](../express-site) as a NestJS 12 app. Nest's default platform is Express,
so the `@braceml/express` view engine works as is, with `@Render()` in the controller.

```sh
pnpm install
pnpm build
pnpm --filter braceml-example-nest-site start
```

- `src/main.ts` registers the engine with `app.engine()` and `app.setViewEngine()`.
- `src/posts.controller.ts` renders `home` and `post` with `@Render()`.
- `src/not-found.filter.ts` renders `not-found` for every 404.
