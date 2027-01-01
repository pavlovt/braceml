# @braceml/html

## 0.9.0

### Minor Changes

- 151b55d: Audit 12-20 WP11: the server renderer reads the names in a destructuring default or computed key of an `each` or `then` pattern, and is async when such a default awaits; a quoted `class:on="{flag}"` or `style:color="{c}"` keeps the value of the expression, so `false` drops it; the children of a component print as those of an element do, with no space added before `!` in `Card { 'Hello ' strong 'world' '!' }`; a bare `Card class` gives the component `class` as `true`; `@const x = $derived(…)` and `$state(…)` work in a preview; the errors of `$$component`, `$$render` and a dynamic void element name the file and line; a hyphen in the name of a component that is read from the data (`My-Card`) is an error at the element, not a subtraction or a `SyntaxError`, and the key of an `each` block is checked for syntax (both new errors on input that compiled before). `compileHtmlCheck` keeps the declared props and `children` when `...rest` has a type, keeps the type of an awaited value, reports the mistake in the default of a typed prop once, reports a type named like its prop (`@props Item as Item`) at the type, checks the key of an `each`, and imports a component by a path that doesn't depend on the case of a drive letter. `@braceml/express` takes a views folder whose name starts with two dots (`views/..sub/`) as inside the views directory.
- fd5eced: `componentResolver` refuses a component file that is a link to a file outside its directory, and a name that holds a path, and reads the file whose real path it checked; its errors point at the component's tag in the template that uses it, as a `BraceMLError` with the file and line. `render` says a directory is "View not found" instead of throwing `EISDIR`.
- f3fa3a0: A block body whose children mix text with other nodes prints the whole body on one line, nested elements included, as the children of such an element are, so the page has exactly the spaces inside the quotes (the react target already did). Before, `if a { 'x' b 'y' }` showed `x y` in Svelte, Vue, Angular and server views, and `if a { 'x' div { b '1' i '2' } }` printed the `div` with a space before it in Svelte and the html target. `braceml migrate` converts a Svelte or Vue block with text right next to an element (`{#if a}<Icon />OK{/if}`, `{{ t }}<br>` in `<template v-for>`), keeps the spaces at the edge of a Vue or Angular block body in a line with text (`<template v-if="b"> · </template>` is `' · '`), and no longer takes a no-break space for whitespace.
- b111341: `@props` takes types (`title as string`), checked by `braceml check` in server projects; a line that ends with a comma continues the list.

### Patch Changes

- fd5eced: With `strict`, a key of the data that starts with `$$`, or is named `arguments` or `eval`, is no longer read by the compiled code, so JSON data can't print unescaped markup or break a render. The compiled code no longer reads `Object`, `Error` or `console` by name, so a data key of that name can't replace them, and `@props Object` no longer crashes. `undefined`, `NaN` and `Infinity` can no longer be replaced by data, with or without `strict`. A `class` value that holds itself or is nested more than 1000 arrays deep is an error with the file and line, not a stack overflow; an array literal as deep as a template can hold (200) prints as before.
- 151b55d: In an `md` text, the private-use characters U+E000 to U+E003 written in the text, such as the glyphs of an icon font, are printed as written: before, U+E002 and U+E003 became `&#123;` and `&#125;`, and U+E000, digits and U+E001 were read as an expression, which printed the value of another expression. The same holds with the `markdown()` option of `@braceml/markdown`, which hides the braces of code as two characters the text doesn't hold (`markdownCodeMarks`). The inline Markdown nests at most 200 levels of elements, those of the template around the text included; past that the text is kept as written. A template that writes the characters `\0` or `\x01` itself keeps them when the output is tracked for a source map (the Svelte preprocessor, the Vite plugins, `braceml check`): a mark holds a random key, and `leadingMark` reads one.
- e54c48d: An expression whose brackets nest more than 500 levels is a compile error with its place, on every Node version and platform. `braceml check` no longer stops with `ENOTDIR` on Linux and macOS when a file became a folder, and copies a file again when its copy has the same size and time. parse5 is 8.1.1, which fixes a denial of service.
- 5008361: An empty `class=""` on a component is kept (`class: ''` in Svelte, Astro, Vue and the html renderer, `className=""` in React), so the component receives the prop, which differs from none when it gives `class` a default. On an element it is still dropped. `braceml migrate`'s check tells a component with an empty class from one without.
- 7daacba: Parser and printer errors name the BraceML fix for what other languages write: `<div>` and `<!-- -->` (no angle-bracket tags, a comment is `/* */`), Svelte blocks (`{#if x}`, `{:else}`, `{@render f()}`), `for`, `elif` and `render` as a tag, `img {src}` and other void elements, `p 'a' + b`, `p= name`, and text on the line of a void element (`input ' Name'`: put it on its own line). `voidChildrenError` is new in core.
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

