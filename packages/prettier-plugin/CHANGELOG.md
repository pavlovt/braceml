# @braceml/prettier-plugin

## 0.8.0

### Patch Changes

- 170d364: The formatter leaves each `//` comment of a `tag(` … `)` group where it was.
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

- Updated dependencies [f2066b3]
- Updated dependencies [15b4488]
- Updated dependencies [b6415fb]
- Updated dependencies [87ccd94]
  - @braceml/core@0.7.0

## 0.6.0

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

- 49de610: Format the templates in `.svelte`, `.astro`, `.jsx` and `.tsx` files. The plugin wraps `prettier-plugin-svelte` and `prettier-plugin-astro` (optional peer dependencies; list `@braceml/prettier-plugin` after them) and Prettier's `babel`, `babel-ts` and `typescript` parsers. A template in a `.vue` file is now indented under `<template>`, as `braceml fmt` indents it.
- 49de610: Sort Tailwind classes in BraceML when `prettier-plugin-tailwindcss` is in the Prettier config: selector classes, `class="…"` and the string literals in `class={…}`. `format()` takes a `sortClasses` option that does the sorting.

### Patch Changes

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

## 0.4.0

### Patch Changes

- @braceml/core@0.4.0

## 0.3.0

### Minor Changes

- 6e5f91f: Add a formatter (`braceml fmt`), an HTML converter (`braceml convert`), a Prettier plugin and source maps for the Svelte preprocessor and the React Vite plugin. The language server now works in `.jsx` and `.tsx` templates and can format documents. Multi-line text in `pre` and `textarea` no longer gains indentation.

### Patch Changes

- Updated dependencies [6e5f91f]
  - @braceml/core@0.3.0
