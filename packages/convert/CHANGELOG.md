# @braceml/convert

## 0.7.0

### Patch Changes

- Updated dependencies [f2066b3]
- Updated dependencies [15b4488]
- Updated dependencies [b6415fb]
- Updated dependencies [87ccd94]
  - @braceml/core@0.7.0

## 0.6.0

### Minor Changes

- 46c8bb2: `@braceml/convert/svelte` exports `svelteToBraceml(source)`, which converts the markup of a .svelte file to a `<template lang="braceml">` block, and `sameSvelteMarkup(a, b)`, which compares two files' markup. `svelte` is an optional peer dependency. The formatter no longer adds spaces to a one-line children block inside an embedded template.
- 3aac202: Fixes from converting svelte.dev, chat-ui and Immich. Core: a `//` or `/* */` comment inside an `{expression}` no longer has its apostrophes read as a string, `then { default: Map } {` and `catch { message } {` take a destructuring pattern, the svelte target keeps a `class` that is written after a spread after it (it used to move before the spread, which changed which value won), and `marquee`, `center`, `font` and a few other obsolete tags are known. Convert: a special tag that Svelte wrote over several lines is joined into one line, sibling components are no longer put on one line, and the comparison ignores comment layout, an empty `class=""` and an empty pending part. Cli: `braceml migrate` says when a file is left because text sits right against an element, and names a lower-case component (`<data.component>`) a `{const x = $derived()}` declaration and `<enhanced:img>` (read by its plugin before preprocessing) as unsupported.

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

- 3892655: Add `doctype`: `doctype html` prints `<!DOCTYPE html>` in the html target, so a whole page can be written in BraceML. The svelte and react targets report it as an error. The HTML converter now writes `doctype html` instead of a quoted `'<!doctype html>'` string, and the language server completes and explains it.
- 3892655: Add triple-quoted text: `'''…'''` and `"""…"""` need no escape for the quote, and across lines the indentation of the closing quotes is removed from every line, so code in `pre` can be indented with the template. The formatter re-indents these strings and the HTML converter writes multi-line `pre` content with them.

  Whitespace inside `pre` and `textarea` is no longer added to: the html and svelte targets print their subtree on one line, so `pre > code 'x'` prints `<pre><code>x</code></pre>`. The react target prints multi-line text inside them as a string, which keeps its line breaks.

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
