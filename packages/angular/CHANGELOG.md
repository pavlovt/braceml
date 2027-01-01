# @braceml/angular

## 0.9.0

### Minor Changes

- f3fa3a0: A block body whose children mix text with other nodes prints the whole body on one line, nested elements included, as the children of such an element are, so the page has exactly the spaces inside the quotes (the react target already did). Before, `if a { 'x' b 'y' }` showed `x y` in Svelte, Vue, Angular and server views, and `if a { 'x' div { b '1' i '2' } }` printed the `div` with a space before it in Svelte and the html target. `braceml migrate` converts a Svelte or Vue block with text right next to an element (`{#if a}<Icon />OK{/if}`, `{{ t }}<br>` in `<template v-for>`), keeps the spaces at the edge of a Vue or Angular block body in a line with text (`<template v-if="b"> · </template>` is `' · '`), and no longer takes a no-break space for whitespace.

### Patch Changes

- fd5eced: `x={e}` on an HTML element prints `[attr.x]` for an attribute Angular's DOM schema has no property of that name for (`td colspan={n}`, `div role={r}`, `input maxlength={n}`), where `[x]` was NG8002; `online={x}` and `once={x}` on a component are inputs, and only `on` + a DOM event is an event; `@const x = 1, y = 2` is an error, not an invalid `@let`; `class:on="{x}"` is `class:on={x}`; an ICU message may start with any expression (`{items().length, plural, …}`); `@render` takes the snippet of that name in its own scope; `compileAngular` reports every error of a template, as the other compilers do.
- 151b55d: Follow-up to the fixes of the audit of 2026-12-20 (found in review). angular: `input maxlength={n} [(ngModel)]="v"` (and `minlength`, and `formControl` or `formControlName`) prints `[maxlength]`, not `[attr.maxlength]`, since Angular's `MaxLengthValidator` is `[maxlength][ngModel]` and a selector matches a property binding only: the validation was switched off with no error. vue: `each users as u (u.name) { … } else { … }` keeps the item type, so `vue-tsc` no longer says `'u' is of type 'unknown'` (the collection is made an array with `[].concat(Array.from(…))`, with no cast). core: `braceml lint` and the Vite plugin's `warn` say that `Dialog onsave={f}` (vue) and `app-dialog onsave={f}` (angular) are a prop and an input, not the event `save`, with the way to write the event; `DOM_EVENTS` is the one list of DOM event names that both targets read, so Vue now also treats `compositionstart` and `visibilitychange` as events and Angular `command`.
- 7a091de: `braceml migrate` and `braceml build` take `--allow-unknown-tags`. In an Angular project, `migrate`, `build` and `check` accept the selectors with no dash that the project's own `@Component`s declare (`<collapsible>`). `migrate` says to use the flag when it leaves files for an unknown element. `allowUnknownTags` can also be a list of names.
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

- bfe2008: angular: source maps put the `@html` expression, a snippet's name and parameters, and `@render`'s name and arguments at their own columns.
- 6a380d2: vue, angular: a quoted `class:` or `style:` value over several lines printed an unterminated JS string; its line breaks are escaped now.
- 7701ca0: A name that is also an `Object.prototype` member (`constructor`, `toString`, `__proto__`) is looked up by its own property: the react target prints `p constructor="x"` as an attribute, a directive such as `constructor:x` gives the same error as any other unknown one in react, vue, angular and astro, and `braceml preview` makes up a value for a template that reads `toString`.
- faaba9f: Every entry loads with `require`.
- 1d16664: The angular printer maps an expression to where the parser read it, so a source map puts `[value]`, `href="/users/{users}"`, an `else if` test, an `@case` value, an `@for` track and an `@render` argument at their own columns, also after an ICU message in a text.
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

- f2066b3: `defer` blocks, with `placeholder`, `loading` and `error` branches, for the angular target.

### Patch Changes

- Updated dependencies [f2066b3]
- Updated dependencies [15b4488]
- Updated dependencies [b6415fb]
- Updated dependencies [87ccd94]
  - @braceml/core@0.7.0

## 0.6.0

### Minor Changes

- e1801b7: `key x { }` prints a loop over one item, `@for ($key of [x]; track $key) { }`, which recreates its content when `x` changes, instead of an error.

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

- 861ff83: Add an Angular target. `@braceml/angular` exports `compileAngular(source)`, which prints Angular 17+ templates: `if`, `each` and `switch` become `@if`, `@for` and `@switch`, `@const` becomes `@let`, snippets become `ng-template`s rendered with `ngTemplateOutlet`, `@render children()` becomes `<ng-content />`, and `x={e}` becomes `[x]="e"`. Literal `{`, `}` and `@` in text are escaped, and i18n ICU messages (`{count, plural, …}`, `select`, `selectordinal`) are printed as they are. Angular's own `(event)`, `[prop]` and `#ref` syntax passes through, and Svelte-only features are errors that suggest the Angular form. In the CLI, `-t angular` compiles one file and `braceml build <dir> -t angular [--watch]` writes `x.component.html` next to each `x.component.braceml`.
- 4b6fbd7: `braceml check` type-checks Vue projects with their own `vue-tsc` and Angular projects with `ngc`, and reports each error at its line and column in the BraceML source. `compileAngularWithMap` from `@braceml/angular` returns a template with its source map, `transformVue` returns segments, and the vue and angular source maps point at columns.
- 3b16b0d: Object patterns in `each` (`each items as { id, name } (id)`), `each` over an array-like in braces (`each { length: 3 }, i`) and generic snippets (`snippet row<T>(item: T)`). The react target prints `Array.from` for an `each` without `as` and `<T,>` for a generic snippet.

### Patch Changes

- 85361b7: Quotes inside a `{…}` in text or a quoted attribute value no longer end the string: `p '{ok ? 'yes' : 'no'}'`. `Tabs.Root` is a member component instead of `Tabs` with the class `Root`. The svelte target prints `class={expr}` as written instead of escaping its `"` to `&quot;`, which also lets Svelte apply object and array classes.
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
