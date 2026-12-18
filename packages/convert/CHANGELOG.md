# @braceml/convert

## 0.8.1

### Patch Changes

- @braceml/core@0.8.1

## 0.8.0

### Minor Changes

- fa73121: `braceml migrate` converts Angular projects, with `@braceml/convert/angular`.
- e72e28c: `braceml migrate` converts the JSX inside a tree that stays JSX, and the formatter indents a second template on a line.
- f15875b: `braceml migrate` converts Vue projects, with `@braceml/convert/vue`.
- e044528: All packages: Node 20 or newer is required (`engines.node` is `>=20`); Node 18 reached its end of life.
- efe99d6: `braceml migrate` converts React projects, with `@braceml/convert/react`. The React Vite plugin now keeps
  directives such as `'use client'` first.

### Patch Changes

- 3c40734: convert: a literal brace in HTML text or in a quoted attribute value is written as a character reference, so it stays text instead of becoming an expression.
- b4df67c: convert: whitespace inside `pre` and `textarea` is kept in nested elements, by `htmlToBraceml` (which no longer drops the elements inside `pre`), and compared exactly by the Svelte, Vue and Angular normalizers. The Vue converter reports an empty `:key` instead of crashing, and writes `<slot v-if>` and `<slot v-for>` as `@render`.
- c6402b3: `each` compiles to `[...(xs ?? [])].map(…)` in React, not `Array.from(xs ?? [], …)`. It still loops over every iterable, and TypeScript types the items of a union of arrays or an `any`, so `braceml check` no longer reports `unknown` for them. An array-like that isn't iterable has to be written `each { length: n }` or `each Array.from(x)`. `braceml migrate` reads the new form as the `.map` it came from.
- 7e6130a: `braceml migrate` leaves a tree with type arguments on a tag, `<List<T>>`, as JSX instead of dropping them.
- 031341a: `braceml migrate` keeps comments between attributes and above a branch as `//` lines.
- d0525b5: `braceml migrate` converts trees with `@ts-expect-error` or `@ts-ignore` inside an attribute value or a spread.
- ad27803: `braceml migrate` converts `??` and `||` with JSX after a name, and `Array.from` over JSX.
- 2ebb350: `braceml migrate` converts a tree with an `eslint-disable`, `oxlint-disable`, `biome-ignore` or `prettier-ignore` comment. A linter or a formatter doesn't read a template. The comment stays as a `//` line where the template has a place for it, and is dropped where it has none. `@ts-expect-error` and `@ts-ignore` keep a tree as JSX as before, since they change the type check.
- ec7e144: `braceml migrate` converts render props, as `snippet children`, and `.map` callbacks with `const` lines.
- e34fbba: `braceml migrate` writes template literals in attributes as quoted values, removes an unused `Fragment` import and
  says what keeps each expression as JSX.
- bd7249b: `braceml migrate` converts a `.map` over a list written with `as` or `satisfies`.
- 50583d9: Each text is one child of its element, so react-i18next's `Trans` numbers the children as written. `braceml
migrate` keeps the children of an element as they were.
- faaba9f: Every entry loads with `require`.
- b15e633: Type arguments on a component, `List<User> items={users}`, for the react target in `.tsx` files. `braceml migrate`
  writes them for `<List<User>>`.
- Updated dependencies [bbe9f02]
- Updated dependencies [0b412ce]
- Updated dependencies [7b400e4]
- Updated dependencies [4f845d4]
- Updated dependencies [48b8eae]
- Updated dependencies [ce5537a]
- Updated dependencies [af14883]
- Updated dependencies [e39258c]
- Updated dependencies [96f2f08]
- Updated dependencies [17c2450]
- Updated dependencies [bff7a78]
- Updated dependencies [e0f17f2]
- Updated dependencies [b07cab3]
- Updated dependencies [c489df6]
- Updated dependencies [170d364]
- Updated dependencies [a931da5]
- Updated dependencies [bfe2008]
- Updated dependencies [2fd2c31]
- Updated dependencies [c73a589]
- Updated dependencies [3bcfd1b]
- Updated dependencies [7669613]
- Updated dependencies [f27d853]
- Updated dependencies [110390f]
- Updated dependencies [e72e28c]
- Updated dependencies [4aeae8c]
- Updated dependencies [e044528]
- Updated dependencies [ca2124a]
- Updated dependencies [9a3f867]
- Updated dependencies [71fa8d0]
- Updated dependencies [faaba9f]
- Updated dependencies [ec1ffc3]
- Updated dependencies [f9cdbe9]
- Updated dependencies [4a4ebcb]
- Updated dependencies [67b04cc]
- Updated dependencies [b3ae867]
- Updated dependencies [8bacd8a]
- Updated dependencies [bff3500]
- Updated dependencies [2f12dc9]
- Updated dependencies [281dd02]
- Updated dependencies [715df48]
- Updated dependencies [65d0fc7]
- Updated dependencies [f7709ea]
- Updated dependencies [8a36751]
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
