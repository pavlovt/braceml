# @braceml/astro

## 0.8.0

### Minor Changes

- c489df6: Full Markdown in `md` texts with the new `@braceml/markdown` package: pass `markdown: markdown()` to a compiler,
  preprocessor or Vite plugin, or `--markdown` to the CLI. Multi-line `md'''` and `` md` `` texts become headings,
  lists, tables and code blocks at compile time. The react target now keeps the line breaks of text with entities
  inside `pre`, and a line starting with a code fence no longer ends an `` md` `` text.

### Patch Changes

- 01f5ce1: astro: nothing is added inside `pre` and `textarea`, so code blocks no longer show extra indentation and line breaks.
- faaba9f: Every entry loads with `require`.
- 73e2452: A `class` or `style` written after a spread stays after it, so it overrides the spread's own.
- Updated dependencies [01f5ce1]
- Updated dependencies [c6402b3]
- Updated dependencies [e0f17f2]
- Updated dependencies [c489df6]
- Updated dependencies [170d364]
- Updated dependencies [a931da5]
- Updated dependencies [e72e28c]
- Updated dependencies [71fa8d0]
- Updated dependencies [a74dbe7]
- Updated dependencies [875ad11]
- Updated dependencies [50583d9]
- Updated dependencies [faaba9f]
- Updated dependencies [efe99d6]
- Updated dependencies [d2df508]
- Updated dependencies [6e5809d]
- Updated dependencies [faaba9f]
- Updated dependencies [73e2452]
- Updated dependencies [b15e633]
  - @braceml/react@0.8.0
  - @braceml/core@0.8.0

## 0.7.0

### Minor Changes

- 87ccd94: **Breaking:** text in `script` and `style` is printed as it is: `{expr}` there is no longer an expression. To put a value in, use `@html` or a data attribute.

### Patch Changes

- 15b4488: Source maps of the react and astro targets point at the column of each expression, and the react plugin no longer shifts positions after an escaped backtick. `@braceml/core` exports `markCopy`.
- Updated dependencies [c7058e4]
- Updated dependencies [f2066b3]
- Updated dependencies [15b4488]
- Updated dependencies [b6415fb]
- Updated dependencies [87ccd94]
  - @braceml/react@0.7.0
  - @braceml/core@0.7.0

## 0.6.0

### Minor Changes

- 1ed7b91: `braceml({ classes: true })` in the React, Vue and Astro Vite plugins writes the classes the templates use to `.braceml/classes.txt` when a build starts and when a template changes, for Tailwind's `@source`. `@braceml/core/node` exports `collectClasses`, `writeClasses` and `classListHooks`.

### Patch Changes

- Updated dependencies [fae71bb]
- Updated dependencies [db66de4]
- Updated dependencies [46c8bb2]
- Updated dependencies [46cae73]
- Updated dependencies [de9679a]
- Updated dependencies [b306d55]
- Updated dependencies [3aac202]
- Updated dependencies [1ed7b91]
- Updated dependencies [a30deef]
  - @braceml/core@0.6.0
  - @braceml/react@0.6.0

## 0.5.0

### Minor Changes

- fef92c3: `@braceml/astro` compiles BraceML to the markup of `.astro` components with `compileAstro`, and its integration (`integrations: [braceml()]`) compiles `<template lang="braceml">` in `.astro` files; `@braceml/astro/vite` is the Vite plugin on its own. `@braceml/react/compiler` exports the JSX printer and its helpers, which the astro target extends.

### Patch Changes

- 49de610: `each` over a `Map`, a `Set` or another iterable works in the react and astro targets, which print `Array.from(xs, …)` instead of `xs.map(…)`. In the vue target, the `else` branch of an `each` over an iterable, an object or a number is no longer shown next to the items.
- a553398: Fixes from a review of the whole repository:

  - html render functions: names in the data are read from the data even when JavaScript has a global of that name, and may use letters outside ASCII. Text in `pre` and `textarea` that goes through a component's children or a snippet is no longer indented. A spread skips keys that aren't attribute names and `on*` handlers, and a later attribute replaces an earlier one with the same name, as in Svelte. `@render` must call a snippet or function.
  - react and astro: `each … else` reads its collection once, and a `null` collection is empty. A static `style` is split only between declarations, so `url(data:…;base64,…)` is kept.
  - svelte: quotes in a quoted attribute value are escaped only outside its `{…}` expressions.
  - core: triple-quoted text in a file with Windows line endings doesn't keep a `\r` at the end of each line.
  - language-server: `doctype html` is allowed in a `.braceml` file. A JSX template is parsed once to check it.
  - cli: `braceml check` skips `build`, `dist` and `node_modules` only at the project root, reads a `tsconfig.json` with comments and trailing commas, and doesn't read or compile files again whose copy is up to date.

- Updated dependencies [fef92c3]
- Updated dependencies [0d07d06]
- Updated dependencies [f8752b5]
- Updated dependencies [8d3221e]
- Updated dependencies [4b6fbd7]
- Updated dependencies [2542cf0]
- Updated dependencies [3892655]
- Updated dependencies [3b16b0d]
- Updated dependencies [49de610]
- Updated dependencies [5619d76]
- Updated dependencies [d947510]
- Updated dependencies [3892655]
- Updated dependencies [861ff83]
- Updated dependencies [3892655]
- Updated dependencies [49de610]
- Updated dependencies [85361b7]
- Updated dependencies [576467b]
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
  - @braceml/react@0.5.0
  - @braceml/core@0.5.0
