# @braceml/angular

## 0.8.0

### Minor Changes

- c489df6: Full Markdown in `md` texts with the new `@braceml/markdown` package: pass `markdown: markdown()` to a compiler,
  preprocessor or Vite plugin, or `--markdown` to the CLI. Multi-line `md'''` and `` md` `` texts become headings,
  lists, tables and code blocks at compile time. The react target now keeps the line breaks of text with entities
  inside `pre`, and a line starting with a code fence no longer ends an `` md` `` text.

### Patch Changes

- faaba9f: Every entry loads with `require`.
- Updated dependencies [e0f17f2]
- Updated dependencies [c489df6]
- Updated dependencies [170d364]
- Updated dependencies [a931da5]
- Updated dependencies [e72e28c]
- Updated dependencies [71fa8d0]
- Updated dependencies [faaba9f]
- Updated dependencies [b15e633]
  - @braceml/core@0.8.0

## 0.7.0

### Minor Changes

- f2066b3: `defer` blocks, with `placeholder`, `loading` and `error` branches, for the angular target.

### Patch Changes

- Updated dependencies [f2066b3]
- Updated dependencies [15b4488]
- Updated dependencies [b6415fb]
- Updated dependencies [87ccd94]
  - @braceml/core@0.7.0

## 0.6.0

### Minor Changes

- e1801b7: `key x { }` prints a loop over one item, `@for ($key of [x]; track $key) { }`, which recreates its content when `x` changes, instead of an error.

### Patch Changes

- Updated dependencies [fae71bb]
- Updated dependencies [db66de4]
- Updated dependencies [46c8bb2]
- Updated dependencies [46cae73]
- Updated dependencies [de9679a]
- Updated dependencies [b306d55]
- Updated dependencies [3aac202]
- Updated dependencies [1ed7b91]
  - @braceml/core@0.6.0

## 0.5.0

### Minor Changes

- 861ff83: Add an Angular target. `@braceml/angular` exports `compileAngular(source)`, which prints Angular 17+ templates: `if`, `each` and `switch` become `@if`, `@for` and `@switch`, `@const` becomes `@let`, snippets become `ng-template`s rendered with `ngTemplateOutlet`, `@render children()` becomes `<ng-content />`, and `x={e}` becomes `[x]="e"`. Literal `{`, `}` and `@` in text are escaped, and i18n ICU messages (`{count, plural, …}`, `select`, `selectordinal`) are printed as they are. Angular's own `(event)`, `[prop]` and `#ref` syntax passes through, and Svelte-only features are errors that suggest the Angular form. In the CLI, `-t angular` compiles one file and `braceml build <dir> -t angular [--watch]` writes `x.component.html` next to each `x.component.braceml`.
- 4b6fbd7: `braceml check` type-checks Vue projects with their own `vue-tsc` and Angular projects with `ngc`, and reports each error at its line and column in the BraceML source. `compileAngularWithMap` from `@braceml/angular` returns a template with its source map, `transformVue` returns segments, and the vue and angular source maps point at columns.
- 3b16b0d: Object patterns in `each` (`each items as { id, name } (id)`), `each` over an array-like in braces (`each { length: 3 }, i`) and generic snippets (`snippet row<T>(item: T)`). The react target prints `Array.from` for an `each` without `as` and `<T,>` for a generic snippet.

### Patch Changes

- 85361b7: Quotes inside a `{…}` in text or a quoted attribute value no longer end the string: `p '{ok ? 'yes' : 'no'}'`. `Tabs.Root` is a member component instead of `Tabs` with the class `Root`. The svelte target prints `class={expr}` as written instead of escaping its `"` to `&quot;`, which also lets Svelte apply object and array classes.
- Updated dependencies [0d07d06]
- Updated dependencies [f8752b5]
- Updated dependencies [8d3221e]
- Updated dependencies [4b6fbd7]
- Updated dependencies [2542cf0]
- Updated dependencies [3892655]
- Updated dependencies [3b16b0d]
- Updated dependencies [5619d76]
- Updated dependencies [d947510]
- Updated dependencies [3892655]
- Updated dependencies [861ff83]
- Updated dependencies [3892655]
- Updated dependencies [49de610]
- Updated dependencies [85361b7]
- Updated dependencies [a553398]
- Updated dependencies [f0b7d21]
- Updated dependencies [8f0e6fe]
- Updated dependencies [827be6a]
- Updated dependencies [3892655]
- Updated dependencies [2542cf0]
- Updated dependencies [3892655]
- Updated dependencies [827be6a]
- Updated dependencies [f687802]
- Updated dependencies [861ff83]
  - @braceml/core@0.5.0
