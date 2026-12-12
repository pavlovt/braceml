# @braceml/language-server

## 0.8.0

### Minor Changes

- 71fa8d0: `@preview { … }`: sample data in a template, which `braceml preview` renders when there is no data file.

### Patch Changes

- faaba9f: Every entry loads with `require`.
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
  - @braceml/astro@0.8.0
  - @braceml/react@0.8.0
  - @braceml/core@0.8.0
  - @braceml/vue@0.8.0

## 0.7.0

### Minor Changes

- f2066b3: `defer` blocks, with `placeholder`, `loading` and `error` branches, for the angular target.
- b6415fb: `@props` declares what a component file takes in the html target and server rendering.

### Patch Changes

- Updated dependencies [c7058e4]
- Updated dependencies [f2066b3]
- Updated dependencies [15b4488]
- Updated dependencies [b6415fb]
- Updated dependencies [87ccd94]
- Updated dependencies [153160a]
  - @braceml/react@0.7.0
  - @braceml/core@0.7.0
  - @braceml/astro@0.7.0
  - @braceml/vue@0.7.0

## 0.6.0

### Minor Changes

- fae71bb: Backtick text: `` `…` `` is a third quote form that needs no escape for either other quote, and a backtick at the end of a line opens a multi-line text like `'''`. `${x}` is an error that suggests `{x}`. The formatter reads a JSX template without its backtick escapes and writes them back.

### Patch Changes

- b63f0b7: Comments inside an {expression} are skipped when finding the cursor's context, so an apostrophe in one no longer reads as an unterminated string.
- Updated dependencies [fae71bb]
- Updated dependencies [db66de4]
- Updated dependencies [46c8bb2]
- Updated dependencies [46cae73]
- Updated dependencies [de9679a]
- Updated dependencies [b306d55]
- Updated dependencies [3aac202]
- Updated dependencies [1ed7b91]
- Updated dependencies [a30deef]
- Updated dependencies [b2a9cbd]
  - @braceml/core@0.6.0
  - @braceml/react@0.6.0
  - @braceml/vue@0.6.0
  - @braceml/astro@0.6.0

## 0.5.0

### Minor Changes

- 0d07d06: `.astro` files: `braceml fmt` formats their `<template lang="braceml">` blocks, the language server checks them with the astro rules, and `braceml file.braceml -t astro` compiles one file.
- f8752b5: Svelte's attribute shorthand inside a group: `img({src} {alt})` is `img(src={src} alt={alt})`. The svelte target prints `{src}`.
- 3892655: Add `doctype`: `doctype html` prints `<!DOCTYPE html>` in the html target, so a whole page can be written in BraceML. The svelte and react targets report it as an error. The HTML converter now writes `doctype html` instead of a quoted `'<!doctype html>'` string, and the language server completes and explains it.
- 5619d76: The language server reports every syntax error in a template, not only the first. `parse(source, { errors })` collects errors in the given array instead of throwing the first one: after an error the parser skips the broken node, with its children when its line opens a block, and goes on at the next line, returning the nodes it could read. Target errors are still reported once the syntax is valid.
- d947510: `generatedPosition` maps a BraceML offset to the compiled file, for the VS Code extension's completion and hover inside expressions. The language server asks for completion after `.` too.
- 49de610: Go to definition and find references for snippets, `@const` names and components, rename for snippets and `@const` names, document symbols, folding ranges, and quick fixes for the common mistakes: quote `p {x}`, turn `img {src}` into `img src={src}` or `img({src})`, and move text that follows a void element onto its own line.
- f0b7d21: Support Svelte attachments: `div {@attach tooltip(text)}` in an element head, several per element and inside `tag(` … `)`. The html and react targets report them as Svelte-only. The language server offers `{@attach}` as an attribute.
- 3892655: Add `switch`: `switch status { case 'a', 'b' { } default { } }` renders the first case whose value equals the subject. The svelte target prints an `{#if}` chain, the react target a conditional expression, and html render functions support it too. `switch {` and `switch(` … `)` are still SVG's `<switch>` element. The language server completes and explains `switch`, `case` and `default`.
- 827be6a: An attribute name may appear only once on an element, as in XML. A repeat is an error at its second occurrence in every target, and the language server marks it. `#id` counts as an `id` attribute, selector classes still merge with one `class` attribute, and `on:` and `use:` directives may repeat because Svelte runs each one. Spreads and attachments are not counted.
- 861ff83: Add a Vue target. `@braceml/vue` exports `compileVue(source)`, which prints Vue 3 templates: `if` and `each` become `v-if`/`v-else` and `v-for` on the branch's element or on a `<template>`, `x={e}` becomes `:x="e"`, `onclick` becomes `@click`, `bind:value` becomes `v-model`, `class:` and `style:` merge into `:class` and `:style`, and snippets passed to a component become named slots rendered with `<slot>`. `@braceml/vue/vite` compiles `<template lang="braceml">` in `.vue` files before the Vue plugin, with source maps and hot reload. `component` is a known tag, so `component :is="view"` needs no `allowUnknownTags`. `fileKind` and `findTemplates` know `.vue` files, so `braceml fmt` and the language server work in them; the language server checks them against the Vue rules. `-t vue` compiles one file in the CLI.

### Patch Changes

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
  - @braceml/astro@0.5.0
  - @braceml/react@0.5.0
  - @braceml/core@0.5.0
  - @braceml/vue@0.5.0

## 0.4.0

### Patch Changes

- @braceml/core@0.4.0
  - @braceml/react@0.4.0

## 0.3.0

### Minor Changes

- 6e5f91f: Add a formatter (`braceml fmt`), an HTML converter (`braceml convert`), a Prettier plugin and source maps for the Svelte preprocessor and the React Vite plugin. The language server now works in `.jsx` and `.tsx` templates and can format documents. Multi-line text in `pre` and `textarea` no longer gains indentation.

### Patch Changes

- Updated dependencies [f74fa82]
- Updated dependencies [6e5f91f]
  - @braceml/react@0.3.0
  - @braceml/core@0.3.0

## 0.2.0

### Minor Changes

- 0bb847b: Add a language server with diagnostics, completion and hover. `BraceMLError` now has a `reason` property that holds the message without the position and code frame.

### Patch Changes

- Updated dependencies [0bb847b]
  - @braceml/core@0.2.0
