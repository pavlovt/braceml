# @braceml/core

## 0.9.0

### Minor Changes

- f3fa3a0: A block body whose children mix text with other nodes prints the whole body on one line, nested elements included, as the children of such an element are, so the page has exactly the spaces inside the quotes (the react target already did). Before, `if a { 'x' b 'y' }` showed `x y` in Svelte, Vue, Angular and server views, and `if a { 'x' div { b '1' i '2' } }` printed the `div` with a space before it in Svelte and the html target. `braceml migrate` converts a Svelte or Vue block with text right next to an element (`{#if a}<Icon />OK{/if}`, `{{ t }}<br>` in `<template v-for>`), keeps the spaces at the edge of a Vue or Angular block body in a line with text (`<template v-if="b"> · </template>` is `' · '`), and no longer takes a no-break space for whitespace.
- 39c46a4: Four inputs that parsed, mostly into the wrong output, are errors: a text closed by `'` or `"` with a letter or digit right after the quote (`p 'It's fine'`, and `p { 'Hello'em 'x' }`: put a space between a text and the element after it), `each item in items` and `each item of items`, a comma between attributes in a group (`a(href="/", title="x")`, `a(href=/, title=x)`), and `input (` with the group on the next lines.
- e6b497c: `@const x = $derived(…)` prints Svelte 5.56's `{const x = …}` declaration tag on the svelte target, other targets report the rune as an error, and `braceml migrate` converts `{const x = $derived(…)}`.
- fd7be2b: A file with several errors reports all of them in one run. `braceml <file>`, `braceml build` and `braceml fmt` print every error the parser finds, each with its file, line, column and code frame, 20 at most and then a count of the rest; the exit code is unchanged. The printer still stops at its first error. The Vite plugins of svelte, vue, react and astro throw the first error with the others added to its message as `line:col message` lines. New in `@braceml/core`: `parseAll`, which does this, `withOthers` and `MAX_ERRORS`; a `BraceMLError` has an `others` list.
- f3a24dc: `lint(ast, source, { target })` and `diagnose(source, { print, target, allowUnknownTags, filename })` in `@braceml/core`, with `formatDiagnostic`, move the editor's warnings out of the language server, which now calls them. Four warnings are new: a capitalised word that is read as an attribute (`p Hello world`: "Text must be quoted"), a valueless attribute right after an unquoted value (`title=My page`) unless it is an HTML boolean attribute, a filter written with a single `|` (`{body | truncate(10)}`; not on the angular target), and `className` or `htmlFor` on a lower-case element on every target but react. `braceml <file>`, `braceml build` and `braceml check` print the warnings of a template that compiles to stderr with file, line, column and a code frame, and the exit code stays 0. The Vite plugins of svelte (a preprocessor: `console.warn`), vue, react and astro (`this.warn`) report them, and `compileSvelteFile`, `transformVue`, `transformAstro`, `transformBraceML` and `compileJsx` take a `warn` option.
- b111341: `@props` takes types (`title as string`), checked by `braceml check` in server projects; a line that ends with a comma continues the list.

### Patch Changes

- 7d08513: `braceml lint [files or folders]` prints the errors and warnings of templates, with no project and no type checker, as text or with `--json`; `-` reads stdin, and `braceml - -t svelte` compiles stdin. `diagnose` takes a `markdown` option.
- 5008361: An empty `class=""` on a component is kept (`class: ''` in Svelte, Astro, Vue and the html renderer, `className=""` in React), so the component receives the prop, which differs from none when it gives `class` a default. On an element it is still dropped. `braceml migrate`'s check tells a component with an empty class from one without.
- 7daacba: Parser and printer errors name the BraceML fix for what other languages write: `<div>` and `<!-- -->` (no angle-bracket tags, a comment is `/* */`), Svelte blocks (`{#if x}`, `{:else}`, `{@render f()}`), `for`, `elif` and `render` as a tag, `img {src}` and other void elements, `p 'a' + b`, `p= name`, and text on the line of a void element (`input ' Name'`: put it on its own line). `voidChildrenError` is new in core.
- 7a091de: `braceml migrate` and `braceml build` take `--allow-unknown-tags`. In an Angular project, `migrate`, `build` and `check` accept the selectors with no dash that the project's own `@Component`s declare (`<collapsible>`). `migrate` says to use the flag when it leaves files for an unknown element. `allowUnknownTags` can also be a list of names.

## 0.8.1

No changes in this release.

## 0.8.0

### Minor Changes

