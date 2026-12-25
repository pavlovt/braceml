# @braceml/vue

## 0.9.0

### Minor Changes

- fd5eced: Fixes found by the audit of 2026-12-20: a single quote in a `class:` or `style:` name is escaped; `online={x}` on a component is the prop `online`, not the event `line` (on a component only a DOM event name after `on` is an event); `svelte:element this="h{level}"` is `:is` with the interpolation; an `each … else` reads the collection once, so a generator, an iterator or an iterable with no length no longer shows the `else` next to its items; `:style` with no value joins `style:` directives, and `:class` with no value next to a class binding is an error instead of a duplicate attribute; a `style` between two spreads is inside the merged `v-bind`, so the later spread wins as in Svelte; `bind:value="foo"` and `bind:value="{foo}"` bind `foo`; the `@render` error no longer suggests `@const`; a literal `{{` in text is printed as entities.
- f3fa3a0: A block body whose children mix text with other nodes prints the whole body on one line, nested elements included, as the children of such an element are, so the page has exactly the spaces inside the quotes (the react target already did). Before, `if a { 'x' b 'y' }` showed `x y` in Svelte, Vue, Angular and server views, and `if a { 'x' div { b '1' i '2' } }` printed the `div` with a space before it in Svelte and the html target. `braceml migrate` converts a Svelte or Vue block with text right next to an element (`{#if a}<Icon />OK{/if}`, `{{ t }}<br>` in `<template v-for>`), keeps the spaces at the edge of a Vue or Angular block body in a line with text (`<template v-if="b"> · </template>` is `' · '`), and no longer takes a no-break space for whitespace.
- fd7be2b: A file with several errors reports all of them in one run. `braceml <file>`, `braceml build` and `braceml fmt` print every error the parser finds, each with its file, line, column and code frame, 20 at most and then a count of the rest; the exit code is unchanged. The printer still stops at its first error. The Vite plugins of svelte, vue, react and astro throw the first error with the others added to its message as `line:col message` lines. New in `@braceml/core`: `parseAll`, which does this, `withOthers` and `MAX_ERRORS`; a `BraceMLError` has an `others` list.
- f3a24dc: `lint(ast, source, { target })` and `diagnose(source, { print, target, allowUnknownTags, filename })` in `@braceml/core`, with `formatDiagnostic`, move the editor's warnings out of the language server, which now calls them. Four warnings are new: a capitalised word that is read as an attribute (`p Hello world`: "Text must be quoted"), a valueless attribute right after an unquoted value (`title=My page`) unless it is an HTML boolean attribute, a filter written with a single `|` (`{body | truncate(10)}`; not on the angular target), and `className` or `htmlFor` on a lower-case element on every target but react. `braceml <file>`, `braceml build` and `braceml check` print the warnings of a template that compiles to stderr with file, line, column and a code frame, and the exit code stays 0. The Vite plugins of svelte (a preprocessor: `console.warn`), vue, react and astro (`this.warn`) report them, and `compileSvelteFile`, `transformVue`, `transformAstro`, `transformBraceML` and `compileJsx` take a `warn` option.

### Patch Changes

- 151b55d: Follow-up to the fixes of the audit of 2026-12-20 (found in review). angular: `input maxlength={n} [(ngModel)]="v"` (and `minlength`, and `formControl` or `formControlName`) prints `[maxlength]`, not `[attr.maxlength]`, since Angular's `MaxLengthValidator` is `[maxlength][ngModel]` and a selector matches a property binding only: the validation was switched off with no error. vue: `each users as u (u.name) { … } else { … }` keeps the item type, so `vue-tsc` no longer says `'u' is of type 'unknown'` (the collection is made an array with `[].concat(Array.from(…))`, with no cast). core: `braceml lint` and the Vite plugin's `warn` say that `Dialog onsave={f}` (vue) and `app-dialog onsave={f}` (angular) are a prop and an input, not the event `save`, with the way to write the event; `DOM_EVENTS` is the one list of DOM event names that both targets read, so Vue now also treats `compositionstart` and `visibilitychange` as events and Angular `command`.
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