- ce5537a: A comment that holds `-->` or `--!>` can't end early any more: it is printed as `--&gt;` and `--!&gt;`. Core exports `commentText` for the printers.
- 8a77435: html: `svelte:element this={tag}` refuses `script` and `style` (any case) with an error at the element; write those elements by name.
- c489df6: Full Markdown in `md` texts with the new `@braceml/markdown` package: pass `markdown: markdown()` to a compiler,
  preprocessor or Vite plugin, or `--markdown` to the CLI. Multi-line `md'''` and `` md` `` texts become headings,
  lists, tables and code blocks at compile time. The react target now keeps the line breaks of text with entities
  inside `pre`, and a line starting with a code fence no longer ends an `` md` `` text.
- f772f18: html: a component with no source, named like a global of JavaScript (`Date`, `String`), is "not defined" instead of calling that global; data and the renderer's `globals` still provide components.
- 9b96e04: html: `each` over a value that is not a list (a number, a plain object, a boolean or a function) is an error with the template line and column. It printed the `else` part before.
- 29ac81b: html, cli: a renderer without cache and `braceml preview` record the component files that were missing, and notice when one is written. New `probedComponentFiles` in `@braceml/html/node`.
- e044528: All packages: Node 20 or newer is required (`engines.node` is `>=20`); Node 18 reached its end of life.
- 43fa2ab: `braceml preview` makes up sample data for the names a template reads that no data gives, from what the template does with them, and `--write-data` writes it to `Name.preview.json` to edit. Names still missing are placeholders that behave like data.
- 8c077f9: A `strict` option for the server renderer: reading a name that is in neither the data nor the globals throws.

### Patch Changes

- 7b400e4: html: a double quote inside the `{…}` of a quoted `class` value is escaped as `&quot;`, so it no longer ends the attribute.
- fc2268c: html: `createRenderer` with `cache: true` keeps one compiled view per file, not one per spelling of its name on a case-insensitive file system.
- 0db4b8b: html: an expression ending in a `//` comment, a name used twice in `each`, a snippet's default value that reads a name, and an `@const` without a value are compiled or reported correctly.
- 65d0fc7: html: a deeply nested array in an expression is a BraceML error at the element, not a RangeError.
- d18e02f: html: in render functions, `style:x|important` prints `!important`, and a component with a selector class and no spread gets `class` after its other props again.
- bbabc4b: html: `compileHtmlFunction` writes an `else if` chain or a `switch` as a labeled block of `if`s, so 1,500 or more branches no longer end in a `RangeError`.
- f187fd0: html: `@props` names and `children` are read from own properties only; a missing view under a views directory that is a link says "View not found"; a view named `..x` is no longer refused as outside the views directory.
- e0132bc: html, express: a template reads only own properties of its data, globals and spread objects, so `{constructor}` and inherited keys print nothing; a view reached through a link out of the views directory is refused; the Express engine finds components in the views directory when `views` is not set.
- f622a72: html: a snippet with a comma in a parameter type, such as `Map<string, number>`, can be previewed.
- fdaeee3: A render function is no longer async because `await` appears in a string, a comment or a property name.
- ce43a2d: `{expr}` in a text or a quoted value is split with the parser's scanner, so `{/}/.test(s)}` and `{a /* } */}` are no longer cut at the inner `}`. The names a template reads are found with the same scanner, so a regex literal with a quote, as in `title={/'/.test(who)}`, no longer hides the names after it ("who is not defined").
- 494ce08: `braceml preview` reads the types in a snippet's parameters, and says to add sample data when a template reads props the preview doesn't have.
- faaba9f: Every entry loads with `require`.
- feb625a: html: in render functions, a `class` written after a spread wins over the spread's even with selector classes, `class:` and `style:` directives are added to a spread's `class` and `style`, as in Svelte, and a component's `class` is passed where it is written, so a later spread replaces it.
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
