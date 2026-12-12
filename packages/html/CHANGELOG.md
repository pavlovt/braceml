# @braceml/html

## 0.8.0

### Minor Changes

- c489df6: Full Markdown in `md` texts with the new `@braceml/markdown` package: pass `markdown: markdown()` to a compiler,
  preprocessor or Vite plugin, or `--markdown` to the CLI. Multi-line `md'''` and `` md` `` texts become headings,
  lists, tables and code blocks at compile time. The react target now keeps the line breaks of text with entities
  inside `pre`, and a line starting with a code fence no longer ends an `` md` `` text.
- 43fa2ab: `braceml preview` makes up sample data for the names a template reads that no data gives, from what the template does with them, and `--write-data` writes it to `Name.preview.json` to edit. Names still missing are placeholders that behave like data.
- 8c077f9: A `strict` option for the server renderer: reading a name that is in neither the data nor the globals throws.

### Patch Changes

- 494ce08: `braceml preview` reads the types in a snippet's parameters, and says to add sample data when a template reads props the preview doesn't have.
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

- da01f76: `braceml preview <file>` shows a template with sample data in a browser and reloads it on change. `@braceml/html` has a `preview` compile option for it, which leaves out handlers and directives.
- b6415fb: `@props` declares what a component file takes in the html target and server rendering.
- 87ccd94: **Breaking:** text in `script` and `style` is printed as it is: `{expr}` there is no longer an expression. To put a value in, use `@html` or a data attribute.

### Patch Changes

- Updated dependencies [f2066b3]
- Updated dependencies [15b4488]
- Updated dependencies [b6415fb]
- Updated dependencies [87ccd94]
  - @braceml/core@0.7.0

## 0.6.0

### Minor Changes

- 34ee30e: `svelte:element this={tag}` renders in the server renderer. The tag name is read from the data and checked when the page renders (letters, digits and hyphens), and a void element gets no closing tag.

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
- ace4a9e: Add components from files to the html target. `compileHtmlFile(path, { components })` from `@braceml/html/node` resolves an upper-case tag such as `Layout` to `Layout.braceml` in the given directories and compiles it into the same render function, with its attributes as data and its children as the `children` snippet. `compileHtmlFileModule` and `braceml page.braceml --module --components <dir>` bundle the components into one standalone module, and a `resolveComponent` option does the same for sources that aren't files. A page becomes async when a component it uses awaits.
- d1fe36a: Add render functions to the html target. `compileHtmlFunction(source)` returns `(data) => html`, and `compileHtmlModule(source)` returns it as a standalone ES module (`braceml page.braceml --module` in the CLI). Blocks, snippets, `@const`, `@html`, `await` and `{expressions}` work, with names read from the data and output HTML-escaped. Upper-case tags call components passed in the data.
- 3892655: Add no whitespace next to inline text. An element whose children mix text with other nodes is printed on one line in the html and svelte targets and in html render functions, so `p { 'Hello, ' strong 'world' '.' }` prints `<p>Hello, <strong>world</strong>.</p>` with no space before the period. The react target already worked this way.
- 75b61f1: Add server rendering. `createRenderer({ views, components, globals, cache })` from `@braceml/html/node` renders `.braceml` views by name, with the components they use, keeps them compiled, and outside production compiles a view again when it or one of its components changes. `@braceml/express` is an Express view engine (`app.engine('braceml', braceml())`), which NestJS uses on its default platform. `@braceml/eleventy` is an Eleventy 3 plugin for `.braceml` pages and layouts, with components from `_includes`. Render functions take a second argument, `globals`: names that the template and every component it uses can read, unless data or attributes override them.
- 3892655: Add `switch`: `switch status { case 'a', 'b' { } default { } }` renders the first case whose value equals the subject. The svelte target prints an `{#if}` chain, the react target a conditional expression, and html render functions support it too. `switch {` and `switch(` … `)` are still SVG's `<switch>` element. The language server completes and explains `switch`, `case` and `default`.
- 3892655: Add triple-quoted text: `'''…'''` and `"""…"""` need no escape for the quote, and across lines the indentation of the closing quotes is removed from every line, so code in `pre` can be indented with the template. The formatter re-indents these strings and the HTML converter writes multi-line `pre` content with them.

  Whitespace inside `pre` and `textarea` is no longer added to: the html and svelte targets print their subtree on one line, so `pre > code 'x'` prints `<pre><code>x</code></pre>`. The react target prints multi-line text inside them as a string, which keeps its line breaks.

### Patch Changes

- a553398: Fixes from a review of the whole repository:

  - html render functions: names in the data are read from the data even when JavaScript has a global of that name, and may use letters outside ASCII. Text in `pre` and `textarea` that goes through a component's children or a snippet is no longer indented. A spread skips keys that aren't attribute names and `on*` handlers, and a later attribute replaces an earlier one with the same name, as in Svelte. `@render` must call a snippet or function.
  - react and astro: `each … else` reads its collection once, and a `null` collection is empty. A static `style` is split only between declarations, so `url(data:…;base64,…)` is kept.
  - svelte: quotes in a quoted attribute value are escaped only outside its `{…}` expressions.
  - core: triple-quoted text in a file with Windows line endings doesn't keep a `\r` at the end of each line.
  - language-server: `doctype html` is allowed in a `.braceml` file. A JSX template is parsed once to check it.
  - cli: `braceml check` skips `build`, `dist` and `node_modules` only at the project root, reads a `tsconfig.json` with comments and trailing commas, and doesn't read or compile files again whose copy is up to date.

- f687802: A component named like a void element, such as `Input` or `Link`, can have children.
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

- 930a016: The HTML target: `compileHtml(source)`.
