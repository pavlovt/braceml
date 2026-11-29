# @braceml/core

## 0.5.0

### Minor Changes

- 0d07d06: `.astro` files: `braceml fmt` formats their `<template lang="braceml">` blocks, the language server checks them with the astro rules, and `braceml file.braceml -t astro` compiles one file.
- f8752b5: Svelte's attribute shorthand inside a group: `img({src} {alt})` is `img(src={src} alt={alt})`. The svelte target prints `{src}`.
- 8d3221e: `braceml check` type-checks a Svelte or SvelteKit project: it runs the project's `svelte-check` on a copy with each `<template lang="braceml">` block compiled, and reports every diagnostic at its line and column in the BraceML source. `--watch` checks again on change. `compileSvelteFile` from `@braceml/svelte` and `originalOffset` from `@braceml/core` map compiled positions back to the source, and the svelte target's source maps now carry columns.
- 4b6fbd7: `braceml check` type-checks Vue projects with their own `vue-tsc` and Angular projects with `ngc`, and reports each error at its line and column in the BraceML source. `compileAngularWithMap` from `@braceml/angular` returns a template with its source map, `transformVue` returns segments, and the vue and angular source maps point at columns.
- 2542cf0: `class={…}` takes a string, an array or an object, nested, as clsx does, in every target. `@braceml/react` exports `cx`, and the react target prints `className={cx('a', e)}` for `class={e}` and `class:x`, so objects and nested arrays work. The svelte target prints `class={['a', e]}` on an element, so a falsy value is dropped instead of printing the class `false`.
- 3892655: Add `doctype`: `doctype html` prints `<!DOCTYPE html>` in the html target, so a whole page can be written in BraceML. The svelte and react targets report it as an error. The HTML converter now writes `doctype html` instead of a quoted `'<!doctype html>'` string, and the language server completes and explains it.
- 3b16b0d: Object patterns in `each` (`each items as { id, name } (id)`), `each` over an array-like in braces (`each { length: 3 }, i`) and generic snippets (`snippet row<T>(item: T)`). The react target prints `Array.from` for an `each` without `as` and `<T,>` for a generic snippet.
- 5619d76: The language server reports every syntax error in a template, not only the first. `parse(source, { errors })` collects errors in the given array instead of throwing the first one: after an error the parser skips the broken node, with its children when its line opens a block, and goes on at the next line, returning the nodes it could read. Target errors are still reported once the syntax is valid.
- d947510: `generatedPosition` maps a BraceML offset to the compiled file, for the VS Code extension's completion and hover inside expressions. The language server asks for completion after `.` too.
- 3892655: Add no whitespace next to inline text. An element whose children mix text with other nodes is printed on one line in the html and svelte targets and in html render functions, so `p { 'Hello, ' strong 'world' '.' }` prints `<p>Hello, <strong>world</strong>.</p>` with no space before the period. The react target already worked this way.
- 861ff83: The markup printer takes a `MarkupDialect`: `printMarkup(ast, { target })` accepts `'html'`, `'svelte'` or a dialect object, which decides how blocks, text and attributes are printed. html and svelte output is unchanged. Also exported: `splitInterpolation()`, which splits text into literal and `{expr}` parts while skipping strings and template literals inside expressions, `splitList()` for argument lists, and `escapeAttr()` and `quoteAttr()`.
- 3892655: Add node comments: `/-` before a node removes that whole node, with its children, `else` branches and multi-line head, in every target. The formatter keeps the comment and formats the node after it.
- 49de610: Sort Tailwind classes in BraceML when `prettier-plugin-tailwindcss` is in the Prettier config: selector classes, `class="…"` and the string literals in `class={…}`. `format()` takes a `sortClasses` option that does the sorting.
- 85361b7: Quotes inside a `{…}` in text or a quoted attribute value no longer end the string: `p '{ok ? 'yes' : 'no'}'`. `Tabs.Root` is a member component instead of `Tabs` with the class `Root`. The svelte target prints `class={expr}` as written instead of escaping its `"` to `&quot;`, which also lets Svelte apply object and array classes.
- f0b7d21: Support Svelte attachments: `div {@attach tooltip(text)}` in an element head, several per element and inside `tag(` … `)`. The html and react targets report them as Svelte-only. The language server offers `{@attach}` as an attribute.
- 8f0e6fe: `>` takes a `@render` or `@html` child. A bare spread reads calls and indexes (`...form.fields.title.as('text')`). `Field {field} value={v}` suggests `field={field}`.
- 827be6a: The svelte target self-closes elements without children inside `svg`, so `path d="M0 0"` prints `<path d="M0 0" />` instead of `<path d="M0 0"></path>`. Inside `foreignObject` the content is HTML, and empty elements keep their closing tag.
- 3892655: Add `switch`: `switch status { case 'a', 'b' { } default { } }` renders the first case whose value equals the subject. The svelte target prints an `{#if}` chain, the react target a conditional expression, and html render functions support it too. `switch {` and `switch(` … `)` are still SVG's `<switch>` element. The language server completes and explains `switch`, `case` and `default`.
- 2542cf0: A language name before a text, with no space, tells editors how to highlight it: `pre > code js'''`, `html'<b>x</b>'`, `.help md'''`. The compiler drops the name and the formatter keeps it. Text nodes get `lang: 'html' | 'js' | 'md'`. `p js'x'` and `html'x'` without a space now mean a text; with a space they are still a boolean attribute and an `<html>` element.
- 3892655: Add triple-quoted text: `'''…'''` and `"""…"""` need no escape for the quote, and across lines the indentation of the closing quotes is removed from every line, so code in `pre` can be indented with the template. The formatter re-indents these strings and the HTML converter writes multi-line `pre` content with them.

  Whitespace inside `pre` and `textarea` is no longer added to: the html and svelte targets print their subtree on one line, so `pre > code 'x'` prints `<pre><code>x</code></pre>`. The react target prints multi-line text inside them as a string, which keeps its line breaks.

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

- f687802: A component named like a void element, such as `Input` or `Link`, can have children.

## 0.4.0

No changes in this release.

## 0.3.0

### Minor Changes

- 6e5f91f: Add a formatter (`braceml fmt`), an HTML converter (`braceml convert`), a Prettier plugin and source maps for the Svelte preprocessor and the React Vite plugin. The language server now works in `.jsx` and `.tsx` templates and can format documents. Multi-line text in `pre` and `textarea` no longer gains indentation.

## 0.2.0

### Minor Changes

- 0bb847b: Add a language server with diagnostics, completion and hover. `BraceMLError` now has a `reason` property that holds the message without the position and code frame.

## 0.1.0

The first version, not published to npm.

### Minor Changes

- 930a016: The parser, the AST, errors with code frames and the markup printer shared by the targets, following `spec/SPEC.md` and its conformance fixtures.
