# @braceml/cli

## 0.9.0

### Minor Changes

- c34a882: `braceml agents --target <name>` (repeatable: html, svelte, react, angular, vue, astro, server) writes only the sections for those targets; without it the targets come from the `@braceml/*` packages in the `package.json` next to AGENTS.md, and none found writes all. It prints a line when a `CLAUDE.md` next to AGENTS.md doesn't have `@AGENTS.md`.
- 7d08513: `braceml lint [files or folders]` prints the errors and warnings of templates, with no project and no type checker, as text or with `--json`; `-` reads stdin, and `braceml - -t svelte` compiles stdin. `diagnose` takes a `markdown` option.
- fd7be2b: A file with several errors reports all of them in one run. `braceml <file>`, `braceml build` and `braceml fmt` print every error the parser finds, each with its file, line, column and code frame, 20 at most and then a count of the rest; the exit code is unchanged. The printer still stops at its first error. The Vite plugins of svelte, vue, react and astro throw the first error with the others added to its message as `line:col message` lines. New in `@braceml/core`: `parseAll`, which does this, `withOthers` and `MAX_ERRORS`; a `BraceMLError` has an `others` list.
- b7e3d18: `braceml fmt` reads the project's Prettier configuration (`useTabs`, `tabWidth` and `printWidth`), as the Prettier plugin does.
- f3a24dc: `lint(ast, source, { target })` and `diagnose(source, { print, target, allowUnknownTags, filename })` in `@braceml/core`, with `formatDiagnostic`, move the editor's warnings out of the language server, which now calls them. Four warnings are new: a capitalised word that is read as an attribute (`p Hello world`: "Text must be quoted"), a valueless attribute right after an unquoted value (`title=My page`) unless it is an HTML boolean attribute, a filter written with a single `|` (`{body | truncate(10)}`; not on the angular target), and `className` or `htmlFor` on a lower-case element on every target but react. `braceml <file>`, `braceml build` and `braceml check` print the warnings of a template that compiles to stderr with file, line, column and a code frame, and the exit code stays 0. The Vite plugins of svelte (a preprocessor: `console.warn`), vue, react and astro (`this.warn`) report them, and `compileSvelteFile`, `transformVue`, `transformAstro`, `transformBraceML` and `compileJsx` take a `warn` option.
- 7a091de: `braceml migrate` and `braceml build` take `--allow-unknown-tags`. In an Angular project, `migrate`, `build` and `check` accept the selectors with no dash that the project's own `@Component`s declare (`<collapsible>`). `migrate` says to use the flag when it leaves files for an unknown element. `allowUnknownTags` can also be a list of names.
- b111341: `@props` takes types (`title as string`), checked by `braceml check` in server projects; a line that ends with a comma continues the list.

### Patch Changes

