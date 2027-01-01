# @braceml/svelte

## 0.9.0

### Minor Changes

- f3fa3a0: A block body whose children mix text with other nodes prints the whole body on one line, nested elements included, as the children of such an element are, so the page has exactly the spaces inside the quotes (the react target already did). Before, `if a { 'x' b 'y' }` showed `x y` in Svelte, Vue, Angular and server views, and `if a { 'x' div { b '1' i '2' } }` printed the `div` with a space before it in Svelte and the html target. `braceml migrate` converts a Svelte or Vue block with text right next to an element (`{#if a}<Icon />OK{/if}`, `{{ t }}<br>` in `<template v-for>`), keeps the spaces at the edge of a Vue or Angular block body in a line with text (`<template v-if="b"> · </template>` is `' · '`), and no longer takes a no-break space for whitespace.
- fd7be2b: A file with several errors reports all of them in one run. `braceml <file>`, `braceml build` and `braceml fmt` print every error the parser finds, each with its file, line, column and code frame, 20 at most and then a count of the rest; the exit code is unchanged. The printer still stops at its first error. The Vite plugins of svelte, vue, react and astro throw the first error with the others added to its message as `line:col message` lines. New in `@braceml/core`: `parseAll`, which does this, `withOthers` and `MAX_ERRORS`; a `BraceMLError` has an `others` list.
- f3a24dc: `lint(ast, source, { target })` and `diagnose(source, { print, target, allowUnknownTags, filename })` in `@braceml/core`, with `formatDiagnostic`, move the editor's warnings out of the language server, which now calls them. Four warnings are new: a capitalised word that is read as an attribute (`p Hello world`: "Text must be quoted"), a valueless attribute right after an unquoted value (`title=My page`) unless it is an HTML boolean attribute, a filter written with a single `|` (`{body | truncate(10)}`; not on the angular target), and `className` or `htmlFor` on a lower-case element on every target but react. `braceml <file>`, `braceml build` and `braceml check` print the warnings of a template that compiles to stderr with file, line, column and a code frame, and the exit code stays 0. The Vite plugins of svelte (a preprocessor: `console.warn`), vue, react and astro (`this.warn`) report them, and `compileSvelteFile`, `transformVue`, `transformAstro`, `transformBraceML` and `compileJsx` take a `warn` option.
- 9f9af19: `@braceml/svelte/eslint` is an ESLint processor for `.svelte` files with BraceML blocks: ESLint lints a copy with the blocks compiled, and each message is moved back to its place in the BraceML source.

### Patch Changes

- fd5eced: svelte: a space a template ends with is kept when markup follows on the same line (`'Hello '</template><strong>`). `@braceml/svelte/eslint`: the processor forgets a file's earlier run, reports each BraceML syntax error with its reason, keeps a message on its source line, maps the end of the file, reports the template's lint warnings as warnings of the rule `braceml/lint`, and hands ESLint the copy under the file's own name. core: `joinWithMap` keeps a source-map segment for an indented first line, for text after `</template>` on the same line, and for the end of the file; `originalOffset` takes the source to stay on a line.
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
- Updated dependencies [b111341]
  - @braceml/core@0.9.0

## 0.8.1

### Patch Changes

- @braceml/core@0.8.1

## 0.8.0

### Minor Changes

- c489df6: Full Markdown in `md` texts with the new `@braceml/markdown` package: pass `markdown: markdown()` to a compiler,
  preprocessor or Vite plugin, or `--markdown` to the CLI. Multi-line `md'''` and `` md` `` texts become headings,
  lists, tables and code blocks at compile time. The react target now keeps the line breaks of text with entities
  inside `pre`, and a line starting with a code fence no longer ends an `` md` `` text.
- e044528: All packages: Node 20 or newer is required (`engines.node` is `>=20`); Node 18 reached its end of life.

### Patch Changes

- 4f845d4: svelte: a backslash in a selector class is escaped in the `class={[…]}` array printed with a `class={…}` attribute.
- 48b8eae: svelte: an expression in a quoted `class` value is mapped to its own column in the source map.
- faaba9f: Every entry loads with `require`.
- bf126b8: A `.svelte` file's templates are found with core's `findTemplates`: a `</template>` in an expression, a comment or an `@html` string doesn't end a block (in a text it doesn't either, but Svelte and Vue then reject the `</template>` in the page: write `&lt;/template>`), and a block inside an HTML comment, a `<script>` or a `<style>` is left as written. Behaviour change: a `<template lang="braceml">` that begins a line and has no `</template>` is now a BraceML error at the opening tag, where it used to reach Svelte as markup.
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

### Patch Changes

- 5f537cb: Document the setup for SvelteKit 3, where `preprocess` goes to the `sveltekit()` plugin in `vite.config`.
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

- f8752b5: Svelte's attribute shorthand inside a group: `img({src} {alt})` is `img(src={src} alt={alt})`. The svelte target prints `{src}`.
- 8d3221e: `braceml check` type-checks a Svelte or SvelteKit project: it runs the project's `svelte-check` on a copy with each `<template lang="braceml">` block compiled, and reports every diagnostic at its line and column in the BraceML source. `--watch` checks again on change. `compileSvelteFile` from `@braceml/svelte` and `originalOffset` from `@braceml/core` map compiled positions back to the source, and the svelte target's source maps now carry columns.
- f0b7d21: Support Svelte attachments: `div {@attach tooltip(text)}` in an element head, several per element and inside `tag(` … `)`. The html and react targets report them as Svelte-only. The language server offers `{@attach}` as an attribute.
- 827be6a: The svelte target self-closes elements without children inside `svg`, so `path d="M0 0"` prints `<path d="M0 0" />` instead of `<path d="M0 0"></path>`. Inside `foreignObject` the content is HTML, and empty elements keep their closing tag.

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

## 0.2.0

### Patch Changes

- Updated dependencies [0bb847b]
  - @braceml/core@0.2.0

## 0.1.0

The first version, not published to npm.

### Minor Changes

- 930a016: The Svelte 5 target: `compileSvelte(source)` and a preprocessor for `svelte.config.js` that compiles `<template lang="braceml">` blocks.
