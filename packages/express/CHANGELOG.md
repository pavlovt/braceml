# @braceml/express

## 0.9.0

### Patch Changes

- 151b55d: Audit 12-20 WP11: the server renderer reads the names in a destructuring default or computed key of an `each` or `then` pattern, and is async when such a default awaits; a quoted `class:on="{flag}"` or `style:color="{c}"` keeps the value of the expression, so `false` drops it; the children of a component print as those of an element do, with no space added before `!` in `Card { 'Hello ' strong 'world' '!' }`; a bare `Card class` gives the component `class` as `true`; `@const x = $derived(…)` and `$state(…)` work in a preview; the errors of `$$component`, `$$render` and a dynamic void element name the file and line; a hyphen in the name of a component that is read from the data (`My-Card`) is an error at the element, not a subtraction or a `SyntaxError`, and the key of an `each` block is checked for syntax (both new errors on input that compiled before). `compileHtmlCheck` keeps the declared props and `children` when `...rest` has a type, keeps the type of an awaited value, reports the mistake in the default of a typed prop once, reports a type named like its prop (`@props Item as Item`) at the type, checks the key of an `each`, and imports a component by a path that doesn't depend on the case of a drive letter. `@braceml/express` takes a views folder whose name starts with two dots (`views/..sub/`) as inside the views directory.
- 251585d: Each package ships the BraceML AI reference as `dist/llms.txt`, so an AI coding agent that reads `node_modules` finds it.
- Updated dependencies [fd5eced]
- Updated dependencies [151b55d]
- Updated dependencies [fd5eced]
- Updated dependencies [151b55d]
- Updated dependencies [f3fa3a0]
- Updated dependencies [e54c48d]
- Updated dependencies [5008361]
- Updated dependencies [7daacba]
- Updated dependencies [251585d]
- Updated dependencies [b111341]
  - @braceml/html@0.9.0

## 0.8.1

### Patch Changes

- @braceml/html@0.8.1

## 0.8.0

### Minor Changes

- bcba76c: express: render data can't choose the component directories. `settings` in the data is never read: the directories come from Express's View, so a visitor's object passed to `res.render` can't make the engine load components from another directory, and the renderer cache is keyed by those directories. A direct call of the engine, or a wrapper that doesn't keep `this`, no longer reads `settings: { views }`; pass `components` to `braceml()`.
- c489df6: Full Markdown in `md` texts with the new `@braceml/markdown` package: pass `markdown: markdown()` to a compiler,
  preprocessor or Vite plugin, or `--markdown` to the CLI. Multi-line `md'''` and `` md` `` texts become headings,
  lists, tables and code blocks at compile time. The react target now keeps the line breaks of text with entities
  inside `pre`, and a line starting with a code fence no longer ends an `` md` `` text.
- e044528: All packages: Node 20 or newer is required (`engines.node` is `>=20`); Node 18 reached its end of life.
- 8c077f9: A `strict` option for the server renderer: reading a name that is in neither the data nor the globals throws.

### Patch Changes

- a51936c: express: the engine returned by `braceml()` takes `options: object`, so it type-checks as an argument of `app.engine()`.
- e0132bc: html, express: a template reads only own properties of its data, globals and spread objects, so `{constructor}` and inherited keys print nothing; a view reached through a link out of the views directory is refused; the Express engine finds components in the views directory when `views` is not set.
- faaba9f: Every entry loads with `require`.
- Updated dependencies [7b400e4]
- Updated dependencies [ce5537a]
- Updated dependencies [8a77435]
- Updated dependencies [c489df6]
- Updated dependencies [fc2268c]
- Updated dependencies [0db4b8b]
- Updated dependencies [f772f18]
- Updated dependencies [65d0fc7]
- Updated dependencies [9b96e04]
- Updated dependencies [d18e02f]
- Updated dependencies [bbabc4b]
- Updated dependencies [f187fd0]
- Updated dependencies [e0132bc]
- Updated dependencies [f622a72]
- Updated dependencies [fdaeee3]
- Updated dependencies [ce43a2d]
- Updated dependencies [29ac81b]
- Updated dependencies [e044528]
- Updated dependencies [43fa2ab]
- Updated dependencies [494ce08]
- Updated dependencies [faaba9f]
- Updated dependencies [feb625a]
- Updated dependencies [8c077f9]
  - @braceml/html@0.8.0

## 0.7.0

### Patch Changes

- Updated dependencies [da01f76]
- Updated dependencies [b6415fb]
- Updated dependencies [87ccd94]
  - @braceml/html@0.7.0

## 0.6.0

### Patch Changes

- Updated dependencies [34ee30e]
  - @braceml/html@0.6.0

## 0.5.0

### Minor Changes

- 75b61f1: Add server rendering. `createRenderer({ views, components, globals, cache })` from `@braceml/html/node` renders `.braceml` views by name, with the components they use, keeps them compiled, and outside production compiles a view again when it or one of its components changes. `@braceml/express` is an Express view engine (`app.engine('braceml', braceml())`), which NestJS uses on its default platform. `@braceml/eleventy` is an Eleventy 3 plugin for `.braceml` pages and layouts, with components from `_includes`. Render functions take a second argument, `globals`: names that the template and every component it uses can read, unless data or attributes override them.

### Patch Changes

- Updated dependencies [3892655]
- Updated dependencies [ace4a9e]
- Updated dependencies [d1fe36a]
- Updated dependencies [3892655]
- Updated dependencies [a553398]
- Updated dependencies [75b61f1]
- Updated dependencies [3892655]
- Updated dependencies [3892655]
- Updated dependencies [f687802]
  - @braceml/html@0.5.0
