# @braceml/cli

## 0.7.0

### Minor Changes

- ca9de28: `braceml build --source-map` writes `x.component.html.map` next to each output, with no comment in the HTML.
- da01f76: `braceml preview <file>` shows a template with sample data in a browser and reloads it on change. `@braceml/html` has a `preview` compile option for it, which leaves out handlers and directives.
- 61e5c36: `braceml fmt --sort-classes` sorts Tailwind classes with the project's `prettier-plugin-tailwindcss`.

### Patch Changes

- Updated dependencies [c7058e4]
- Updated dependencies [f2066b3]
- Updated dependencies [15b4488]
- Updated dependencies [da01f76]
- Updated dependencies [b6415fb]
- Updated dependencies [87ccd94]
- Updated dependencies [153160a]
  - @braceml/react@0.7.0
  - @braceml/core@0.7.0
  - @braceml/angular@0.7.0
  - @braceml/astro@0.7.0
  - @braceml/html@0.7.0
  - @braceml/vue@0.7.0
  - @braceml/convert@0.7.0
  - @braceml/svelte@0.7.0

## 0.6.0

### Minor Changes

- db66de4: `braceml classes [dir] [-o file] [--watch]` writes every class the BraceML templates under a folder use to `.braceml/classes.txt`, for Tailwind's `@source`, because Tailwind reads only the last class of a selector chain such as `.card.flex.gap-2`. `@braceml/core` exports `classNames(text, kind)`.
- ac65c60: `braceml migrate [dir] [--dry-run]` converts the `.svelte` files of a Svelte project to BraceML in place. A file is written only when the BraceML compiles back to the same markup; the others are listed with a reason. It refuses a working tree with uncommitted changes and prints the setup steps instead of editing the configuration.
- 3aac202: Fixes from converting svelte.dev, chat-ui and Immich. Core: a `//` or `/* */` comment inside an `{expression}` no longer has its apostrophes read as a string, `then { default: Map } {` and `catch { message } {` take a destructuring pattern, the svelte target keeps a `class` that is written after a spread after it (it used to move before the spread, which changed which value won), and `marquee`, `center`, `font` and a few other obsolete tags are known. Convert: a special tag that Svelte wrote over several lines is joined into one line, sibling components are no longer put on one line, and the comparison ignores comment layout, an empty `class=""` and an empty pending part. Cli: `braceml migrate` says when a file is left because text sits right against an element, and names a lower-case component (`<data.component>`) a `{const x = $derived()}` declaration and `<enhanced:img>` (read by its plugin before preprocessing) as unsupported.

### Patch Changes

- 5f537cb: Document the setup for SvelteKit 3, where `preprocess` goes to the `sveltekit()` plugin in `vite.config`.
- Updated dependencies [e1801b7]
- Updated dependencies [fae71bb]
- Updated dependencies [db66de4]
- Updated dependencies [46c8bb2]
- Updated dependencies [46cae73]
- Updated dependencies [de9679a]
- Updated dependencies [34ee30e]
- Updated dependencies [b306d55]
- Updated dependencies [3aac202]
- Updated dependencies [1ed7b91]
- Updated dependencies [a30deef]
- Updated dependencies [5f537cb]
- Updated dependencies [b2a9cbd]
  - @braceml/angular@0.6.0
  - @braceml/core@0.6.0
  - @braceml/convert@0.6.0
  - @braceml/html@0.6.0
  - @braceml/react@0.6.0
  - @braceml/vue@0.6.0
  - @braceml/astro@0.6.0
  - @braceml/svelte@0.6.0

## 0.5.0

### Minor Changes

- 861ff83: Add an Angular target. `@braceml/angular` exports `compileAngular(source)`, which prints Angular 17+ templates: `if`, `each` and `switch` become `@if`, `@for` and `@switch`, `@const` becomes `@let`, snippets become `ng-template`s rendered with `ngTemplateOutlet`, `@render children()` becomes `<ng-content />`, and `x={e}` becomes `[x]="e"`. Literal `{`, `}` and `@` in text are escaped, and i18n ICU messages (`{count, plural, …}`, `select`, `selectordinal`) are printed as they are. Angular's own `(event)`, `[prop]` and `#ref` syntax passes through, and Svelte-only features are errors that suggest the Angular form. In the CLI, `-t angular` compiles one file and `braceml build <dir> -t angular [--watch]` writes `x.component.html` next to each `x.component.braceml`.
- 0d07d06: `.astro` files: `braceml fmt` formats their `<template lang="braceml">` blocks, the language server checks them with the astro rules, and `braceml file.braceml -t astro` compiles one file.
- 8d3221e: `braceml check` type-checks a Svelte or SvelteKit project: it runs the project's `svelte-check` on a copy with each `<template lang="braceml">` block compiled, and reports every diagnostic at its line and column in the BraceML source. `--watch` checks again on change. `compileSvelteFile` from `@braceml/svelte` and `originalOffset` from `@braceml/core` map compiled positions back to the source, and the svelte target's source maps now carry columns.
- 4b6fbd7: `braceml check` type-checks Vue projects with their own `vue-tsc` and Angular projects with `ngc`, and reports each error at its line and column in the BraceML source. `compileAngularWithMap` from `@braceml/angular` returns a template with its source map, `transformVue` returns segments, and the vue and angular source maps point at columns.
- ace4a9e: Add components from files to the html target. `compileHtmlFile(path, { components })` from `@braceml/html/node` resolves an upper-case tag such as `Layout` to `Layout.braceml` in the given directories and compiles it into the same render function, with its attributes as data and its children as the `children` snippet. `compileHtmlFileModule` and `braceml page.braceml --module --components <dir>` bundle the components into one standalone module, and a `resolveComponent` option does the same for sources that aren't files. A page becomes async when a component it uses awaits.
- d1fe36a: Add render functions to the html target. `compileHtmlFunction(source)` returns `(data) => html`, and `compileHtmlModule(source)` returns it as a standalone ES module (`braceml page.braceml --module` in the CLI). Blocks, snippets, `@const`, `@html`, `await` and `{expressions}` work, with names read from the data and output HTML-escaped. Upper-case tags call components passed in the data.
- 861ff83: Add a Vue target. `@braceml/vue` exports `compileVue(source)`, which prints Vue 3 templates: `if` and `each` become `v-if`/`v-else` and `v-for` on the branch's element or on a `<template>`, `x={e}` becomes `:x="e"`, `onclick` becomes `@click`, `bind:value` becomes `v-model`, `class:` and `style:` merge into `:class` and `:style`, and snippets passed to a component become named slots rendered with `<slot>`. `@braceml/vue/vite` compiles `<template lang="braceml">` in `.vue` files before the Vue plugin, with source maps and hot reload. `component` is a known tag, so `component :is="view"` needs no `allowUnknownTags`. `fileKind` and `findTemplates` know `.vue` files, so `braceml fmt` and the language server work in them; the language server checks them against the Vue rules. `-t vue` compiles one file in the CLI.

