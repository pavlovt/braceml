# @braceml/eleventy

## 0.8.0

### Minor Changes

- c489df6: Full Markdown in `md` texts with the new `@braceml/markdown` package: pass `markdown: markdown()` to a compiler,
  preprocessor or Vite plugin, or `--markdown` to the CLI. Multi-line `md'''` and `` md` `` texts become headings,
  lists, tables and code blocks at compile time. The react target now keeps the line breaks of text with entities
  inside `pre`, and a line starting with a code fence no longer ends an `` md` `` text.
- 8c077f9: A `strict` option for the server renderer: reading a name that is in neither the data nor the globals throws.

### Patch Changes

- faaba9f: Every entry loads with `require`.
- Updated dependencies [c489df6]
- Updated dependencies [43fa2ab]
- Updated dependencies [494ce08]
- Updated dependencies [faaba9f]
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