- bbe9f02: core: a `<` in an attribute name is a BraceML error at the `<`.
- ce5537a: A comment that holds `-->` or `--!>` can't end early any more: it is printed as `--&gt;` and `--!&gt;`. Core exports `commentText` for the printers.
- e39258c: core: a component tag with a colon (`A:B`) is a BraceML error, with its line and column, in every target.
- e0f17f2: Filters: `x -> f` in a template is the call `f(x)`, and `x -> f(a)` is `f(x, a)`.
- c489df6: Full Markdown in `md` texts with the new `@braceml/markdown` package: pass `markdown: markdown()` to a compiler,
  preprocessor or Vite plugin, or `--markdown` to the CLI. Multi-line `md'''` and `` md` `` texts become headings,
  lists, tables and code blocks at compile time. The react target now keeps the line breaks of text with entities
  inside `pre`, and a line starting with a code fence no longer ends an `` md` `` text.
- bfe2008: core: `MarkupDialect.innerHtml` also receives the `@html` node and the printer context.
- 2fd2c31: A regex literal in an expression, such as `{/'/.test(s)}` or `...a.b(/[)]/)`, no longer has its quote or bracket read as code, and an unterminated string is reported at its quote. The braces of a quoted text are found the same way, so a template literal or a regex literal in `'{…}'` no longer ends it early. `{/}/.test(s)}` and `{a /* } */}` in a text or a quoted value are no longer cut at the inner `}`. A block header reads regex literals and comments, and a `{` inside a `//` comment of a header no longer swallows the blocks after it. A special tag or `doctype` followed by a `//` comment ends before it, so the apostrophe in the comment no longer throws and the comment no longer reaches the output. `@preview { re: /}/ }` reads the regex literal as well. An `each` header with a quote or bracket in its key (`(item['a)'])`), a comma inside a string, or `as` inside a comment is split correctly. A `/* */` comment inside a `tag(` … `)` group is a dropped comment, as `//` is, and no longer read as attributes or as a quote; an unterminated one is reported at its opener. A stray `]` in an attribute name, as in `div { p a]}`, no longer swallows the `}` after it. A filter after `->` reads regex literals in its value, and `x -> a.` or `x -> a..b` is an error instead of the call `a.(x)`. A comma inside a regex literal or a comment no longer splits a list of arguments or props, so `@props a = /,/, b` works. A comment or a regex literal with a quote in a `class={…}` array, such as `// it's active` or `/* it's */`, no longer pairs quotes across lines, so sorting classes keeps the comment and the code. `braceml classes` and the Tailwind class list skip comments and regex literals in `class={…}`, and read a template literal's text and the strings in its `${…}` holes. A static `class='… {expr}'` gives its text and the strings in its expressions. A property named like a keyword before a division, `a.in / 2 / b` or `stats.new / total`, is read as a division, not as the start of a regex. A `\` at the end of a line in a special tag no longer joins the next line into it, with LF or CRLF. `walkCode` and `skipBalanced`, the scanner the parser uses, are exported for tools that read a template's expressions.
- 110390f: markdown: an expression right after `<` in `md` text is a BraceML error at the expression.
- 4aeae8c: core, language-server: elements and blocks nested deeper than 200 levels are a BraceML error, "Nesting is deeper than 200 levels", at the node that goes past the limit. A few thousand levels overflowed the stack: `parse`, `format` and every target threw a RangeError, and the language server's diagnostics threw instead of reporting it.
- e044528: All packages: Node 20 or newer is required (`engines.node` is `>=20`); Node 18 reached its end of life.
- 71fa8d0: `@preview { … }`: sample data in a template, which `braceml preview` renders when there is no data file.
- ec1ffc3: core: `singleQuote`. react, astro: a static class over several lines in a CRLF file printed a raw carriage return inside a JavaScript string.
- 67b04cc: `copyAt` and `expressionCopier` mark an expression as a copy of the source where the parser found it, for dialects. `switchToIf` takes an optional function that marks the subject and case values it copies. The svelte and html printers use the spans, so a source map puts `value={value}`, `href="/users/{users}"`, `@html html`, an `else if` test, a `then` value and a `switch` case at their own columns.
- b3ae867: The parser records where each expression is written. Attributes, text, special tags and blocks get optional spans: `expressionLoc`, `expressionLocs` (one per `{…}` of a text or quoted value), `testLoc`, `subjectLoc`, `testsLoc`, `headerLoc`, `thenValueLoc`, `catchErrorLoc`, `signatureLoc`, `triggerLoc` and `paramsLoc`. They are absent for nodes that were not parsed from source. The formatter ignores them.
- 8bacd8a: `BraceMLError` has an optional `endOffset`, where the code the error is about ends. A filter error covers its expression, an `@props` error the whole list and a repeated attribute's error the attribute's name, so an editor can underline all of it.
- 281dd02: svelte: a `class:` directive with quoted text, or text with an expression, is printed as an expression Svelte can read. The new `interpolate` export of `@braceml/core` (moved from `@braceml/react`) turns quoted text into a template literal.
- 65d0fc7: core: a template literal nested deeper than 200 levels in an expression is a BraceML error.
- f7709ea: `findTemplates` ends a `<template lang="braceml">` block at the first `</template>` where a node could start, so one in an expression, a comment or an `@html` string no longer cuts it short (nor one in a text, but Svelte and Vue reject the `</template>` the compiled page then holds: write `&lt;/template>`), skips blocks inside HTML comments, `<script>`, `<style>` and an Astro frontmatter, takes `{ lang, strict, filename }` (strict throws for a block that begins a line and has no `</template>`; an opening tag in the middle of a line is text), and gives each region its whole block's `open`/`close`, the tag's other `attributes` and `fileOffset`/`sourceOffset`. In a `.jsx` or `.tsx` file the maps count the escapes of a backtick, `${` and a backslash, and `formatTemplates` reports an error at its column in the file. A tagged template that ends in a backslash at the end of the file ends there, a multi-line opening tag is one line in the strict error message, and a `<script` or `<style` tag that is not finished no longer hides the block below it.
- b15e633: Type arguments on a component, `List<User> items={users}`, for the react target in `.tsx` files. `braceml migrate`
  writes them for `<List<User>>`.