- 151b55d: Audit 12-20 R2 follow-up: core finds a `braceml` template after an apostrophe or a lone backtick in JSX text on the same line, and `positionAt` clamps a negative offset to column 1; astro merges the `class:` directives of a component with the class of its spread; the React Jest transform composes the source map of the transformer after it with BraceML's; the language server renames a shorthand key of a `@const` pattern as `{ a: b }`; `@braceml/markdown` is an optional peer dependency of the CLI.
- fd5eced: `braceml lint` compiles a `@props` template with the same `--markdown` converter and `allowUnknownTags` list as its parse, skips `dist` and `build` folders like `check` and `copy-jsx` do, and prints files and problems in a fixed order. `braceml preview` keeps the default of a `@props` prop, lets a declared type win over a guess from an attribute, reads `(() => void)[]` and `{ a: number } & { b: string }` types, reads regexes and `${…}` with a `}` in a string in expressions, and no longer breaks the page for a `--css` file that holds `</style>`.
- fd5eced: `braceml check` no longer passes `--threshold` and `--fail-on-warnings` to `tsc`, `vue-tsc` and `ngc`, skips a dangling link in `node_modules`, copes with a file that became a folder or the other way round, strips empty Eleventy front matter, prints the errors of a template once in `--watch`, and keeps the continuation lines of an `ngc` error. A `package.json` that is not JSON, and an error of the file system, are one line and exit 1. `braceml agents CLAUDE.md` no longer warns about itself. `braceml build --watch` skips dot folders and reads the selectors of components added while it runs.
- fd5eced: `braceml copy-jsx` leaves a symlink out of the copy, so the marker `.gitignore` and the compiled templates can't be written through one to a file outside `-o`, and `braceml check --watch` no longer copies a link to a folder outside the project (or to the project itself) into `.braceml-check/`. `braceml page.braceml -t toString` says "Unknown target" instead of printing `[object Object]`.
- 151b55d: `braceml copy-jsx <dir>` where `<dir>` is itself a symlink or junction copies the real folder, not the link, so the marker `.gitignore` and the compiled templates can't be written into the real source, and an `-o` inside or around the real source is refused when it is named through a link. `braceml build -t angular` reads the project's `@Component` selectors once, not once per template.
- 3187e8a: `braceml check` finds `$app/env/private` and `$app/env/public` on SvelteKit 3 with svelte-check 4.8, by copying the `env.d.ts` that `svelte-kit sync` wrote into its copy of the project.
- dd036cc: `braceml check` on SvelteKit 3 no longer prints Kit's warning that tsconfig.json should extend `$app/tsconfig`.
- 0cec9ab: `braceml check` compiles the BraceML of linked workspace packages it imports, so their templates no longer show up as parse errors and false type errors.
- 6d124d8: The first `braceml check` of a project that uses vitest says to add `.braceml-check` to `test.exclude`, since vitest runs the copied tests too.
- 1416107: `braceml check --watch` on SvelteKit 3 writes the types of `$app/env/*` again when `src/env.ts` changes.
- e54c48d: An expression whose brackets nest more than 500 levels is a compile error with its place, on every Node version and platform. `braceml check` no longer stops with `ENOTDIR` on Linux and macOS when a file became a folder, and copies a file again when its copy has the same size and time. parse5 is 8.1.1, which fixes a denial of service.
- 7c26b4a: `braceml migrate` compares the markup as Svelte keeps it, so it no longer adds or drops the space between two elements or blocks. A file where BraceML can't keep that space is left alone and listed.
- e6b497c: docs: declaration tags, `.braceml-check` in `.prettierignore`
- 9d09358: docs: ESLint with BraceML blocks, lower-case member components, `__tests__` in migrate
- cda53a9: `braceml migrate` groups the files it left as they were by reason, with counts, most frequent first, above the per-file list.
- 85b96dd: `braceml migrate` says to turn off ESLint's `svelte/valid-compile` and unused-variable rules for `.svelte` files when `eslint-plugin-svelte` is used, and tells a lower-case member component such as `<tool.icon />` to be bound to an upper-case name with `{@const Icon = tool.icon}`.
- 876c61f: The steps `braceml migrate` prints say to replace a `svelte-check` script with `braceml check`, and to add `@braceml/prettier-plugin` when the project uses Prettier.
- 68ec89d: The `braceml migrate` refusal for a node that sits right against the one before it says the line, as the other refusals do.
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
- Updated dependencies [272c61c]
- Updated dependencies [6e7b5dc]
- Updated dependencies [5729a73]
- Updated dependencies [7c26b4a]
- Updated dependencies [379a1d0]
- Updated dependencies [84280fd]
- Updated dependencies [926dd3a]
- Updated dependencies [dbe306b]
- Updated dependencies [732fb0b]
- Updated dependencies [28e8642]
- Updated dependencies [fa3f742]
- Updated dependencies [fbd817e]
- Updated dependencies [d3769ca]
- Updated dependencies [f118072]
- Updated dependencies [6221f99]
- Updated dependencies [65f6635]
- Updated dependencies [f34996c]
- Updated dependencies [39c46a4]
- Updated dependencies [e6b497c]
- Updated dependencies [7daacba]
- Updated dependencies [fd7be2b]
- Updated dependencies [f3a24dc]
- Updated dependencies [85b96dd]
- Updated dependencies [68ec89d]
- Updated dependencies [7a091de]
- Updated dependencies [251585d]
- Updated dependencies [b061c77]
- Updated dependencies [1c6a6f1]
- Updated dependencies [9f9af19]
- Updated dependencies [b111341]
  - @braceml/astro@0.9.0
  - @braceml/core@0.9.0
  - @braceml/markdown@0.9.0
  - @braceml/react@0.9.0
  - @braceml/html@0.9.0
  - @braceml/angular@0.9.0
  - @braceml/convert@0.9.0
  - @braceml/svelte@0.9.0
  - @braceml/vue@0.9.0

## 0.8.1

### Patch Changes

- @braceml/angular@0.8.1
  - @braceml/astro@0.8.1
  - @braceml/convert@0.8.1
  - @braceml/core@0.8.1
  - @braceml/html@0.8.1
  - @braceml/react@0.8.1
  - @braceml/svelte@0.8.1
  - @braceml/vue@0.8.1

## 0.8.0

### Minor Changes

- b1b98b6: cli: `braceml check --allow-unknown-tags` accepts any lower-case tag name, for a project whose compiler is set up with `allowUnknownTags`.
- df0e008: cli: `migrate --dry-run` prints a unified diff of each file it would convert, not the whole new text.
- c489df6: Full Markdown in `md` texts with the new `@braceml/markdown` package: pass `markdown: markdown()` to a compiler,
  preprocessor or Vite plugin, or `--markdown` to the CLI. Multi-line `md'''` and `` md` `` texts become headings,
  lists, tables and code blocks at compile time. The react target now keeps the line breaks of text with entities
  inside `pre`, and a line starting with a code fence no longer ends an `` md` `` text.
