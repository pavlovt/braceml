# @braceml/astro

## 0.9.0

### Minor Changes

- fd5eced: react and astro: `class:name={a || b}` and `{a ?? b}` test the whole expression, an `if` or `else if` test that is a `?:` expression is read as one, a `style:` written before `style=` is kept next to a spread, and `style:` wins over `style=` wherever it is written. Astro's `await a ? b : c` awaits the whole expression. `@debug` is valid TypeScript (`{void console.log({ x })}`) and takes a member expression or a list. A generic snippet written `<T,>` no longer prints `<T,,>`. `svelte:element` keeps each `// @ts-expect-error` above its own attribute; one above `this={tag}` is an error. A component with `@const` and `snippet`s is printed inside the function that declares the `@const`s, so its snippets read them. `style` declarations are split with `skipBalanced`, so a template literal in `{…}` is read as one, and `each` tells `[a, b][i]` and `({ length: 3 })` from an array or object literal. Astro: a `class:list` written next to a spread or a `class:` directive is a part of the one `class:list` it prints, not a second one, and `@render` of a name that is a snippet only in another scope renders the slot. core: `@html` in a void element, such as `img { @html raw }`, is the void element error in the vue, angular, react and astro targets, as in html and svelte (it compiled to code that failed on the page); text next to an element at the root of a template is printed on one line, as it is inside an element; the markup printer skips a `@preview` node.
- fd7be2b: A file with several errors reports all of them in one run. `braceml <file>`, `braceml build` and `braceml fmt` print every error the parser finds, each with its file, line, column and code frame, 20 at most and then a count of the rest; the exit code is unchanged. The printer still stops at its first error. The Vite plugins of svelte, vue, react and astro throw the first error with the others added to its message as `line:col message` lines. New in `@braceml/core`: `parseAll`, which does this, `withOthers` and `MAX_ERRORS`; a `BraceMLError` has an `others` list.
- f3a24dc: `lint(ast, source, { target })` and `diagnose(source, { print, target, allowUnknownTags, filename })` in `@braceml/core`, with `formatDiagnostic`, move the editor's warnings out of the language server, which now calls them. Four warnings are new: a capitalised word that is read as an attribute (`p Hello world`: "Text must be quoted"), a valueless attribute right after an unquoted value (`title=My page`) unless it is an HTML boolean attribute, a filter written with a single `|` (`{body | truncate(10)}`; not on the angular target), and `className` or `htmlFor` on a lower-case element on every target but react. `braceml <file>`, `braceml build` and `braceml check` print the warnings of a template that compiles to stderr with file, line, column and a code frame, and the exit code stays 0. The Vite plugins of svelte (a preprocessor: `console.warn`), vue, react and astro (`this.warn`) report them, and `compileSvelteFile`, `transformVue`, `transformAstro`, `transformBraceML` and `compileJsx` take a `warn` option.

### Patch Changes

- 00af6bd: `compileAstro` can be imported in a browser without a bundler that removes unused code: the integration loads its Vite plugin, which needs `node:path`, when Astro sets it up, not when `@braceml/astro` is imported.
- 151b55d: Audit 12-20 R2 follow-up: core finds a `braceml` template after an apostrophe or a lone backtick in JSX text on the same line, and `positionAt` clamps a negative offset to column 1; astro merges the `class:` directives of a component with the class of its spread; the React Jest transform composes the source map of the transformer after it with BraceML's; the language server renames a shorthand key of a `@const` pattern as `{ a: b }`; `@braceml/markdown` is an optional peer dependency of the CLI.
- 5008361: An empty `class=""` on a component is kept (`class: ''` in Svelte, Astro, Vue and the html renderer, `className=""` in React), so the component receives the prop, which differs from none when it gives `class` a default. On an element it is still dropped. `braceml migrate`'s check tells a component with an empty class from one without.
- 251585d: Each package ships the BraceML AI reference as `dist/llms.txt`, so an AI coding agent that reads `node_modules` finds it.
- Updated dependencies [f91827f]
- Updated dependencies [f91827f]
- Updated dependencies [151b55d]
- Updated dependencies [fd5eced]
- Updated dependencies [fd5eced]
- Updated dependencies [fd5eced]
- Updated dependencies [fd5eced]
- Updated dependencies [fd5eced]
- Updated dependencies [fd5eced]
- Updated dependencies [fd5eced]
- Updated dependencies [fd5eced]
- Updated dependencies [151b55d]
- Updated dependencies [fd5eced]
- Updated dependencies [151b55d]
- Updated dependencies [f3fa3a0]
- Updated dependencies [7d08513]
- Updated dependencies [5008361]
- Updated dependencies [39c46a4]
- Updated dependencies [e6b497c]
- Updated dependencies [7daacba]
- Updated dependencies [fd7be2b]
- Updated dependencies [f3a24dc]
- Updated dependencies [7a091de]
- Updated dependencies [251585d]
- Updated dependencies [1c6a6f1]
- Updated dependencies [b111341]
  - @braceml/core@0.9.0
  - @braceml/react@0.9.0

## 0.8.1

### Patch Changes

- @braceml/core@0.8.1
  - @braceml/react@0.8.1

## 0.8.0

### Minor Changes

