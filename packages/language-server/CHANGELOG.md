# @braceml/language-server

## 0.9.0

### Minor Changes

- b111341: `@props` takes types (`title as string`), checked by `braceml check` in server projects; a line that ends with a comma continues the list.

### Patch Changes

- 151b55d: Audit 12-20 R2 follow-up: core finds a `braceml` template after an apostrophe or a lone backtick in JSX text on the same line, and `positionAt` clamps a negative offset to column 1; astro merges the `class:` directives of a component with the class of its spread; the React Jest transform composes the source map of the transformer after it with BraceML's; the language server renames a shorthand key of a `@const` pattern as `{ a: b }`; `@braceml/markdown` is an optional peer dependency of the CLI.
- fd5eced: The language server reads a text with a quote inside `{…}` and the `)` that ends a group as the parser does, so completion and hover no longer stop working after `p '{name ?? "it's ok"}'` or `button(disabled)`; `doctype ` offers no attributes. Quick fixes are read from the line of the diagnostic inside its template, offered only where the result parses, and no longer touch a `.tsx` line outside the template or write `li(> p {name})`; a backtick text after a void element is moved too. Go-to-definition survives a `file:` URI that is not a path; an import with `as` or `type` no longer hijacks a component's definition; `@const` with a destructuring default or a type annotation, and renaming (which keeps an object key, and writes `{ name: other }` for a shorthand), follow the names correctly; folding no longer starts at an attribute of a chained element; `@render` completion offers generic and inline snippets. A request that throws is logged and answered with nothing.
- f3a24dc: `lint(ast, source, { target })` and `diagnose(source, { print, target, allowUnknownTags, filename })` in `@braceml/core`, with `formatDiagnostic`, move the editor's warnings out of the language server, which now calls them. Four warnings are new: a capitalised word that is read as an attribute (`p Hello world`: "Text must be quoted"), a valueless attribute right after an unquoted value (`title=My page`) unless it is an HTML boolean attribute, a filter written with a single `|` (`{body | truncate(10)}`; not on the angular target), and `className` or `htmlFor` on a lower-case element on every target but react. `braceml <file>`, `braceml build` and `braceml check` print the warnings of a template that compiles to stderr with file, line, column and a code frame, and the exit code stays 0. The Vite plugins of svelte (a preprocessor: `console.warn`), vue, react and astro (`this.warn`) report them, and `compileSvelteFile`, `transformVue`, `transformAstro`, `transformBraceML` and `compileJsx` take a `warn` option.
- Updated dependencies [00af6bd]
- Updated dependencies [f91827f]
- Updated dependencies [f91827f]
- Updated dependencies [151b55d]
- Updated dependencies [fd5eced]
- Updated dependencies [fd5eced]
- Updated dependencies [151b55d]
- Updated dependencies [fd5eced]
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
- Updated dependencies [fd5eced]
- Updated dependencies [151b55d]
- Updated dependencies [f3fa3a0]
- Updated dependencies [e54c48d]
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
  - @braceml/astro@0.9.0
  - @braceml/core@0.9.0
  - @braceml/react@0.9.0
  - @braceml/html@0.9.0
  - @braceml/angular@0.9.0
  - @braceml/vue@0.9.0

## 0.8.1

### Patch Changes

- @braceml/angular@0.8.1
  - @braceml/astro@0.8.1
  - @braceml/core@0.8.1
  - @braceml/html@0.8.1
  - @braceml/react@0.8.1
  - @braceml/vue@0.8.1

## 0.8.0

### Minor Changes

- 4aeae8c: core, language-server: elements and blocks nested deeper than 200 levels are a BraceML error, "Nesting is deeper than 200 levels", at the node that goes past the limit. A few thousand levels overflowed the stack: `parse`, `format` and every target threw a RangeError, and the language server's diagnostics threw instead of reporting it.
- e044528: All packages: Node 20 or newer is required (`engines.node` is `>=20`); Node 18 reached its end of life.
- 71fa8d0: `@preview { … }`: sample data in a template, which `braceml preview` renders when there is no data file.

### Patch Changes