- fa73121: `braceml migrate` converts Angular projects, with `@braceml/convert/angular`.
- e72e28c: `braceml migrate` converts the JSX inside a tree that stays JSX, and the formatter indents a second template on a line.
- f15875b: `braceml migrate` converts Vue projects, with `@braceml/convert/vue`.
- e044528: All packages: Node 20 or newer is required (`engines.node` is `>=20`); Node 18 reached its end of life.
- 71fa8d0: `@preview { … }`: sample data in a template, which `braceml preview` renders when there is no data file.
- 43fa2ab: `braceml preview` makes up sample data for the names a template reads that no data gives, from what the template does with them, and `--write-data` writes it to `Name.preview.json` to edit. Names still missing are placeholders that behave like data.
- 875ad11: `braceml check` works in React projects, with `--unused` for unused names, and `braceml copy-jsx` writes compiled
  copies of a folder for tools that can't read templates, such as message extractors.
- efe99d6: `braceml migrate` converts React projects, with `@braceml/convert/react`. The React Vite plugin now keeps
  directives such as `'use client'` first.
- c30ff21: `@braceml/cli/check`, `@braceml/cli/preview` and `@braceml/cli/preview-data` are public entry points for editor extensions, and `Mirror` takes an `allowUnknownTags` option.

### Patch Changes

- 0b412ce: core: collecting many parse errors, and finding positions in two large sources that alternate, no longer take quadratic time. cli: an unused import is removed.
- 441b7f9: `braceml check` resolves a path into `node_modules` written against `baseUrl` or in `paths`.
- d4ce7de: cli: `braceml check` names an invalid `tsconfig.json`, repoints `paths` that leave the project also with a `baseUrl`, reports an error in a file outside the project at that file, prints what `ngc` says when it fails without a diagnostic, copies a folder that appears while watching, and skips `.braceml`.
- 6a02962: `braceml check` follows a relative import that leaves the project.
- 7e6130a: `braceml check` works in a package of a monorepo, whose `tsconfig.json` points outside the package.
- d283114: cli: `build --watch` builds a file once for the several events one save raises.
- 5867a9c: cli: `braceml check --allow-unknown-tags` also applies to the Angular templates it builds.
- ee69bff: cli: `braceml copy-jsx` sees an output folder inside the source when the paths differ only in case or separators on Windows.
- 2c3af2d: cli: `copy-jsx` leaves out `.git`, `dist` and `build` folders as well as `node_modules`.
- 571fcaa: cli: a bad or misplaced flag prints one line and exits 2, and a missing or non-folder directory argument is named, instead of a stack trace.
- 759813b: cli: preview data skips `on:` handlers and decodes escapes in script string constants.
- c9fc48c: cli: `fmt --sort-classes` loads the Tailwind sorter once per project and configuration, not once per file.
- 29ac81b: html, cli: a renderer without cache and `braceml preview` record the component files that were missing, and notice when one is written. New `probedComponentFiles` in `@braceml/html/node`.
- 494ce08: `braceml preview` reads the types in a snippet's parameters, and says to add sample data when a template reads props the preview doesn't have.
- 7701ca0: A name that is also an `Object.prototype` member (`constructor`, `toString`, `__proto__`) is looked up by its own property: the react target prints `p constructor="x"` as an attribute, a directive such as `constructor:x` gives the same error as any other unknown one in react, vue, angular and astro, and `braceml preview` makes up a value for a template that reads `toString`.
- 2c34eea: `braceml check` blanks a broken template in the copy of a `.svelte` or `.vue` file with core's `findTemplates`, so a `</template>` in a comment or text of the block no longer leaves the rest of it in the script that is checked.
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
- Updated dependencies [3c40734]
- Updated dependencies [b4df67c]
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
- Updated dependencies [7e6130a]
- Updated dependencies [c73a589]
- Updated dependencies [3bcfd1b]
- Updated dependencies [7669613]
- Updated dependencies [f27d853]
- Updated dependencies [110390f]
- Updated dependencies [fa73121]
- Updated dependencies [031341a]
- Updated dependencies [d0525b5]
- Updated dependencies [ad27803]
- Updated dependencies [2ebb350]
- Updated dependencies [e72e28c]
- Updated dependencies [ec7e144]
- Updated dependencies [e34fbba]
- Updated dependencies [bd7249b]
- Updated dependencies [f15875b]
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
- Updated dependencies [bf126b8]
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
  - @braceml/svelte@0.8.0
  - @braceml/convert@0.8.0
  - @braceml/angular@0.8.0
  - @braceml/vue@0.8.0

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
