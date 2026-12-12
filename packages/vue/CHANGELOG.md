# @braceml/vue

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

### Patch Changes

- 153160a: `{…}` in the text of a `v-pre` element is an error. Write `&#123;` and `&#125;` for braces.
- Updated dependencies [f2066b3]
- Updated dependencies [15b4488]
- Updated dependencies [b6415fb]
- Updated dependencies [87ccd94]
  - @braceml/core@0.7.0

## 0.6.0

### Minor Changes

- 1ed7b91: `braceml({ classes: true })` in the React, Vue and Astro Vite plugins writes the classes the templates use to `.braceml/classes.txt` when a build starts and when a template changes, for Tailwind's `@source`. `@braceml/core/node` exports `collectClasses`, `writeClasses` and `classListHooks`.

### Patch Changes

- b2a9cbd: The output of `each … else` type-checks: `vue-tsc` and `braceml check` no longer report "Property 'size' does not exist" for an array, or `length` for a Set or a Map.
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

- 4b6fbd7: `braceml check` type-checks Vue projects with their own `vue-tsc` and Angular projects with `ngc`, and reports each error at its line and column in the BraceML source. `compileAngularWithMap` from `@braceml/angular` returns a template with its source map, `transformVue` returns segments, and the vue and angular source maps point at columns.
- 3b16b0d: Object patterns in `each` (`each items as { id, name } (id)`), `each` over an array-like in braces (`each { length: 3 }, i`) and generic snippets (`snippet row<T>(item: T)`). The react target prints `Array.from` for an `each` without `as` and `<T,>` for a generic snippet.
- 861ff83: Add a Vue target. `@braceml/vue` exports `compileVue(source)`, which prints Vue 3 templates: `if` and `each` become `v-if`/`v-else` and `v-for` on the branch's element or on a `<template>`, `x={e}` becomes `:x="e"`, `onclick` becomes `@click`, `bind:value` becomes `v-model`, `class:` and `style:` merge into `:class` and `:style`, and snippets passed to a component become named slots rendered with `<slot>`. `@braceml/vue/vite` compiles `<template lang="braceml">` in `.vue` files before the Vue plugin, with source maps and hot reload. `component` is a known tag, so `component :is="view"` needs no `allowUnknownTags`. `fileKind` and `findTemplates` know `.vue` files, so `braceml fmt` and the language server work in them; the language server checks them against the Vue rules. `-t vue` compiles one file in the CLI.

### Patch Changes

- 49de610: `each` over a `Map`, a `Set` or another iterable works in the react and astro targets, which print `Array.from(xs, …)` instead of `xs.map(…)`. In the vue target, the `else` branch of an `each` over an iterable, an object or a number is no longer shown next to the items.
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