### Patch Changes

- a553398: Fixes from a review of the whole repository:

  - html render functions: names in the data are read from the data even when JavaScript has a global of that name, and may use letters outside ASCII. Text in `pre` and `textarea` that goes through a component's children or a snippet is no longer indented. A spread skips keys that aren't attribute names and `on*` handlers, and a later attribute replaces an earlier one with the same name, as in Svelte. `@render` must call a snippet or function.
  - react and astro: `each … else` reads its collection once, and a `null` collection is empty. A static `style` is split only between declarations, so `url(data:…;base64,…)` is kept.
  - svelte: quotes in a quoted attribute value are escaped only outside its `{…}` expressions.
  - core: triple-quoted text in a file with Windows line endings doesn't keep a `\r` at the end of each line.
  - language-server: `doctype html` is allowed in a `.braceml` file. A JSX template is parsed once to check it.
  - cli: `braceml check` skips `build`, `dist` and `node_modules` only at the project root, reads a `tsconfig.json` with comments and trailing commas, and doesn't read or compile files again whose copy is up to date.

- Updated dependencies [861ff83]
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
- Updated dependencies [ace4a9e]
- Updated dependencies [d1fe36a]
- Updated dependencies [3892655]
- Updated dependencies [861ff83]
- Updated dependencies [3892655]
- Updated dependencies [49de610]
- Updated dependencies [85361b7]
- Updated dependencies [576467b]
- Updated dependencies [a553398]
- Updated dependencies [75b61f1]
- Updated dependencies [f0b7d21]
- Updated dependencies [8f0e6fe]
- Updated dependencies [827be6a]
- Updated dependencies [3892655]
- Updated dependencies [2542cf0]
- Updated dependencies [3892655]
- Updated dependencies [827be6a]
- Updated dependencies [f687802]
- Updated dependencies [861ff83]
  - @braceml/angular@0.5.0
  - @braceml/astro@0.5.0
  - @braceml/react@0.5.0
  - @braceml/core@0.5.0
  - @braceml/svelte@0.5.0
  - @braceml/vue@0.5.0
  - @braceml/html@0.5.0
  - @braceml/convert@0.5.0

## 0.4.0

### Minor Changes

- 421ebfa: Add `braceml agents`, which writes the BraceML reference for AI assistants into the project's AGENTS.md (https://agents.md/).

### Patch Changes

- f87d5f6: `braceml <file>`, `braceml fmt` and `braceml convert` print "Can't read '<file>': file not found." and exit with code 1 when an input file doesn't exist, instead of a Node stack trace.
- @braceml/convert@0.4.0
  - @braceml/core@0.4.0
  - @braceml/html@0.4.0
  - @braceml/react@0.4.0
  - @braceml/svelte@0.4.0

## 0.3.0

### Minor Changes

- f74fa82: Add the React target: `` braceml`…` `` templates in `.jsx` and `.tsx` files, a Vite plugin, and `-t react` in the CLI.
- 6e5f91f: Add a formatter (`braceml fmt`), an HTML converter (`braceml convert`), a Prettier plugin and source maps for the Svelte preprocessor and the React Vite plugin. The language server now works in `.jsx` and `.tsx` templates and can format documents. Multi-line text in `pre` and `textarea` no longer gains indentation.

### Patch Changes

- Updated dependencies [f74fa82]
- Updated dependencies [6e5f91f]
  - @braceml/react@0.3.0
  - @braceml/core@0.3.0
  - @braceml/convert@0.3.0
  - @braceml/svelte@0.3.0
  - @braceml/html@0.3.0

## 0.2.0

### Patch Changes

- Updated dependencies [0bb847b]
  - @braceml/core@0.2.0
  - @braceml/html@0.2.0
  - @braceml/svelte@0.2.0

## 0.1.0

The first version, not published to npm.

### Minor Changes

- 930a016: The `braceml` command: `braceml <file> -t html|svelte -o <file>`. Published from 0.2.0 on as `@braceml/cli`, since npm rejected the name `braceml`.