- bfe2008: vue: source maps put the `@html` expression, a snippet's name and parameters, `@render`'s name and arguments, and the collection in an `each` fallback at their own columns.
- 6a380d2: vue, angular: a quoted `class:` or `style:` value over several lines printed an unterminated JS string; its line breaks are escaped now.
- 7701ca0: A name that is also an `Object.prototype` member (`constructor`, `toString`, `__proto__`) is looked up by its own property: the react target prints `p constructor="x"` as an attribute, a directive such as `constructor:x` gives the same error as any other unknown one in react, vue, angular and astro, and `braceml preview` makes up a value for a template that reads `toString`.
- faaba9f: Every entry loads with `require`.
- 48b96f2: The vue printer maps an expression to where the parser read it, so a source map puts `:value`, `v-model`, `href="/users/{users}"`, an `else if` test, a `switch` case and an `each` key at their own columns.
- c578334: vue: with a spread, a `style` written after it and `style:` directives are printed after `v-bind`, so they win over the spread's style, as in Svelte.
- 5fee92e: A `.vue` file's templates are found with core's `findTemplates`: a `</template>` in an expression, a comment or an `@html` string doesn't end a block (in a text it doesn't either, but Svelte and Vue then reject the `</template>` in the page: write `&lt;/template>`), and a block inside an HTML comment, a `<script>` or a `<style>` is left as written. Behaviour change: a `<template lang="braceml">` that begins a line and has no `</template>` is now a BraceML error at the opening tag, where it used to reach Vue as markup.
- 89d2147: The Vite plugins leave a file under `node_modules` alone also when its path has backslashes, and match only a folder named `node_modules`.
- 3b88ad3: vue: a `v-*` attribute (`v-if`, `v-show`, `v-model`, `v-html`, `v-pre`) between two spreads is printed next to the `v-bind` object, not inside it, where Vue dropped it.
- a6bd6bf: vue: Vue's own `:style` or `:class` joins the binding BraceML prints for `style:`, `class:`, `class` and `style`, and two or more spreads print one `v-bind="{ ...a, ...b }"`, so an element no longer gets a duplicate attribute.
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

- 153160a: `{…}` in the text of a `v-pre` element is an error. Write `&#123;` and `&#125;` for braces.
- Updated dependencies [f2066b3]
- Updated dependencies [15b4488]
- Updated dependencies [b6415fb]
- Updated dependencies [87ccd94]
  - @braceml/core@0.7.0

## 0.6.0

### Minor Changes

- 1ed7b91: `braceml({ classes: true })` in the React, Vue and Astro Vite plugins writes the classes the templates use to `.braceml/classes.txt` when a build starts and when a template changes, for Tailwind's `@source`. `@braceml/core/node` exports `collectClasses`, `writeClasses` and `classListHooks`.

### Patch Changes

- b2a9cbd: The output of `each … else` type-checks: `vue-tsc` and `braceml check` no longer report "Property 'size' does not exist" for an array, or `length` for a Set or a Map.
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

- 4b6fbd7: `braceml check` type-checks Vue projects with their own `vue-tsc` and Angular projects with `ngc`, and reports each error at its line and column in the BraceML source. `compileAngularWithMap` from `@braceml/angular` returns a template with its source map, `transformVue` returns segments, and the vue and angular source maps point at columns.
- 3b16b0d: Object patterns in `each` (`each items as { id, name } (id)`), `each` over an array-like in braces (`each { length: 3 }, i`) and generic snippets (`snippet row<T>(item: T)`). The react target prints `Array.from` for an `each` without `as` and `<T,>` for a generic snippet.
- 861ff83: Add a Vue target. `@braceml/vue` exports `compileVue(source)`, which prints Vue 3 templates: `if` and `each` become `v-if`/`v-else` and `v-for` on the branch's element or on a `<template>`, `x={e}` becomes `:x="e"`, `onclick` becomes `@click`, `bind:value` becomes `v-model`, `class:` and `style:` merge into `:class` and `:style`, and snippets passed to a component become named slots rendered with `<slot>`. `@braceml/vue/vite` compiles `<template lang="braceml">` in `.vue` files before the Vue plugin, with source maps and hot reload. `component` is a known tag, so `component :is="view"` needs no `allowUnknownTags`. `fileKind` and `findTemplates` know `.vue` files, so `braceml fmt` and the language server work in them; the language server checks them against the Vue rules. `-t vue` compiles one file in the CLI.

### Patch Changes

- 49de610: `each` over a `Map`, a `Set` or another iterable works in the react and astro targets, which print `Array.from(xs, …)` instead of `xs.map(…)`. In the vue target, the `else` branch of an `each` over an iterable, an object or a number is no longer shown next to the items.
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