### Patch Changes

- 0b412ce: core: collecting many parse errors, and finding positions in two large sources that alternate, no longer take quadratic time. cli: an unused import is removed.
- 7b400e4: html: a double quote inside the `{…}` of a quoted `class` value is escaped as `&quot;`, so it no longer ends the attribute.
- 4f845d4: svelte: a backslash in a selector class is escaped in the `class={[…]}` array printed with a `class={…}` attribute.
- 48b8eae: svelte: an expression in a quoted `class` value is mapped to its own column in the source map.
- af14883: An unterminated `/*` or a dangling `/-` is recorded as an error while the parser recovers, so the editor shows it and keeps checking the rest of the file instead of failing.
- 96f2f08: core: a second body on an element (`p 'a' { }`) says an element has one body, and `codeFrame` keeps tabs so the caret lines up and underlines up to `endOffset`.
- 17c2450: core, react, astro, vue, angular, html: a hyphenated `class:`/`style:` shorthand and `style:x|important` outside svelte are compile errors.
- bff7a78: core: collecting errors with `parse(source, { errors })` no longer slows down with the number of errors times the length of the file. A `BraceMLError`'s line, column and code frame come from an index of the source's lines, built once for all the errors of a parse.
- b07cab3: format: a group that holds only comments, such as `input(` `// note` `)`, keeps them instead of dropping them.
- 170d364: The formatter leaves each `//` comment of a `tag(` … `)` group where it was.
- a931da5: The packages' homepage is the BraceML site, `https://pavlovt.github.io/braceml/`.
- c73a589: core: `KNOWN_TAGS` has the MathML child elements and the SVG filter primitives, which were unknown tags.
- 3bcfd1b: The language server checks `x.component.braceml` against the angular target and a file that starts with `@props` against the html rules, reads `List<User>`, `Tabs.Root`, a multi-line `@preview`, `/-` and backtick blocks as the parser does, completes imports by their local name without `type` imports, logs a failing formatter instead of failing the request, and keeps its initialization options when the settings change. `@braceml/core` exports `typeArgumentsEnd`.
- 7669613: core: a text with many `{` that never close, and an `md` text with many `*`, `_` or `~` openers that never close, are read in linear time. Each unclosed one read to the end of the text again, so 20,000 of them took five seconds.
- f27d853: core, markdown: in an `md` text a code span or a code block is read before `{expr}`, so `` `{` `` and `` `}` `` in two spans no longer pair up; the inline reader leaves HTML tags and their attributes alone; `&` in an interpolated link stays as written for the targets; and `${x}` in the code of an `md` backtick text is no longer an error.
- e72e28c: `braceml migrate` converts the JSX inside a tree that stays JSX, and the formatter indents a second template on a line.
- ca2124a: core: a text with many expressions on one line is parsed in linear time.
- 9a3f867: `switch   x {`, `{     ...props}` and a multi-line `{ @attach … }` are read correctly however much whitespace they hold. The parser's lookaheads no longer cut the text at a fixed length.
- faaba9f: Every entry loads with `require`.
- f9cdbe9: A `switch` case records the span of each of its values (`testLocs`), so a source map puts `a` in `case x.a, a` at its own column.
- 4a4ebcb: Source maps map each line of a multi-line expression to its own line, in the svelte, react, astro, vue and angular targets.
- bff3500: The nodes made from `md` text carry the spans of their `{…}` expressions, so a source map puts each expression at its own column.
- 2f12dc9: The svelte target prints a `class:` directive whose name Svelte rejects (`class:w-1/2={x}`, a name with `/`, a quote or `=`) as an object in a `class={[…]}` array, merged with the selector classes and the `class` value. Svelte answered `Expected token >` to the directive.
- 715df48: core (svelte target): a `class:` directive whose name Svelte can't read (`class:w-1/2`) is an error next to a spread, where the spread's `class` replaced the class array, and its quoted form (`class:w-1/2="{x}"`) goes into the array too.
- 8a36751: core: inside `'''…'''` and `"""…"""` only the delimiter's own quote and `\\` are unescaped, so `\"` in `js'''…'''` keeps its backslash.

## 0.7.0

### Minor Changes

- f2066b3: `defer` blocks, with `placeholder`, `loading` and `error` branches, for the angular target.
- 15b4488: Source maps of the react and astro targets point at the column of each expression, and the react plugin no longer shifts positions after an escaped backtick. `@braceml/core` exports `markCopy`.
- b6415fb: `@props` declares what a component file takes in the html target and server rendering.
- 87ccd94: **Breaking:** text in `script` and `style` is printed as it is: `{expr}` there is no longer an expression. To put a value in, use `@html` or a data attribute.

## 0.6.0

### Minor Changes

- fae71bb: Backtick text: `` `…` `` is a third quote form that needs no escape for either other quote, and a backtick at the end of a line opens a multi-line text like `'''`. `${x}` is an error that suggests `{x}`. The formatter reads a JSX template without its backtick escapes and writes them back.
- db66de4: `braceml classes [dir] [-o file] [--watch]` writes every class the BraceML templates under a folder use to `.braceml/classes.txt`, for Tailwind's `@source`, because Tailwind reads only the last class of a selector chain such as `.card.flex.gap-2`. `@braceml/core` exports `classNames(text, kind)`.
- de9679a: The formatter keeps a children block that was written on one line, such as `p { 'a ' strong 'b' '.' }`, on one line when it holds only texts and elements that print on one line and fits the width.
- b306d55: Inline Markdown in `md` text: `**strong**`, `*em*`, `_em_`, code spans, `[text](url "title")` and `~~del~~` compile to elements in every target. `{expr}` stays an expression and braces in a code span are literal. A `md` text that contains `*`, `_`, a backtick or `[` now reads them as Markdown; escape a marker with a backslash to keep it. The formatter and the language server keep the text as written.
- 3aac202: Fixes from converting svelte.dev, chat-ui and Immich. Core: a `//` or `/* */` comment inside an `{expression}` no longer has its apostrophes read as a string, `then { default: Map } {` and `catch { message } {` take a destructuring pattern, the svelte target keeps a `class` that is written after a spread after it (it used to move before the spread, which changed which value won), and `marquee`, `center`, `font` and a few other obsolete tags are known. Convert: a special tag that Svelte wrote over several lines is joined into one line, sibling components are no longer put on one line, and the comparison ignores comment layout, an empty `class=""` and an empty pending part. Cli: `braceml migrate` says when a file is left because text sits right against an element, and names a lower-case component (`<data.component>`) a `{const x = $derived()}` declaration and `<enhanced:img>` (read by its plugin before preprocessing) as unsupported.
- 1ed7b91: `braceml({ classes: true })` in the React, Vue and Astro Vite plugins writes the classes the templates use to `.braceml/classes.txt` when a build starts and when a template changes, for Tailwind's `@source`. `@braceml/core/node` exports `collectClasses`, `writeClasses` and `classListHooks`.

### Patch Changes

- 46c8bb2: `@braceml/convert/svelte` exports `svelteToBraceml(source)`, which converts the markup of a .svelte file to a `<template lang="braceml">` block, and `sameSvelteMarkup(a, b)`, which compares two files' markup. `svelte` is an optional peer dependency. The formatter no longer adds spaces to a one-line children block inside an embedded template.
- 46cae73: A children block whose first line is a bare `...` is an error ("Expected an expression after '...'") instead of an element with no children, and children after the `...` are no longer read as a spread. `{...}` with nothing after the dots reports the same error.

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