- af14883: An unterminated `/*` or a dangling `/-` is recorded as an error while the parser recovers, so the editor shows it and keeps checking the rest of the file instead of failing.
- 3e320eb: Completion inside `{…}` reads a regex literal and a template literal inside a template literal's `${…}` as JavaScript, so a `}` in them no longer ends the expression.
- d4cfe6c: A block that holds a comment or a multi-line text with an apostrophe, such as `// don't`, is folded again. Its closing `}` is found from the end of its last child. References and rename read template literal holes, comments and regex literals with the parser's scanner: a name in a `${…}` hole is found, and one in a comment is not. The brackets and commas of a snippet signature or `@const` are read the same way, so a comma in a comment of a parameter list no longer declares a name.
- 3bcfd1b: The language server checks `x.component.braceml` against the angular target and a file that starts with `@props` against the html rules, reads `List<User>`, `Tabs.Root`, a multi-line `@preview`, `/-` and backtick blocks as the parser does, completes imports by their local name without `type` imports, logs a failing formatter instead of failing the request, and keeps its initialization options when the settings change. `@braceml/core` exports `typeArgumentsEnd`.
- 8ef66f8: language-server: a `<template lang="braceml">` block with no `</template>` in a `.svelte`, `.vue` or `.astro` file is an error at its opening tag.
- 7701ca0: A name that is also an `Object.prototype` member (`constructor`, `toString`, `__proto__`) is looked up by its own property: the react target prints `p constructor="x"` as an attribute, a directive such as `constructor:x` gives the same error as any other unknown one in react, vue, angular and astro, and `braceml preview` makes up a value for a template that reads `toString`.
- faaba9f: Every entry loads with `require`.
- efb9855: References and rename read the spans the parser records instead of searching the source: a name used as an `each` collection or `await` promise that the same header declares is found, so is `{@attach x}`, and `{x}` inside `script` and `style` text is no longer counted.

  Errors that know where their code ends (a filter, `@props`, a repeated attribute) are underlined in full.

- 5b9b180: In `.jsx` and `.tsx` files, diagnostics, completion, hover, definition, references, rename, symbols and folding map positions with the region's `fileOffset` and `sourceOffset`, so a backtick, `${` or backslash escaped earlier in the template no longer moves a position one character early. A cursor at the end of a template that holds escapes is inside it. `Region` extends core's `TemplateRegion`.
- Updated dependencies [67c8218]
- Updated dependencies [01f5ce1]
- Updated dependencies [19b34d4]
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
- Updated dependencies [bfe2008]
- Updated dependencies [bfe2008]
- Updated dependencies [17c2450]
- Updated dependencies [8a77435]
- Updated dependencies [c6402b3]
- Updated dependencies [bff7a78]
- Updated dependencies [e0f17f2]
- Updated dependencies [b07cab3]
- Updated dependencies [c489df6]
- Updated dependencies [170d364]
- Updated dependencies [a931da5]
- Updated dependencies [fc2268c]
- Updated dependencies [0db4b8b]
- Updated dependencies [f772f18]
- Updated dependencies [65d0fc7]
- Updated dependencies [9b96e04]
- Updated dependencies [d18e02f]
- Updated dependencies [bbabc4b]
- Updated dependencies [f187fd0]
- Updated dependencies [e0132bc]
- Updated dependencies [f622a72]
- Updated dependencies [fdaeee3]
- Updated dependencies [bfe2008]
- Updated dependencies [2fd2c31]
- Updated dependencies [ce43a2d]
- Updated dependencies [bfed4cf]
- Updated dependencies [c73a589]
- Updated dependencies [3bcfd1b]
- Updated dependencies [7669613]
- Updated dependencies [f27d853]
- Updated dependencies [110390f]
- Updated dependencies [e72e28c]
- Updated dependencies [29ac81b]
- Updated dependencies [6a380d2]
- Updated dependencies [4aeae8c]
- Updated dependencies [e044528]
- Updated dependencies [ca2124a]
- Updated dependencies [9a3f867]
- Updated dependencies [71fa8d0]
- Updated dependencies [43fa2ab]
- Updated dependencies [494ce08]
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
- Updated dependencies [1d16664]
- Updated dependencies [06b2a96]
- Updated dependencies [d811b9e]
- Updated dependencies [f9cdbe9]
- Updated dependencies [4a4ebcb]
- Updated dependencies [67b04cc]
- Updated dependencies [b3ae867]
- Updated dependencies [8bacd8a]
- Updated dependencies [bff3500]
- Updated dependencies [d811b9e]
- Updated dependencies [48b96f2]
- Updated dependencies [feb625a]
- Updated dependencies [73e2452]
- Updated dependencies [c578334]
- Updated dependencies [8c077f9]
- Updated dependencies [2f12dc9]
- Updated dependencies [281dd02]
- Updated dependencies [715df48]
- Updated dependencies [65d0fc7]
- Updated dependencies [089cd5c]
- Updated dependencies [f7709ea]
- Updated dependencies [0a1ce0b]
- Updated dependencies [5fee92e]
- Updated dependencies [8a36751]
- Updated dependencies [b15e633]
- Updated dependencies [89d2147]
- Updated dependencies [3b88ad3]
- Updated dependencies [a6bd6bf]
  - @braceml/astro@0.8.0
  - @braceml/react@0.8.0
  - @braceml/core@0.8.0
  - @braceml/html@0.8.0
  - @braceml/angular@0.8.0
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