- 19b34d4: A `class` or `style` and a spread on an element are merged as in Svelte, not printed twice (Astro kept the first): the spread's own is taken out of it, and `class:` and `style:` directives are added to the result. A spread next to a directive must be a name or a member chain.
- ce5537a: A comment that holds `-->` or `--!>` can't end early any more: it is printed as `--&gt;` and `--!&gt;`. Core exports `commentText` for the printers.
- c489df6: Full Markdown in `md` texts with the new `@braceml/markdown` package: pass `markdown: markdown()` to a compiler,
  preprocessor or Vite plugin, or `--markdown` to the CLI. Multi-line `md'''` and `` md` `` texts become headings,
  lists, tables and code blocks at compile time. The react target now keeps the line breaks of text with entities
  inside `pre`, and a line starting with a code fence no longer ends an `` md` `` text.
- e044528: All packages: Node 20 or newer is required (`engines.node` is `>=20`); Node 18 reached its end of life.

### Patch Changes

- 67c8218: astro: `await` and `svelte:element` as the only child of `if`, `each` or a snippet print as a bare expression, not in braces of their own, and `@render header()` renders a slot when `header` is a snippet of a component.
- 01f5ce1: astro: nothing is added inside `pre` and `textarea`, so code blocks no longer show extra indentation and line breaks.
- 8bf4b1b: `class:name="{x}"` tests `x`, as in Svelte, instead of reading the name as a variable. Another quoted text is a string, which is true when it is not empty.
- 7701ca0: A name that is also an `Object.prototype` member (`constructor`, `toString`, `__proto__`) is looked up by its own property: the react target prints `p constructor="x"` as an attribute, a directive such as `constructor:x` gives the same error as any other unknown one in react, vue, angular and astro, and `braceml preview` makes up a value for a template that reads `toString`.
- faaba9f: Every entry loads with `require`.
- ec1ffc3: core: `singleQuote`. react, astro: a static class over several lines in a CRLF file printed a raw carriage return inside a JavaScript string.
- 06b2a96: In `@render row(row)`, a source map puts the argument at its own column, not at the slot's name.
- d811b9e: The astro printer maps an expression to where the parser read it, so a source map puts `value={value}`, `href="/users/{users}"`, `@html html`, an `else if` test, a `then` value, a `switch` case and a snippet's parameters at their own columns.
- 73e2452: A `class` or `style` written after a spread stays after it, so it overrides the spread's own.
- 089cd5c: An `.astro` file's templates are found with core's `findTemplates`: a `</template>` in an expression, a comment or an `@html` string doesn't end a block (in a text it doesn't either, but Svelte and Vue then reject the `</template>` in the page: write `&lt;/template>`), and a block inside an HTML comment, a `<script>`, a `<style>` or the frontmatter is left as written. Behaviour change: a `<template lang="braceml">` that begins a line and has no `</template>` is now a BraceML error at the opening tag, where it used to reach Astro as markup.
- 89d2147: The Vite plugins leave a file under `node_modules` alone also when its path has backslashes, and match only a folder named `node_modules`.
- Updated dependencies [01f5ce1]
- Updated dependencies [bbe9f02]
- Updated dependencies [0b412ce]
- Updated dependencies [8bf4b1b]
- Updated dependencies [7b400e4]
- Updated dependencies [4f845d4]
- Updated dependencies [48b8eae]
- Updated dependencies [ce5537a]
- Updated dependencies [af14883]
- Updated dependencies [e39258c]
- Updated dependencies [96f2f08]
- Updated dependencies [17c2450]
- Updated dependencies [c6402b3]
- Updated dependencies [bff7a78]
- Updated dependencies [e0f17f2]
- Updated dependencies [b07cab3]
- Updated dependencies [c489df6]
- Updated dependencies [170d364]
- Updated dependencies [a931da5]
- Updated dependencies [bfe2008]
- Updated dependencies [2fd2c31]
- Updated dependencies [bfed4cf]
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
- Updated dependencies [7701ca0]
- Updated dependencies [a74dbe7]
- Updated dependencies [875ad11]
- Updated dependencies [50583d9]
- Updated dependencies [d5f01cc]
- Updated dependencies [c73a589]
- Updated dependencies [1f81671]
- Updated dependencies [faaba9f]
- Updated dependencies [efe99d6]
- Updated dependencies [d2df508]
- Updated dependencies [4e7426e]
- Updated dependencies [6e5809d]
- Updated dependencies [faaba9f]
- Updated dependencies [ec1ffc3]
- Updated dependencies [f9cdbe9]
- Updated dependencies [4a4ebcb]
- Updated dependencies [67b04cc]
- Updated dependencies [b3ae867]
- Updated dependencies [8bacd8a]
- Updated dependencies [bff3500]
- Updated dependencies [d811b9e]
- Updated dependencies [73e2452]
- Updated dependencies [2f12dc9]
- Updated dependencies [281dd02]
- Updated dependencies [715df48]
- Updated dependencies [65d0fc7]
- Updated dependencies [f7709ea]
- Updated dependencies [0a1ce0b]
- Updated dependencies [8a36751]
- Updated dependencies [b15e633]
- Updated dependencies [89d2147]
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
