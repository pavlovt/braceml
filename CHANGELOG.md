# Changelog

All notable changes to the BraceML repository: the language, the `@braceml/*` packages, the VS Code
extension, the playground, the docs and the release setup. Dates are release dates.

All `@braceml/*` packages share one version (a Changesets fixed group). Each package also has its own
CHANGELOG.md, written by Changesets: [core](packages/core/CHANGELOG.md), [html](packages/html/CHANGELOG.md),
[svelte](packages/svelte/CHANGELOG.md), [react](packages/react/CHANGELOG.md), [cli](packages/cli/CHANGELOG.md),
[convert](packages/convert/CHANGELOG.md), [prettier-plugin](packages/prettier-plugin/CHANGELOG.md),
[language-server](packages/language-server/CHANGELOG.md), [angular](packages/angular/CHANGELOG.md),
[astro](packages/astro/CHANGELOG.md), [vue](packages/vue/CHANGELOG.md), [express](packages/express/CHANGELOG.md) and
[eleventy](packages/eleventy/CHANGELOG.md). `@braceml/markdown` has its own from 0.8.0, its first release.

## Unreleased

### Fixed

- html: an expression whose brackets nest more than 500 levels is a compile error with its place. Before, whether such a template failed, and how, depended on the Node version and the platform, and on Node 20 it could be a `RangeError` while rendering
- cli: `braceml check` on Linux and macOS no longer stops with `ENOTDIR` when a file of the project became a folder since the last run
- cli: `braceml check` copies a file again when its copy has the same size and the same time, so a change made right after a copy is not missed
- convert, markdown: parse5 8.1.1, which fixes a denial of service
- astro: `compileAstro` can be imported in a browser without a bundler that removes unused code. The integration loads its Vite plugin, which needs `node:path`, when Astro sets it up
- playground: `vite dev` starts the page again. A path with no language got a slash at its end, so SvelteKit did not answer `/_app/env.js`
- js-yaml 4.3.3 and ws 8.23.4, which come with Eleventy and each fix a denial of service

### Docs

- The documentation on the website has the layout that the documentation of every project has: the navigation with a search (and advanced search) on the left, the theme button at the top right.
- playground: the code blocks of the language guide on the website are highlighted, BraceML included
- playground: the compiled output on the website is highlighted too, as you type
- playground: the website publishes the docs for AI tools: llms.txt, llms-full.txt and a Markdown copy of each documentation page, which the docs page points to
- playground: the playground and the Convert HTML page on the website have a search button in the header (also Ctrl+K), which searches the documentation

### Infrastructure

- ci: the workflow passes again: a test that named a folder of one machine, tests that only held on Windows and a timing bound too tight for a CI runner are fixed
- deps: a pnpm override raises `domutils` (through Eleventy and Astro) to 4.1, for two high advisories
- root: TypeScript 6.0.3, as the playground and the examples use; `braceml check` tests with `baseUrl` say `ignoreDeprecations: "6.0"` on TypeScript 6 (audit 12-20 WP26)
- ci: `prettier --check .github` runs in CI as well as in the release, every workflow job has a `timeout-minutes`, and `@braceml/svelte/eslint` and `@braceml/language-server` have paths in tsconfig.json and vitest.config.ts (audit 12-20 WP27)
- release.yml: the `publish` job installs with `--ignore-scripts`, so no dependency's install script runs in the job that holds the npm identity token (audit 12-20 WP7)
- deps: pnpm overrides raise `css-what` (through `svgo`, from Astro) to 8.1.0 and `cookie` (through SvelteKit 2) to 0.7.2, for three and one Dependabot alerts. The SvelteKit alerts are fixed in 3.1.1; the pnpm lock already has 3.4.1, and only `examples/sveltekit`, which tests SvelteKit 2, stays on 2.70.4, which has no fix.
- scripts: `pnpm eval:agent`, an optional eval (not in `pnpm test` or CI) that asks a model through the Anthropic API for about 30 templates per target from docs/llms.txt alone, runs the answers through `braceml lint --json` and reports the pass rate and the most frequent messages; it costs API tokens, and `--dry-run` prints the prompts without a key (roadmap 30 step 8).

### Docs

- docs: `server.md` says that a key of the data or the globals shadows JavaScript's own globals in a template (`process`, `Math`, `JSON`; pass picked keys, never a visitor's object) (audit 12-20 WP1)
- docs: fourth audit and security review ([audit-2026-12-20.md](docs/audit-2026-12-20.md)), and its fix plan ([audit-2026-12-20-plan.md](docs/audit-2026-12-20-plan.md)): the security section was run before the plan, and every other finding is run by the test of its work package.
- docs: `language.md` section 3.5 says a regular expression literal outside brackets is recognised by filters, so a `->` inside it is not a filter; the old sentence said the opposite (audit 12-20 WP28)
- docs/llms.txt: text may be double-quoted, and an apostrophe in `'…'` text is listed as a common mistake with the three fixes (roadmap 30 step 5).

### Added

- eleventy: the plugin takes an `indent` option and watches each `components` directory, so a changed component outside `_includes` rebuilds in `--serve`/`--watch` (audit 12-20 WP25)
- svelte: `@braceml/svelte/eslint` is an ESLint processor for `.svelte` files with BraceML blocks. ESLint lints a copy with the blocks compiled and every message is moved back to its line and column in the BraceML source; a syntax error is reported as `braceml/syntax` (roadmap 27).
- cli: `braceml agents --target <name>` (repeatable) keeps only the target sections of the reference; without it the targets come from the `@braceml/*` packages in the `package.json` next to AGENTS.md, and none found keeps all. It also says when a `CLAUDE.md` next to AGENTS.md doesn't have `@AGENTS.md` (roadmap 30 steps 7.1 and 7.3).
- cli, core: `braceml lint [files or folders]` prints the errors and warnings of templates in .braceml, .svelte, .vue, .astro, .jsx and .tsx files, with no project and no type checker; `-` reads stdin, `-t` sets the target, `--json` prints `[{ file, line, column, endLine, endColumn, severity, message }]`, `--fail-on-warnings` exits 1 on a warning. `braceml - -t svelte` compiles stdin. `diagnose` takes a `markdown` option (roadmap 30 step 6).
- cli, core, svelte, vue, react, astro: a file with several errors reports all of them in one run. `braceml <file>`, `build` and `fmt` print every parser error with its code frame, 20 at most and then "N more errors"; the Vite plugins throw the first error with the others as `line:col message` lines in its message. `parseAll`, `withOthers` and `MAX_ERRORS` are new in core (roadmap 30 step 2).
- core, html: `@props` takes a type after a name, `title as string, subtitle? as string, items as Item[] = []`. A typed prop with no `?` and no default is required. The renderer drops the types, so its output is unchanged (roadmap 17, audit 12-18 WP21).
- cli: `braceml check` type-checks server views with the project's `tsc`: expressions against the declared types, and each component call against its `@props`. `--components <dir>` says where the components are; in an Eleventy project they are in `_includes` of the input folder, and a page's front matter is skipped.
- html: `compileHtmlCheck`, a view as TypeScript for checking.
- cli: `braceml preview` makes up values from the declared types.
- language-server: completion shows each prop's type.
- tree-sitter, vscode: the type after `as` is highlighted. The VS Code extension is 0.3.0.
- zed: the extension uses the grammar that reads the type after `as`, and is 0.3.0. ([b111341])
- cli: the first `braceml check` of a project that uses vitest and has tests says to add `.braceml-check` to `test.exclude`, since vitest doesn't read `.gitignore` and runs the copied tests too (WP17).
- core, svelte, html, react, angular, astro: `@const x = $derived(…)` (or `$derived.by`, `$state`, `$state.raw`) prints Svelte 5.56's `{const x = …}` declaration tag; the other targets report the rune as an error (WP19).

- cli: `braceml migrate` and `braceml build` take `--allow-unknown-tags`, and in an Angular project `migrate`, `build` and `check` accept the selectors with no dash that the project's own `@Component`s declare (`<collapsible>`); `migrate` says to use the flag when it leaves files for an unknown element. `allowUnknownTags` in `core` and `angular` can also be a list of names (29.1)
- convert: `braceml migrate` converts a React `.map` inside an HTML element whose callback returns a condition (`c ? <a key={k}/> : <b key={k}/>`, `c && <a key={k}/>`) or starts with `if (c) return null;` guards, to `each` with an `if` inside, when every element it renders has the same key and the key is safe to read for the items that render nothing (29.1)
- convert: `braceml migrate` converts an Angular `@if ({ a: x | async }; as v)` (the object literal goes in parentheses) and a `@for` header with `let last = $last` (also `$first`, `$even`, `$odd`, `$count`), which becomes an `@const` line first in the loop (29.1)
- convert: `braceml migrate` converts a comment between the branches of a Vue `v-if` chain, a `v-for` on the same element as `v-if`, `v-else-if` or `v-else` (an `each` inside the `if`), an Angular `@for` with `track i; let i = $index`, an empty Angular `class=""`, and a Svelte file with `<svelte:options>` above or below the markup (29.1)
- convert: React: a blank `//` line in a comment no longer makes the comments after it "lost", a comment before the expression of an attribute value and above a `const` of a `.map` or a render prop is kept, a `//` comment inside an expression in a text becomes a multi-line `'''` text, and a line break inside the `${…}` of a template literal is joined unless joining changes the code. 20 trees of the trials are converted (29.1)
- convert: `braceml migrate` converts a Vue `<slot>` with fallback content or other props, and a slot template whose props aren't `{ a, b }`, whose name has a dash or is dynamic, that has a `v-if` (with no comment between the branches, no `v-for` and no `key` on it), or that sits in a lower-case component (`i18n-t`), writing Vue's own `slot` and `template #x` elements, which the Vue target passes through; the check that the BraceML compiles back to the same template no longer treats a `<template v-if>` around a slot template as the same (29.2)
- convert: `migrate` converts a Vue `<component :is="x">` to `component is={x}` instead of leaving the file, with its attributes, `v-bind`, `v-if`, `v-for`, children and slot templates (29.2)
- convert: `braceml migrate` converts a React `<Fragment key="a">` (a key that is a string) to `key "a" { … }`, and a component whose name starts with an underscore (`<_Chat>`), which BraceML can't read as a tag: `const Chat = _Chat;` goes after the imports, for an import or a function declaration of the file (NextChat: 3 files left, from 4) (29.1)
- react: a `// @ts-expect-error` or `@ts-ignore` comment in a `tag(` … `)` group is printed on its own line above the attribute after it, and each attribute of that element on a line of its own, so the directive covers the same attribute in the compiled file (29.2)
- convert: `braceml migrate` converts a React tree that has a `@ts-expect-error` or `@ts-ignore` comment above an attribute, or a `{/* @ts-expect-error */}` child above an element whose opening tag is on one line, and refuses it when the directive would cover other code in the compiled copy; 12 of the 18 trees of the trials with such a comment are converted (29.2)
- core, cli, svelte, vue, react, astro, language-server: `lint` and `diagnose` in `@braceml/core` give the editor's warnings to every tool, and four are new: a capitalised word read as an attribute (`p Hello world`), a valueless attribute after an unquoted value (`title=My page`), a filter written with `|` (`{body | truncate(10)}`, not on angular) and `className` or `htmlFor` on a lower-case element outside react. `braceml <file>`, `build` and `check` print the warnings of a template that compiles to stderr with file, line, column and code frame (the exit code stays 0), and the svelte, vue, react and astro plugins report them (roadmap 30, step 1)
- svelte, react, vue, angular, astro, html, express, eleventy: each package ships the BraceML AI reference as `dist/llms.txt` (a copy of docs/llms.txt), named in its README (roadmap 30 step 7.2).

### Changed

- core, html, react: errors name the BraceML fix for what other languages write: `<div>` and `<!-- -->`, Svelte blocks (`{#if x}`, `{:else}`, `{@render f()}`), `for`, `elif` and `render` as a tag, `img {src}` and other void elements, `p 'a' + b`, `p= name`, and `input ' Name'` (put the text on its own line). The messages only; no input changes between valid and invalid. `voidChildrenError` is new in core (roadmap 30 step 4).
- core: four inputs that parsed, mostly into the wrong output, are errors: a text closed by `'` or `"` with a letter or digit right after the quote (`p 'It's fine'`, and also `p { 'Hello'em 'x' }`, where the element touches the text: put a space between them), `each item in items` and `each item of items`, a comma between attributes in a group (`a(href="/", title="x")`, `a(href=/, title=x)`), and `input (` with the group on the next lines. Each message says the fix (roadmap 30 step 3).
- convert: an empty fragment (`return <></>;`) and a list item without a key stay JSX; `docs/react.md` says why (`null` is not the same element, and a made-up key changes the code) (29.1)
- core, svelte, vue, angular, html: a block body whose children mix text with other nodes prints the whole body on one line, nested elements included, as the children of such an element do, so the page has exactly the spaces inside the quotes (react already did). Before, `if a { 'x' b 'y' }` showed `x y`, and `if a { 'x' div { b '1' i '2' } }` printed the `div` with a space before it in Svelte and the html target. In the trial projects this changed the page of 2 of 1020 migrated templates, both by one space around a `&nbsp;` or a `·` (29.2)
- cli: `braceml migrate` groups the files it left as they were by reason, with counts, most frequent first, above the list (29.1).
- convert: the React converter binds a lower-case member of an import, such as react-spring's `<animated.div>`, to an upper-case name (`const AnimatedDiv = animated.div;`) so it converts, and writes a quote in the text of JSX in an attribute as an entity (`&apos;`, `&quot;`) instead of leaving the tree as JSX (29.1)
- convert: `braceml migrate` joins an expression written over several lines in a Vue or Angular template (an object in `:style`, a conditional in `{{ … }}`, a `v-if`, `@if` or `@for` header) when no string or template literal has a line break in it, instead of leaving the file as it is for any quote or `//`; a `//` comment, a block comment over lines, a template literal over lines and a line break between statements (also after `++` or `--`) are still refused, and the check that the BraceML compiles back to the same template now compares the whitespace inside a string in a Vue expression exactly (29.1)
- cli: the refusal for a node that sits right against the one before it says the line (WP19).
- core: `@props` goes on to the next line while a bracket is open or when a line ends with a comma. Before, a trailing comma was dropped, so a line that follows one now joins the list.
- cli: `braceml fmt` reads the project's Prettier configuration (`useTabs`, `tabWidth` and `printWidth`), as the Prettier plugin does, so it no longer rewrites tabs to spaces in a project that indents with tabs (WP17).
- cli: the steps `braceml migrate` prints for you to finish by hand say to replace a `svelte-check` script with `braceml check`, and to add `@braceml/prettier-plugin` when the project uses Prettier (WP17).
- convert: `braceml migrate` converts `{const x = $derived(…)}`; `{let …}` and a `{const}` without a rune are still refused, with what to write (WP19).
- cli, convert: `braceml migrate` says to turn off ESLint's `svelte/valid-compile` and unused-variable rules for `.svelte` files when `eslint-plugin-svelte` is used, and tells a lower-case member component such as `<tool.icon />` to be bound to an upper-case name with `{@const Icon = tool.icon}`, not to use the deprecated `<svelte:component>` (WP18).

### Fixed

- eleventy: audit 12-20 final: an error thrown while a page renders (a template expression that fails) names the page file, where only compile errors did. Also: the tree-sitter scanner reads a comment inside the brackets of a `@props` type (`{ x: string // it's }`) as part of the type, and the playground docs page's link renderer and the VS Code preview's webview options are in their own modules, with tests (WP7).
- core, markdown: audit 12-20 final: an expression as an attribute name in raw HTML of an `md` text (`<a {x}>`) is an error like `<{x}`, where it printed an attribute `braceml0braceml=""`; the raw-text check of `script` and `style` no longer rejects a text that ends with the start of the closing tag at the end of a branch of an `if`, `switch` or `key` that is the last thing in the element (`script { if x { 'a = b <' } }`); `positionAt` clamps an offset past the end of the text to the end, with its column
- core: audit 12-20 final: more of what a template prints inside `script` and `style` is checked for the element's own closing tag: a block comment (`script { /* </script> */ }` printed `<!-- </script> -->` in the script), and the id, classes and unquoted attribute values of an element in it (`script { a href=</script/ }`); a `script` inside a `script` and a `style` inside a `style` are errors, and so is script text that leaves `<!--` and `<script` open (`script '<!--<script>'`), where a browser reads past the `</script>`. docs/server.md and docs/language.md say that the check is per file: a component that prints its children in a `script` is not checked
- core: `classNames` reads an unquoted object key only where clsx does: not in a `${…}` hole after a value, and not in an object nested in an object value (audit 12-20 WP23 follow-up)
- html: the server renderer reads the names of a destructuring default or computed key in an `each` or `then` pattern, and is async when such a default awaits; `class:on="{flag}"` and `style:color="{c}"` keep the value of the expression, so `false` drops them; component children print as an element's do, with no space added before `!`; a bare `Card class` passes `class` as `true`; `@const x = $derived(…)` works in a preview; the errors of a component that isn't defined, a snippet that returned a promise and a dynamic void element name the file and line; a hyphen in the name of a component that is read from the data (`My-Card`) and a key of an `each` that isn't JavaScript are errors at their place, not a subtraction or a `SyntaxError` (audit 12-20 WP11)
- html: `compileHtmlCheck` keeps the declared props and `children` when `...rest` has a type, keeps the type of an awaited value, reports a mistake in the default of a typed prop once and a type named like its prop at the type, checks the key of an `each`, and imports a component by a path that doesn't depend on the case of a drive letter (audit 12-20 WP11)
- express: a view in a folder whose name starts with two dots (`views/..sub/`) is inside the views directory (audit 12-20 WP11)
- core: a tagged template after an apostrophe or a lone backtick in JSX text on the same line (`<p>It's {braceml`b 'x'`}</p>`) is found again: a quote inside a word and a backtick after a word and a space are text, not the start of a string (audit 12-20 R2 follow-up)
- core: `positionAt` with a negative offset gives column 1, not a negative column (audit 12-20 R2 follow-up)
- astro: `Card class:on={x} {...props}` merges the class of the spread into its `class:list`, as an element does, since Astro makes a component's `class:list` its `class` and so drops the spread's (audit 12-20 R2 follow-up)
- react: the Jest transform composes the source map of the transformer after it (`@swc/jest`, `babel-jest`, `ts-jest`) with BraceML's, so a stack trace points into the file and not into the compiled code (audit 12-20 R2 follow-up)
- language-server: renaming `a` in `@const { a } = obj` gives `@const { a: b } = obj`, which reads the same key, not `{ b }` (audit 12-20 R2 follow-up)
- playground: Vue, Angular and Astro are targets, and the "English only" note of the docs page has the language of the page, not `bg` (audit 12-20 R2 follow-up)
- vscode: snippets for `javascriptreact` and `typescriptreact` (`braceml`, `import-braceml`, `braceml-component`) (audit 12-20 R2 follow-up)
- cli: `@braceml/markdown` is an optional peer dependency, which `--markdown` needs (audit 12-20 R2 follow-up)
- cli: `braceml copy-jsx <dir>` where `<dir>` is itself a symlink or junction copies the real folder, not the link, so the marker `.gitignore` and the compiled templates can't be written into the real source, and `-o` inside or around the real source is refused; `braceml build -t angular` reads the project's `@Component` selectors once, not once per template (audit 12-20 WP3 follow-up)
- core: the text of `script` and `style` is raw, and its closing tag (`</script`, `</style`) is looked for in the joined text of texts that print next to each other, also across `@const`, `@debug`, comments and snippets, so `script { '</scr' 'ipt>' }` is an error like `script '</script>'`; a text that ends with the start of the tag (`</scr`) before a block, `@render`, `@html` or a component, or at the end of a block's body, is an error too; a `script` or `style` tag in mixed case (`sCRIPT`) is an error in every target, write it in lower case (`Script` stays a component) (audit 12-20 WP2)
- core: `format()` printed an inline backtick text that holds a line break as a broken block and threw "formatter changed the template"; it is now kept as written (audit 12-20 WP14)
- core: `format()` dropped a comment in a one-line attribute group (`div(/* c */ x={1}) { p 'hi' }`); the element now keeps its group, and the formatter's tree check includes group comments (audit 12-20 WP14)
- core: `format()` threw when a long head had an unquoted attribute ending in a comma (`href=https://x.com/a,b,`): such a head is no longer wrapped into a group (audit 12-20 WP14)
- cli: `braceml copy-jsx` leaves symlinks out of its copy, so the marker `.gitignore` and the compiled templates can't be written through a link to a file outside `-o` (audit 12-20 WP3)
- cli: `braceml check --watch` no longer copies a link to a folder outside the project, or to the project itself, into `.braceml-check/` (audit 12-20 WP3)
- cli: `braceml page.braceml -t toString` (or `valueOf`, `constructor`) says "Unknown target" instead of printing `[object Object]` or crashing (audit 12-20 WP3)
- convert: `braceml migrate` reads a Svelte special tag or snippet header with the shared scanner (a regex with `//` or a quote, a `}` in a regex or comment); Vue's `<template #children>` and `<slot name="children">` stay Vue's own elements; Angular's `attr.x="{{ … }}"` keeps `attr.` where the target would not add it (audit 12-20 WP19)
- core: `findTemplates` skips a `<script lang="ts" generics="T extends Record<string, unknown>">` whose attribute holds a `<`, and no longer takes `<template-card lang="braceml">`, a `lang` whose quotes don't match, or `data-lang="braceml"` for a template (audit 12-20 WP12)
- core: the `braceml` tagged templates of a `.jsx` or `.tsx` file are found with `walkCode`: one after a `'https://…'` on the same line is found, one inside a comment, a string or a regex is not (audit 12-20 WP12)
- core: `@const x = $state<Item[]>([])` and `$derived<number>(…)` are runes: the svelte target prints `{const …}` and the other targets report them (audit 12-20 WP12)
- prettier-plugin: a Tailwind sorter that can't be created (an unreadable stylesheet or config) no longer fails every format: the file is formatted without sorting and the failure isn't cached; a `<template lang="braceml">` with an opening tag longer than 200 characters is no longer handed to the Svelte embed (audit 12-20 WP22)
- react: a warning of the Vite plugin points at its line and column in the file, also after an escaped backtick; the generated import goes after the comments at the top of the file, so a `// @ts-nocheck` pragma stays first; `await` of `NaN` shows its value instead of staying pending (audit 12-20 WP22)
- core: in an `md` text, a backtick run that no later run of the same length closes is text, all of it, as in CommonMark: an opening run of three with a closing run of two is no longer a backtick and a code span, and `{x}` after such a run is an expression again. Many unclosed runs take linear time; a run of 100,000 backticks took 40 seconds (audit 12-20 WP6)
- core: in an `md` text, the private-use characters U+E000 to U+E003 written in the text (an icon font's glyphs) are printed as written: U+E002 and U+E003 no longer become `&#123;` and `&#125;`, and U+E000, digits and U+E001 are no longer read as an expression, which printed the value of another one. The inline Markdown counts its levels and keeps the text as written past 200, instead of relying on an argument that each kind nests once, which was wrong (audit 12-20 WP6/WP5 follow-up)
- core, markdown, html: audit 12-20 WP5/WP9 follow-up. core: a template that writes the characters `\0` or `\x01` itself, even as `\x0112\x01`, keeps them, and the digits between them, when the output is tracked for a source map (the Svelte preprocessor, the Vite plugins, `braceml check`): a source map mark now holds a random key, and `leadingMark` is the one reader of a mark outside core, used by the html renderer; the inline Markdown of an `md` text deep in a template nests only the levels the template has left, so the whole stays within 200. markdown: the private-use characters U+E002 and U+E003 written in an `md` text, such as the glyphs of an icon font, are printed as written, not as `&#123;` and `&#125;` or `{` and `}`: the braces of code are hidden as two characters the text doesn't hold (`markdownCodeMarks` in core)
- core: `classNames` and `braceml classes` list the unquoted keys of an object in `class={…}` (`class={{ flex: on, hidden: !open }}`), so Tailwind no longer drops those classes (audit 12-20 WP23)
- html: with `strict`, a key of the data that starts with `$$`, or is named `arguments` or `eval`, is no longer read by the compiled code, so JSON data can't print unescaped markup or break a render (audit 12-20 WP1)
- html: the compiled code no longer reads `Object`, `Error` or `console` by name, so a data key of that name can't replace them, and `@props Object` no longer crashes (audit 12-20 WP1)
- html: `undefined`, `NaN` and `Infinity` can no longer be replaced by data, with or without `strict` (audit 12-20 WP1)
- html: a `class` value that holds itself or is nested more than 1000 arrays deep is an error naming the file and line, not a stack overflow; an array literal as deep as a template can hold (200) prints as before (audit 12-20 WP1)
- html: `componentResolver` refuses a component file that is a link out of its directory and a name that holds a path, reads the file whose real path it checked, and its errors are a `BraceMLError` at the component's tag in the template that uses it (audit 12-20 WP4)
- angular: `td colspan={n}`, `div role={r}` and other HTML attributes that Angular's DOM schema has no property for print `[attr.x]` instead of `[x]` (NG8002); `online={x}` and `once={x}` on a component are inputs, only `on` + a DOM event name is an event (audit 12-20 WP10)
- angular: `@const x = 1, y = 2` is an error, not an invalid `@let`; `class:on="{x}"` is read as `class:on={x}`; an ICU message may start with any expression (`{items().length, plural, …}`); `@render` takes the snippet of that name in its own scope; `compileAngular` reports every error of a template (audit 12-20 WP10)
- react: `class:name={a || b}` and `{a ?? b}` test the whole expression; an `if`/`else if` test that is `?:` is read as one; a `style:` written before `style=` is kept next to a spread and wins over `style=` wherever it is written (audit 12-20 WP8)
- react: `@debug` is valid TypeScript (`{void console.log({ x })}`) and takes a member expression or a list; a generic snippet written `<T,>` no longer prints `<T,,>` (audit 12-20 WP8)
- react: `svelte:element` keeps each `@ts-expect-error` above its own attribute (one above `this={tag}` is an error); a component with `@const` and snippets is printed inside the function that declares the `@const`s, so its snippets read them (audit 12-20 WP8)
- react: `style` declarations are split with `skipBalanced` (a template literal in `{…}` is one piece); `each` tells `[a, b][i]` and `({ length: 3 })` from an array or object literal (audit 12-20 WP8)
- astro: `await a ? b : c` awaits the whole expression; `style:` before `style=` is kept next to a spread; `if` with a `?:` test; `@const` + snippets as in react (audit 12-20 WP8)
- astro: a `class:list` next to a spread or a `class:` directive is part of the one `class:list` printed, not a second one; `@render` of a name that is a snippet only in another scope renders the slot (audit 12-20 WP8)
- core: `@html` in a void element (`img { @html raw }`) is the void element error in vue, angular, react and astro; text next to an element at the root of a template is printed on one line, as inside an element; the markup printer skips a `@preview` node (audit 12-20 WP8)
- vue: a single quote in a `class:` or `style:` name is escaped, so Tailwind names like `after:content-['*']` compile; `online={x}` on a component is the prop `online`, not the event `line` (on a component only a DOM event name after `on` is an event); `svelte:element this="h{level}"` prints `:is` with the interpolation (audit 12-20 WP9)
- vue: an `each … else` reads the collection once, so a generator or other iterator no longer shows the `else` next to its items (audit 12-20 WP9)
- vue: `:style` with no value joins `style:` directives, `:class` with no value next to a class binding is an error instead of a duplicate attribute, and a `style` between two spreads sits inside the merged `v-bind` so the later spread wins; `bind:value="foo"` and `bind:value="{foo}"` bind `foo`; the `@render` error no longer suggests `@const`; a literal `{{` in text is printed as entities (audit 12-20 WP9)
- angular, vue, core: audit 12-20 WP9/WP10 follow-up, three regressions of the fixes above. angular: `input maxlength={n} [(ngModel)]="v"` (also `minlength`, `formControl`, `formControlName`) prints `[maxlength]`, not `[attr.maxlength]`, which Angular's `MaxLengthValidator` (`[maxlength][ngModel]`) does not match, so the validation was off with no error. vue: `each users as u (u.name) { … } else { … }` keeps the item type (`[].concat(Array.from(…))`, no cast), so `vue-tsc` no longer reports TS18046 on `u`. core: `braceml lint` and the Vite plugin's `warn` say that `Dialog onsave={f}` (vue) and `app-dialog onsave={f}` (angular) are a prop and an input, not the event `save`; `DOM_EVENTS` is the one list of DOM event names of both targets (Vue gains `compositionstart`, `visibilitychange` and others, Angular `command`)
- convert: `braceml migrate` for React no longer turns `Array.from(rows, fn)` into a loop that throws for an array-like (it writes `each Array.from(rows)`), no longer uses a hoisted alias such as `animated.div` or `_Card` where a parameter or local of that name hides it, keeps the property of `<Icons._Arrow />`, reads `<_UI.button />` as a member of the import, and no longer corrupts `import { type Fragment, useState }`; `sameReactCode` no longer calls these the same (audit 12-20 WP13)
- markdown: a `<style>` or `<script>` in a full Markdown text no longer turns the `{expr}` expressions after it into literal text, and the braces of a code span in its text no longer leak private-use characters (audit 12-20 WP5)
- markdown: an expression that holds `</script` or `</style` inside a `<script>` or `<style>` is an error, as in a BraceML `script` text (audit 12-20 WP5)
- markdown: literal text such as `bRaCeMl0bRaCeMl` is no longer read as the placeholder of an expression, however it is spelled (`&#98;RaCeMl0&#98;RaCeMl`, `&#x62;`, in text, a link destination or title): the text is converted twice with two different placeholders, and again with longer ones if an expression comes back a different number of times; a comment keeps its `{expr}` (audit 12-20 WP5)
- playground: links on the docs page are HTML-escaped, and only http, https, mailto and `#` links are links (audit 12-20 WP7)
- playground: two headings with the same text in the docs page get unique ids (`-2`, `-3`), so the table of contents can't throw on a duplicate key (audit 12-20 WP26)
- scripts: `eval-agent` runs a target given twice once, times out an API call after 120 s, keeps the paid-for answers when one call fails, and prints a message with a backtick correctly in report.md; `render-example` splits the example on CRLF as well as LF (audit 12-20 WP26)
- cli: `braceml lint` gives the `@props` printer the same `--markdown` converter and `allowUnknownTags` list as the parse, skips `dist` and `build` folders like `check` and `copy-jsx`, and prints files and problems in a fixed order (audit 12-20 WP17)
- cli: `braceml preview` keeps the default of a `@props` prop and lets a declared type win over a guess from an attribute; it reads `(() => void)[]` and `{ a: number } & { b: string }` types, regexes with a quote and `${…}` holding a `}` in a string; and a `--css` file holding `</style>` no longer breaks the page (audit 12-20 WP17)
- language-server: completion and hover no longer stop working after a text with a quote inside `{…}` or after a `)` that ends a group, and `doctype ` offers no attributes (audit 12-20 WP20)
- language-server: quick fixes are read from the diagnostic's own line in its template, offered only where the result parses, and no longer write `li(> p {name})` or touch a `.tsx` line outside the template; a backtick text after a void element is moved too (audit 12-20 WP20)
- language-server: go-to-definition survives a `file:` URI that is not a path, and no longer takes the original name of `import { X as Y }` or a type import (audit 12-20 WP20)
- language-server: `@const` with a destructuring default or a type annotation, and rename (it keeps object keys, writes `{ name: other }` for a shorthand), follow the names correctly; folding no longer starts at an attribute of a chained element; `@render` completion offers generic and inline snippets; a request that throws is logged, not sent to the client (audit 12-20 WP20)
- cli: `braceml check` no longer passes `--threshold` and `--fail-on-warnings` to `tsc`, `vue-tsc` and `ngc`, skips a dangling link in `node_modules`, copes with a file that became a folder or the other way round, strips empty Eleventy front matter, prints a template's errors once in `--watch`, and keeps the continuation lines of an `ngc` error (audit 12-20 WP18)
- cli: a `package.json` that is not JSON and an error of the file system (`ENOTDIR`, `EISDIR`) are one line with exit 1 (audit 12-20 WP18)
- cli: `braceml agents CLAUDE.md` no longer warns that CLAUDE.md lacks `@AGENTS.md` (audit 12-20 WP18)
- cli: `braceml build --watch` skips dot folders and reads the selectors of components added while it runs (audit 12-20 WP18)
- core: `@props x =` (an empty default) is an error and the quoted-name hint is a valid line; a string after a `// note` and a trailing comma in `@props` stays in the list; an `md` backtick text is closed only by a backtick followed by nothing, a `}` or a comment, no longer by a line that starts with a code span, and its end is found in linear time; `lint` no longer warns on `div {.box}` or `button {Icon}` or across the lines of a `tag(` … `)` group, and reports `.w-1.5` once per class; a filter chain with a `//` comment keeps its closing bracket; error recovery skips a `"""` text; the code frame of an offset outside the source keeps its caret in the line (audit 12-20 WP15)
- svelte: a space the template ends with (`'Hello '</template><strong>`) is no longer dropped from the compiled markup (audit 12-20 WP16)
- core: `joinWithMap` keeps source-map segments for an indented first line, for text after `</template>` on the same line and for the end of the file; `originalOffset` takes an optional `source` to stay on the line (audit 12-20 WP16)
- svelte: `@braceml/svelte/eslint` clears a file's earlier run, reports each BraceML syntax error with its reason, keeps messages on their source line, maps the end of the file, reports template lint warnings as `braceml/lint` warnings, and lints the copy under the file's own name (audit 12-20 WP16)
- vscode: the preview panel gets `localResourceRoots: []` (audit 12-20 WP7)
- vscode: the preview's time limit holds for every render in flight: an answer to an earlier render no longer cancels the limit of a later one that hangs (audit 12-20 WP21)
- vscode: a slow external address no longer opens or re-points a preview panel for a server that a newer request, or closing the panel, already closed (audit 12-20 WP21)
- vscode: the grammar highlights a bare `#id`, an attribute group after type arguments or an arbitrary-value class (`List<User>(`, `.w-[100px](`), a `{…}` expression over several lines in `'''` and backtick texts, and multi-line `@props` defaults with `[` or `(`; backtick is an auto-closing and surrounding pair; the preview button shows for .svelte, .vue, .astro, .jsx and .tsx files too (audit 12-20 WP24)
- tree-sitter, zed: `{...props}` and `{@attach fn}` are highlighted as JavaScript; in Zed, backtick is an auto-closing pair (audit 12-20 WP24)
- convert, cli: `braceml migrate` converts a Svelte or Vue block with text right next to an element (`{#if a}<Icon />OK{/if}`, `{{ t }}<br>` in `<template v-for>`); a Vue file is still refused when this is at the top of the template (29.2)
- convert: `braceml migrate` keeps the spaces at the edge of a Vue or Angular block body that sits in a line with text (`<template v-if="b"> · </template>` is `' · '`), and refuses a file where they would be lost (29.2)
- convert: a no-break space is content, not whitespace, in the Svelte, Vue and Angular converters and in the check that the BraceML compiles back to the same markup (`<p>&nbsp;y</p>` is not `<p>y</p>`) (29.2)
- convert: `braceml migrate` leaves a Vue file as it is, and says why, when a `<template v-if>`, `<template v-for>`, slot or the top of the template has a text right next to an element with no space (`{{ t }}<br>`): BraceML prints a block body one node per line, which would add a space. Put a space between them, or both in an element (WP23).
- convert: `braceml migrate`'s check no longer refuses a Vue file only because `:class` or `:style` sits after `v-bind="obj"` in the source and before it in the BraceML output; Vue merges them, so their place doesn't matter (WP23).
- convert: `braceml migrate`'s check no longer refuses a Vue file only because slot props are written `{toggle, open}` and compile back as `{ toggle, open }` (WP23).
- convert: `braceml migrate` keeps a Vue event that is not all lower case (`@pageChanged`, `@update:modelValue`) as Vue writes it, instead of `onpageChanged={…}`, which compiles to a prop `:onpageChanged` that is not the `onPageChanged` listener (WP23).
- convert: `braceml migrate` no longer joins a multi-line arrow function or event handler whose line breaks separate statements into one line that does not parse (`() => { a = 1 b = true }`); a Vue or Svelte file with one is left as it is and listed, and the Vue round-trip check sees the break (WP22).
- cli: `braceml check --watch` on SvelteKit 3 writes the types of `$app/env/*` again, and copies them to the checked copy, when `src/env.ts` changes (WP22).
- tree-sitter, zed: a quote in a `//` comment after a special tag no longer opens a string (WP22). ([e63826e])
- core, html, react, vue, astro, convert: an empty `class=""` on a component is kept, so the component receives `class: ''` as the original Svelte does; `braceml migrate`'s check notices a component whose empty class went missing (WP19).
- convert: `braceml migrate` no longer adds or drops the space Svelte keeps between two elements or blocks; a file where BraceML can't keep it is left alone and listed (WP18).
- cli: `braceml check` on SvelteKit 3 no longer prints Kit's warning that tsconfig.json should extend `$app/tsconfig`.
- cli: `braceml check` finds `$app/env/private` and `$app/env/public` on SvelteKit 3 with svelte-check 4.8 (WP18).
- convert: `{#await p then v}` becomes `await p then v { }`, not an empty pending block that Svelte warns about (WP18).
- convert: a line break between two blocks or elements inside text keeps its space (WP18).
- convert: `braceml migrate` converts a Svelte file that starts with a comment, such as `<!-- @component -->`, before its `<script>`; the comment stays where it is (WP17).
- cli: `braceml check` compiles the BraceML of linked workspace packages (pnpm, npm and yarn workspaces) it imports, so their templates no longer show up as parse errors and false type errors (WP17).

### Docs

- docs: `svelte.md` said the line breaks of a mixed element become spaces; it now says the quotes decide, as `vue.md` and `angular.md` do. `language.md` says a block body prints on one line as an element's children do (29.2).
- docs: the Vue migration list names text right next to an element in a block body, a limit of the language (WP23).
- language reference 4.9 (types, optional, several lines), "Checking views" in the server guide, roadmap 17.
- docs: ESLint and `eslint-plugin-svelte` with BraceML blocks, a lower-case member component, and the `__tests__` folders `braceml migrate` skips (WP18).
- docs: declaration tags, `.braceml-check` in `.prettierignore` and ESLint ignores, `class=""` on components (WP19).

## [0.8.1] - 2026-12-18

### Infrastructure

- markdown: a patch release with no code change, so that `@braceml/markdown` is published by the release workflow and npm validates its trusted publisher (audit 12-18 WP1).

## [0.8.0] - 2026-12-18

### Added

- core: `interpolate(value)`, which turns a quoted value such as `/users/{id}` into a JavaScript expression; it moved here from `@braceml/react`, which still exports it (audit 12-18 WP9).
- cli: `braceml check --allow-unknown-tags` accepts any lower-case tag name, for a project whose compiler is set up with `allowUnknownTags`.
- html: `probedComponentFiles` (from `@braceml/html/node`), the component files a resolver looked at, up to the one it found.
- core: `singleQuote`, a JavaScript string literal in single quotes.
- core: `MarkupDialect.innerHtml` also receives the `@html` node and the printer context.
- core: `walkCode` and `skipBalanced`, the JavaScript scanner the parser uses, for tools that read a template's expressions.
- core: `typeArgumentsEnd`, which finds the end of a component's type arguments such as `List<Map<string, number>>`, for tools that read a template.
- core: `findTemplates` takes `{ lang, strict, filename }`, and each region gives the whole block's `open`/`close`, the
  tag's other `attributes`, and `fileOffset`/`sourceOffset` between the file and a `.jsx`/`.tsx` template's source.
- cli, html, vscode: `braceml preview` makes up sample data for the names a template reads that no data gives.
  It reads the template (each loops, property chains, comparisons, attributes, methods and the constants of the
  script) and gives each name a value that looks real, such as a list of three people for `each users as user`.
  Names still missing print as placeholders that behave like data (three items, any property), so a page with no
  data at all shows. A note in the page lists what was made up. `braceml preview X --write-data` and
  **BraceML: Edit Preview Data** write it to `X.preview.json` to edit; what the file or `@preview` gives is kept.
- convert, cli: `braceml migrate` converts Angular projects, with `@braceml/convert/angular` (`angularToBraceml`
  and `sameAngularMarkup`; `@angular/compiler` is an optional peer dependency). Each `x.component.html` becomes an
  `x.component.braceml` next to it, when the BraceML compiles back to the same template. ([fa73121])
- convert, cli: `braceml migrate` converts Vue projects, with `@braceml/convert/vue` (`vueToBraceml` and
  `sameVueMarkup`; `vue` is an optional peer dependency). A `.vue` file is written only when the BraceML compiles
  back to the same template. ([f15875b])

- convert: `braceml migrate` converts a tree with an `eslint-disable`, `oxlint-disable`, `biome-ignore` or `prettier-ignore`
  comment. A linter or a formatter doesn't read a template. The comment stays as a `//` line where the template has
  a place for it, and is dropped where it has none. In Actual Budget, 53 more trees became templates. ([2ebb350])
- convert, cli: `braceml migrate` converts the JSX inside a tree that stays JSX, where JavaScript expects an
  expression, such as the `return` of a callback with `if`, or an argument. In Actual Budget and Saleor
  Dashboard, about 700 more pieces became templates, and the JSX left fell by half. ([e72e28c])
- react: `@braceml/react/jest`, a Jest transform that compiles the templates and hands the code to the
  project's own transformer, such as `@swc/jest`. ([faaba9f])
- core, react: type arguments on a component, `List<User> items={users}`, for `.tsx` files. The other targets
  report an error. The formatter, both editor grammars and `braceml migrate` take them. ([b15e633])
- convert: `braceml migrate` converts trees with `@ts-expect-error` or `@ts-ignore` inside an attribute value or a
  spread. Only `braceml check` reads the directive there: `tsc` alone doesn't look inside a template. ([d0525b5])
- convert: `braceml migrate` keeps comments between attributes, and above a branch of a condition, as `//`
  lines. Their trees stayed JSX. ([031341a])
- convert: `braceml migrate` converts `a ?? <x />` and `a || <x />`, where `a` is a name, to `if`, and
  `Array.from(items, …)` to `each`. ([ad27803])
- convert: `braceml migrate` converts more JSX: a render prop becomes `snippet children(…)`, and a `.map`
  callback with `const` lines before `return` becomes `each` with `@const`. ([ec7e144])
- core: filters. `x -> f` is `f(x)` and `x -> f(a)` is `f(x, a)`, in `{…}` in text and quoted values and in
  `attr={…}`, in every target. Any function the template can read works as one (comparison C14). ([e0f17f2])
- core, cli: `@preview { … }` keeps sample data in the template: an object or an array of them, over several
  lines. Every target drops it, and `braceml preview` uses it when there is no data file (roadmap 16.3). ([71fa8d0])
- language-server, tree-sitter, vscode: `@preview` is completed and highlighted. The VS Code extension is 0.2.0.
  ([71fa8d0])
- react: a `suspense` option for the compiler and the Vite plugin. `await` becomes React 19's `<Suspense>` and
  `use()`, with the new `@braceml/react/use`, so a server renders the value. A `catch` branch is then an error
  (roadmap 14.2). ([6e5809d])
- html, express, eleventy: a `strict` option for the server renderer, off by default. Reading a name that is in
  neither the data nor the globals throws, naming the view or component file, instead of printing nothing.
  Not for `compileHtmlModule` (roadmap 15.3). ([8c077f9])
- cli, convert: `braceml migrate` converts React projects. Each JSX tree in a `.jsx` or `.tsx` file becomes a
  `braceml` template when it compiles back to equivalent code; others stay JSX and are listed with the reason.
  A tree whose comments the template would lose, or with a `@ts-expect-error`, stays JSX too.
  `@braceml/convert/react` exports `reactToBraceml` and `sameReactCode` (roadmap 6). ([efe99d6])
- cli: `braceml check` works in React projects. It runs the project's `tsc` on a copy with the templates compiled
  and reports each error in the template. `--unused` also reports unused names, counting what templates use.
  ([875ad11])
- cli: `braceml copy-jsx <dir> [-o dir]` copies a folder with its React templates compiled to JSX, for message
  extractors and other tools that read source files. ([875ad11])
- markdown: a new package, `@braceml/markdown`. With `markdown: markdown()` (CLI: `--markdown`), a multi-line
  `md'''` or `` md` `` text is full CommonMark with tables and strikethrough, converted when the template is
  compiled. One-line `md` texts stay inline, and `{expr}` stays an expression outside code. ([c489df6])
- core, html, svelte, react, vue, angular, astro, eleventy, express, cli: the `markdown` option, which the
  compilers, preprocessors and Vite plugins pass to the parser. ([c489df6])
- tree-sitter: the grammar reads `defer` blocks and `@props`, and `defer` triggers are no longer highlighted as
  JavaScript. Tests cover both. ([f339c20])
- cli: `@braceml/cli/check`, `@braceml/cli/preview` and `@braceml/cli/preview-data` are public entry points, which the
  VS Code extension imports instead of reaching into the package's source. `Mirror` takes an `allowUnknownTags` option.
- core: AST nodes record where their expressions are written (`expressionLoc`, `expressionLocs`, `testLoc`, `subjectLoc`,
  `testsLoc`, `testLocs`, `headerLoc`, `thenValueLoc`, `catchErrorLoc`, `signatureLoc`, `triggerLoc`, `paramsLoc`; all optional), so a
  tool can find an expression's own column. A test checks each span against its field in every fixture.
- core: `copyAt` and `expressionCopier` mark an expression as a copy of the source at a span, for dialects; `switchToIf`
  takes an optional function that marks the subject and case values it copies.
- core: `BraceMLError.endOffset`, where the code an error is about ends, when the parser knows it.

- react: the Jest transform takes a `markdown` option, `markdown()` from `@braceml/markdown` or the module's name, as the Vite plugin does.

### Changed

- core: a `<` in an attribute name (`p a<b 'x'`) is a BraceML error at the `<`, in every target; it printed a tag that Vue, Angular and React refused (audit 12-18 WP8).
- html: `svelte:element this={tag}` refuses `script` and `style` (any case) with an error at the element, as a browser doesn't decode entities in them; write them by name. `docs/server.md` says what a dynamic tag and a tag written in text trust (audit 12-18 WP3).
- react, astro: `class:` and `style:` next to a spread are added to the spread's `className` and `style` (`class` in Astro), as in Svelte,
  not to the element's own only: `{...props} class:on={x}` keeps `props.className`, and the element's own class is used only when the
  spread has none. The output reads the spread twice, so a spread that is not a name or a member chain next to a directive is an error.
- astro: a `class` or `style` and a spread on an element no longer print two attributes, of which Astro kept the first: the spread's
  key is taken out of it, and the element's own `class` or `style` is merged with it as in Svelte (`class="a" {...o}` shows `o.class`,
  `{...o} class="a"` shows `a`). A component is unchanged.
- html: `each` over a value that is not a list (a number, a plain object, a boolean or a function) throws an error with the template line and column; it printed the `else` part before. `null`, `undefined`, strings, `Map`, `Set`, typed arrays and array-likes are unchanged.
- cli: `migrate --dry-run` prints a unified diff of each file it would convert, not the whole new text.
- vscode: the preview runs in a child process with a memory limit, and is stopped, with the reason shown in the
  panel, when a render takes more than 10 seconds or the process runs out of memory. A template's JavaScript,
  including `@preview` data typed in the editor, no longer runs in VS Code's extension host, where an endless loop
  would freeze it.
- vscode: `braceml.forwardExpressions` is off by default. It writes a copy of the project to `.braceml-check/`,
  which the Svelte language server, TypeScript, Tailwind IntelliSense and test extensions then index as well, which
  slowed a large monorepo down. Turn it on for completion and hover inside expressions.
- react, convert: `each` compiles to `[...(xs ?? [])].map(…)`, not `Array.from(xs ?? [], …)`, so TypeScript types the
  items of a union of arrays or an `any` and `braceml check` has no `unknown` to report. It still loops over every
  iterable. An array-like that isn't iterable is written `each { length: n }`. `braceml migrate` reads the new
  form as `.map`. ([c6402b3])
- react: `` braceml`…` `` is typed as a JSX element rather than `ReactNode`, so `tsc` accepts a template where
  an element is asked for. ([faaba9f])
- convert: `braceml migrate` writes a template literal in an attribute as a quoted value, `href="/users/{id}"`,
  removes an import of `Fragment` that nothing reads any more, and says what keeps each expression as JSX. ([e34fbba])
- zed: the extension uses the grammar that reads `@preview`, and is 0.2.0.
- zed: the extension uses the grammar that reads `defer` blocks and `@props`. ([317188d])
- react: `JsxPrinter`'s protected `within`, `cursor` and `marked` take a span (`Loc`) instead of a node: `within(text, loc)`,
  `cursor(loc)` and `marked(value, locs)`.
- all packages: Node 20 or newer is required; Node 18 reached its end of life (audit D4).

### Fixed

- markdown: only an expression that markdown-it reads as a tag (`<{url}>`) is an error, so `count <{n} items` renders again; the error's position is used only when the parser and the converter count the same expressions. core: a markdown error's `offset` must lie in the text. svelte: `class:w-1/2="x"` goes into the `class={[…]}` array like the unquoted form (audit 12-18 review 2).
- core: the parser finds the end of a line once for all the `{…}` on it: a text with 40,000 expressions on one line took 5.4 s, now milliseconds (audit 12-18 WP11).
- core: a template literal nested deeper than 200 levels in an expression is a BraceML error (`Nesting is deeper than 200 levels`), not a RangeError from `parse`, `format` or the language server; in quoted text it stays literal text (audit 12-18 WP11).
- html: a deeply nested array in an expression (`class={[[[…]]]}`) is a BraceML error at the element, not a bare RangeError (audit 12-18 WP11).
- markdown: an expression right after `<` in `md` text (`<{url}>`) is a BraceML error at the expression, which says to write `[text]({url})`; it printed an unknown `<braceml0braceml>` element and lost the value. core: a markdown converter can put an `offset` on its error to say where it happened (audit 12-18 WP10).
- svelte: `class:off="x"` and ``class:on="a{b}"`` print `class:off={'x'}` and ``class:on={`a${b}`}``, which Svelte reads; it refused the quoted form. `class:on="{a}"` and `style:` are unchanged. `interpolate` moved from `@braceml/react` to `@braceml/core`, which react still exports (audit 12-18 WP9).
- html: a component named like a member of a global (`Intl.DateTimeFormat`) is "not defined" too, a name in the data is checked on the scope the template reads, and a snippet parameter that is optional with no type (`b?`) can be previewed; `docs/server.md` says that spread attributes are trusted (audit 12-18 review).
- html: `createRenderer` with `cache: true` keeps one compiled view per file, not one per spelling of its name on a case-insensitive file system (`home`, `Home`, `hOme` were 16 entries); the key is the file's real path, so error filenames and 'View not found' show the file's real path (audit 12-18 WP4).
- html: a snippet signature with a comma in a type (`snippet row(a: Map<string, number>, b: number)`) can be previewed; the signature is split with `walkCode` and `typeArgumentsEnd`, with no quote loop of its own (audit 12-18 WP7).
- html: a component with no source, named like a global of JavaScript (`Date`, `String`, `Function`), is "not defined" instead of calling that global; a component in the data or the renderer's `globals` still renders, and expressions still read the globals (audit 12-18 WP6).
- react, astro: `class:name="{x}"` tests `x`, as in Svelte, and no longer reads the name as a variable; any other quoted text is a string. It printed invalid JavaScript for names like `w-1/2` and the wrong variable for `on`.
- core: the parser's check for an error it already recorded is a set lookup, not a scan: 20,000 errors took 780 ms, now 120 ms (audit WP18).
- core: `positionAt` keeps the line index of two sources, not one, so diagnostics in two alternating 1 MB sources don't rebuild it (5,000 lookups took 1.5 s, now under 1 ms) (audit WP18).
- cli: an unused import is removed (audit WP18).
- cli: `braceml copy-jsx` sees an output folder inside the source when the paths differ only in case or separators on Windows.
- language-server: a `<template lang="braceml">` block with no `</template>` in a `.svelte`, `.vue` or `.astro` file is an error at its opening tag.
- core (svelte target): `class:w-1/2={x}`, a `class:` directive with a name that has a `/`, a quote or `=`, printed markup that Svelte rejects ("Expected token >"). It is printed as `class={['w-1/2', { 'w-1/2': x }]}`, merged with the selector classes and the `class` value; names Svelte accepts, such as `class:md:flex`, stay directives (audit B4).
- core (svelte target): `class:w-1/2="{x}"`, the quoted form of a `class:` directive with a name Svelte can't read, is printed in the `class={[…]}` array too, not as the attribute Svelte rejects. Next to a spread such a directive is an error, "Svelte can't read 'class:w-1/2' next to a spread. Write it in class={…}": the spread's `class` replaced the array, so the class was lost without a message (audit WP22).
- core, html, astro: a comment holding `-->` or `--!>` ended early in html, svelte, vue, angular and astro, so the rest became text or a live `<script>`. Both are printed as `--&gt;` and `--!&gt;`. `commentText` is exported from core (audit B3).
- vue: Vue's own `:style` or `:class` next to a `style:` or `class:` directive, a `class` or a `style`, joins the one binding BraceML prints, and two or more spreads print one `v-bind="{ ...a, ...b }"`; the output had two of the same attribute, which `@vue/compiler-sfc` rejects (audit B9).
- vue: a `v-*` attribute (`v-if`, `v-show`, `v-model`, `v-html`, `v-pre`) between two spreads stays next to the `v-bind` object, as the one printed inside it was dropped by Vue (audit WP22).
- cli: `braceml check --allow-unknown-tags` also reaches the Angular templates it builds; it was ignored there (audit WP22).
- html: an `else if` chain of 1,500 branches, or a `switch` of 2,000 cases, ended in a `RangeError` in `compileHtmlFunction`, as the JavaScript it wrote nested each `else if`. It is written as a labeled block of `if`s now: 20,000 branches compile and run (audit WP22).
- convert: a literal brace in HTML text or in a quoted attribute value is written as `&#123;` or `&#125;`, so it stays text in BraceML instead of becoming an expression (audit B6).
- core: a component tag with a colon (`A:B`) is a BraceML error, "A component name can't contain ':'", at its line and column, in every target (audit B5). The svelte target printed `<A:B />`, which Svelte rejects, `compileHtmlFunction` threw a raw `SyntaxError` with no position, and `compileHtml` printed `<A:B></A:B>`. Lower-case `svelte:element`, `svelte:head` and the like still work.
- react, vue, angular, astro, cli, language-server: a name that is also an `Object.prototype` member (`constructor`, `toString`, `__proto__`, `hasOwnProperty`) is looked up by its own property (audit B1, B2, D3). In the react target `p constructor="x"` was the error "'function Object() { [native code] }' is not a valid attribute"; now it prints `<p constructor="x">` like every other target. `p constructor:x={y}` in react, vue, angular and astro printed a function's source in the error, and now gives the same error as `p foo:x={y}`. `braceml preview` gives a template that reads `toString` a sample value. The language server's completion and hover tables are read the same way.
- core: a text with many `{` that never close, and an `md` text with many `*`, `_` or `~` openers that never close, are read in linear time (audit S4). Each unclosed one read to the end of the text again: 8,000 of them took 0.7 seconds and 20,000 took five. The two scans now remember where a search failed, and give the same result as before.
- core, language-server: elements and blocks nested deeper than 200 levels are a BraceML error, "Nesting is deeper than 200 levels", at the node that goes past the limit (audit S4, B8). A few thousand levels overflowed the stack: `parse`, `format` and every target threw a RangeError, and the language server's diagnostics threw instead of reporting it.
- express: render data can't choose the component directories (audit S1). `settings` in the data, such as a visitor's `req.body`, is never read; the directories come from Express's View (the app's `views` setting), and the renderer cache is keyed by them. A direct call of the engine, or a wrapper that loses `this`, no longer reads `settings: { views }`: pass `components` to `braceml()`.
- language-server: the completion context reads the code in `{…}` and in a block header with core's JavaScript scanner. A regex literal such as `/x}/` and a template literal inside a `${…}` hole no longer end the expression early, which offered node completions inside an attribute value. Found by the corpus of awkward JavaScript in `tests/js-corpus.ts` (roadmap 26.2).
- core: collecting errors with `parse(source, { errors })`, as the language server does, slowed down with the number of errors times the length of the file: 4,000 errors in an 8,000-line file took a second. A `BraceMLError`'s line, column and code frame now come from an index of the source's lines, built once for all the errors of a parse.
- react: the Jest transform forwards the source map of the compiled templates, and compiles a file once for its cache key and its transform; the key also follows the options and the version.
- cli: an unknown flag or a flag with a wrong value prints one line and exits 2, with no stack trace. A flag that belongs to another
  command (`braceml migrate --watch`) is refused by name. `check`, `migrate`, `classes`, `copy-jsx` and `build` say so when the
  folder is missing or is a file, and `copy-jsx` when it can't write its folder.
- cli: `copy-jsx` leaves out `.git`, `dist` and `build` folders, as it did `node_modules`.
- cli: `fmt --sort-classes` loads the Tailwind sorter once per project and configuration, not once per file.
- cli: `build --watch` waits 50 ms and builds a file once for the several events one save raises.
- cli: `braceml preview` no longer makes up data for the expression of an `on:` handler, and reads `\n`, `\t`, `\x41` and `\u0041` in a string constant of the script as the characters they stand for.
- react, vue, astro: the Vite plugins leave a file under `node_modules` alone also when its path has backslashes (Windows).
- html, cli: a renderer with `cache: false` and `braceml preview` notice a component file written earlier in the search path than the one in use, or for a component that had none.
- html: a render function is no longer async because `await` appears in a string, a comment or a property name of an expression.
- core: `KNOWN_TAGS` has the MathML child elements (`mrow`, `mi`, `msup`, ...) and the SVG filter primitives (`feComponentTransfer`, `feTurbulence`, ...), which were unknown tags.
- react: `onscrollend` prints `onScrollEnd`, and `fetchpriority`, `popovertarget` and `popovertargetaction` print `fetchPriority`, `popoverTarget` and `popoverTargetAction`.
- html: in render functions, `style:x|important` keeps its modifier and prints `x: value !important`, as in Svelte, where it was dropped; a component with a selector class and no spread gets its props in the order written, with `class` last, as before.
- core, react, astro, vue, angular, html: a hyphenated `class:is-active` or `style:font-size` shorthand is an error, where it printed `is - active` as JavaScript; `style:x|important` is an error outside the svelte target, where it printed an invalid property.
- core: a second body on an element (`p 'a' { }`) says an element has one body, where it said text must be quoted; `codeFrame` keeps tabs so the caret lines up and underlines up to a `BraceMLError`'s `endOffset`.
- html: in render functions, a `class` written after a spread wins over the spread's even with selector classes; `class:` and `style:` directives are added to a spread's `class` and `style`, as in Svelte; a component's `class` is passed where it is written, so a later spread replaces it.
- react, astro: a static class over several lines in a CRLF file printed a raw carriage return inside a JavaScript string.
- vue, angular: source maps put the `@html` expression, a snippet's name and parameters, `@render`'s name and
  arguments, and (vue) the collection in an `each` fallback at their own columns.
- vue: with a spread, a `style` written after it and `style:` directives are printed after `v-bind`, so they win over the spread's style, as in Svelte.
- astro: in `@render row(row)`, a source map puts the argument at its own column, not at the slot's name.
- core, svelte, react, vue: a `switch` case with several values, such as `case x.a, a`, maps each value to its own column
  in source maps; the second value was mapped to the first one that has the same text.
- core, markdown: an expression in `md` text, such as `p md'Hi **{name}**'`, keeps its own column in source maps, in every
  target, with the inline Markdown of core and with `@braceml/markdown`.
- svelte: a source map puts an expression at its own column when its text also appears earlier in the attribute, text or
  block: `value={value}`, `bind:value={value}`, `href="/users/{users}"`, `p 'item: {item}'`, `@html html`, an `else if`
  test or `then` value that a child also uses, and a `switch` case.
- react, astro: a source map puts an expression at its own column in the same cases, and an astro snippet's parameters
  at their own column when the snippet has the same name as a parameter, `snippet row(row)`.
- vue: a source map puts an expression at its own column in the same cases, and an `each` key, `:key="x"`, at the key and
  not at the pattern `x`.
- angular: a source map puts an expression at its own column in the same cases, and an `@for` `track` at the key, an `@case`
  at its value and an `@render` argument at the argument; an expression after an ICU message in a text was marked at the
  wrong place.
- core, svelte, react, astro, vue, angular: source maps map each line of a multi-line expression to its own line, such as the
  second line of `title={aa +
    bb}`; before, the later lines pointed at the element.
- core: a filter error, such as `{b -> 1}`, points at its expression and an `@props` error at the list, and a repeated
  attribute's error covers its name, where they pointed at the attribute, the text or the `@`.
- language-server: errors that know where their code ends (a filter, `@props`, a repeated attribute) underline all of it.
- language-server: references and rename find a name used as an `each` collection or `await` promise when the same header
  declares that name, and in `{@attach x}`, and skip the text of `script` and `style`.
- core: a regex literal in an expression, such as `title={/'/.test(s)}`, `{/}/.test(s)}` or `...a.b(/[)]/)`, was read as code: its
  quote or bracket started a string or was counted. One scanner now reads strings, template literals, comments and
  regex literals. An unterminated string in an attribute expression is reported at its quote, not at the end of the file.
  The braces of a quoted text, `'{`${`}'`}`}'` or `'{/'/.test(s)}'`, are found the same way.
  The same goes for `{expr}` in a text or a quoted value, where `{/}/.test(s)}` and `{a /* } */}` were cut at the inner `}`.
  A block header, such as `if /'/.test(s) {`, reads regex literals and comments too. A `{` hidden in a `//` comment of a
  header no longer swallows the blocks after it: the next `}` reports "Unexpected '}' in 'if' header". `if a] {` hands
  `a]` on to the target, which reports it, instead of "Expected '{'".
  A special tag or `doctype` that ends with a `//` comment, as in `@const y = f(1) // it's fine`, threw on the apostrophe or
  sent the comment into the output (`{@html raw // note}`); the comment is a comment now, and a `/* */` comment stays in the
  expression. A stray `)` no longer keeps a `}` after it from closing the block.
  `@preview { re: /}/ }` reads the regex literal as well.
  An `each` header with a quote or bracket in its key, `(item['a)'])`, a comma inside a string, `'a,b'`, or `as` inside a
  comment, `items /* as */ as item`, is split correctly.
  A `/* */` comment inside a `tag(` … `)` group, such as `img(` `/* the source */` `src=x` `)`, was read as the attributes `/*`,
  `the`, `source` and `*/`, and a quote in it threw "Missing ')'"; it is a dropped comment now, as `//` is, the formatter keeps
  it where it was, and an unterminated one is reported at its opener.
  A stray `]` in an attribute name, `div { p a]}`, no longer swallows the `}` after it ("Unclosed '{'").
  A filter after `->` reads regex literals in its value, `/'/.test(s) -> f`, and a dotted name is checked part by part:
  `x -> a.` and `x -> a..b` are errors instead of the call `a.(x)`.
  A comma inside a regex literal or a comment no longer splits a list of arguments or props: `@props a = /,/, b` was
  "'/' is not a valid prop name".
  Sorting classes read a quote in a comment or a regex literal of a `class={…}` array, `// it's active` or `/* it's */`, as the
  start of a string and mixed up the comment and the code; comments and regex literals are skipped now.
  `braceml classes` and the Tailwind class list read the same way: a comment or a regex literal in a `class={…}` gives no
  words, and a template literal gives its text without the `${…}` holes, whose own strings are read. A static `class='p-4 btn-{size} {on ? "a b" : "c"}'` gives its text and the strings of its expressions.
  A property named like a keyword before a division, `a.in / 2 / b` or `stats.new / total`, is read as a division, not as the start of a regex.
  A `\` at the end of a line in a special tag, `@const r = x \`, no longer joins the next line into it, with LF or CRLF.
- react: a quoted attribute value with a template literal in its expression, `href="/u/{ok ? '}' : `x`}"`, printed invalid JSX
  (the backticks were escaped inside the `${…}`), and `href="a {b"` printed `` `a ${b` ``. The value is split with the
  same scanner as the parser, so the expressions are kept as written and an unclosed brace stays text.
- html: `{expr}` in a text or a quoted value is split with the parser's scanner, so `p '{/}/.test(s) ? 1 : 2}'` and
  `p '{a /* } */}'` are no longer cut at the inner `}` ("Invalid JavaScript in '/'").
  The names a template reads are found with the same scanner: `title={/'/.test(who)}` no longer hides `who` ("who is not
  defined"), and the words of a regex literal or a comment are not read as names (the flags of a regex, `/x/g`, still are, which is harmless).
- language-server: folding a block that holds a comment or a multi-line text with an apostrophe, such as `// don't`,
  lost the fold of the block (and the blocks after it): the closing `}` is found from the end of the last child now.
  Finding references (and renaming) of a snippet or `@const` reads strings, template literals with their `${…}` holes, comments
  and regex literals as the parser does: a name in a hole is found, and one in a comment is not.
  The brackets and commas of a snippet signature or `@const` are read the same way, so a comma in a comment of a parameter list,
  `snippet row(a /* , x */, b)`, no longer declares a name that hides the one outside.
- core: the formatter dropped the comments of an attribute group that holds only comments, such as `input(` `// note` `)`.
- vue, angular: a quoted `class:` or `style:` value over several lines printed an unterminated JS string; its
  line breaks are escaped now.
- html: `@props` names and `children` of a component were read through `Object.prototype`, so a polluted prototype
  reached them and a default was ignored; they are own properties only now. A missing view under a views directory
  that is itself a link said "outside the views directory" instead of "View not found", and a view whose name starts
  with two dots (`..x`) was refused as outside it.
- core, markdown: in an `md` text, a `{` in one code span and a `}` in the next were read as one expression, so
  ``md'Write `{` to open and `}` to close'`` lost its code. Code spans, and with `@braceml/markdown` fenced code, are
  read before `{expr}`. The inline reader turned `_` and `*` inside an HTML attribute into `<em>`, as in
  `<a href="/_a_b_">`; it leaves tags alone. `@braceml/markdown` wrote `&amp;` into an interpolated link such as
  `/search?q={q}&page={p}`, which React, Vue and Astro put in a JavaScript string and never decode; it stays `&`.
  `echo ${HOME}` in a code block or span of an `md` backtick text was rejected as `${x}`; braces in code are literal.
- cli: `braceml check` had several gaps. An invalid `tsconfig.json` stopped it with a bare JSON error; the message
  names the file. A `paths` alias that leaves the project, as in a monorepo, was not followed when the config has
  a `baseUrl`. An error in a file outside the project was reported one folder too high. When `ngc` failed with no
  diagnostic to show, such as a bad `files` entry, it printed "0 errors" and exited 1; it prints what `ngc` said.
  In `--watch`, a folder that appeared or moved in was ignored, and a file removed while it was read could stop the
  check. The `.braceml` folder of `braceml copy-jsx` is no longer copied.
- react: `svelte:element this={tag} onclick={go} for="x"` printed `onclick` and `for` as written, which React does
  not read, and `@html` in it was refused; it maps its attributes and events as an HTML element does. `bind:this={x}`
  next to `{@attach}` was written three times into the ref callback, so an expression such as `a ?? b` broke and
  `pick()` ran again at each use; it is read once. The Vite plugin read the template from Babel's text, where each
  `\r\n` is one character, so a source map in a CRLF file drifted by one column per line; it reads the file's own text.
- astro: `await` or `svelte:element` as the only child of `if`, `each` or a snippet printed its own `{ }` inside
  another, which is not valid. They print as a bare expression there. `@render header()` after
  `Card { snippet header() { … } }` printed `{header()}`, a `ReferenceError`; a component's own snippets are slots,
  so it prints `<slot name="header" />`.
- convert: `<pre><code>x</code></pre>` became `pre ''`, because `htmlToBraceml` kept only the text directly inside
  `pre` and `textarea`. It keeps the elements and the whitespace of the text in them. `braceml migrate` for Svelte, Vue
  and Angular collapsed whitespace inside `pre` and `textarea` when it compared the result with the source, so a
  change there went unnoticed; the comparison is exact there now, and the Svelte, Vue and Angular converters refuse
  a text in `pre` whose whitespace BraceML can't keep, also in a nested element. Vue: an empty `:key` is reported
  instead of crashing, and `<slot v-if>` and `<slot v-for>` become `@render`, not a `slot` element.
- html, express: a template read inherited properties. `'{constructor}'` printed `function Object()` and `{...o}`
  printed the keys `o` inherits; only own properties are read now, also in `strict` and `preview`. `createRenderer`
  followed a link inside the views directory to a file outside it; the path is now resolved before it is checked. The
  Express engine, with no `views` setting, passed no component directories, so no component was found; the views
  directory is used.
- html: `p '{a // note` + a line break + `}'` compiled to invalid JavaScript, because an expression was checked with a
  line break after it and emitted without. A name used twice in `each` (`each xs as i, i`) is a BraceML error at the
  template, not a JavaScript `SyntaxError`; `snippet row(a = b)` reads `b` from the data instead of throwing a
  `ReferenceError`; `@const x` with no value is reported at the template.
- core: inside `'''…'''` and `"""…"""` only the delimiter's own quote and `\\` are unescaped. `\"` in
  `js'''…'''` lost its backslash, which broke the JavaScript it held.
- core: `switch   x {` with extra spaces, and `{     ...props}` or `{@attach …}` with a long indentation, were
  rejected, because the parser looked at a fixed number of characters. It now matches at the cursor.
- core, language-server: an unterminated `/*` or a dangling `/-` is recorded as an error while the parser
  recovers. Typing one no longer stops the editor's diagnostics.
- html, cli: `braceml preview` of a .svelte, .vue or .tsx component whose snippets have types, such as
  `snippet cell(text: string | undefined)`, showed "Invalid JavaScript". The html target now reads the types in
  a snippet's parameters and generics and leaves them out. A preview that fails because the template reads props it
  has no sample for now says to add `@preview` or a `.preview.json` file.
- react: a branch of `if` that is only `'{x}'` compiles to `x`, not to a fragment around it. A component that
  reads its child, such as Radix's `asChild`, got the fragment, and `braceml migrate` of `a ?? <b />` had made it so. ([a74dbe7])
- core: the formatter indents a template that follows another on its line, as in `a ? braceml`…` : braceml`…``. ([e72e28c])
- tree-sitter: a multi-line backtick text ends where the parser ends it, at a backtick alone on its line. A code
  fence or a code span inside one broke the highlighting. ([1b1107b])
- cli: `braceml check` follows a relative import that leaves the project, as in a monorepo. It reported that the
  module could not be found. ([6a02962])
- all packages: every entry loads with `require`, as `@braceml/react` already did. A Vite or Jest config that
  is not an ES module could not load them. ([faaba9f])
- core, prettier-plugin: the formatter leaves each `//` comment of a `tag(` … `)` group where it was. It moved
  them all to the top of the group. ([170d364])
- convert: `braceml migrate` converts a `.map` over a list written with `as` or `satisfies`. The template did
  not compile, so the whole file stayed JSX. ([bd7249b])
- cli: `braceml check` resolves a path into `node_modules` written against `baseUrl` or in `paths`. Such imports
  failed in the copy that is checked. ([441b7f9])
- convert: `braceml migrate` also leaves a tree as JSX when a `@ts-expect-error` is above its line, as in
  `return <x />`. The directive no longer applied once the tree was a template. ([1d63fb9])
- cli: `braceml check` works in a package of a monorepo. A `tsconfig.json` that extends or references something
  outside the package pointed at the wrong folder in the copy that is checked. ([7e6130a])
- convert: `braceml migrate` leaves a tree with a tag that has type arguments, `<List<T>>`, as JSX. It dropped
  them. ([7e6130a])
- react: a text with a space at an end is one child of its element, `{'All '}`, and no longer two, `All{' '}`.
  A component that reads its children by position, such as react-i18next's `Trans`, saw different numbers. ([50583d9])
- convert: `braceml migrate` keeps the children of a React element as they were. It joined neighbouring strings,
  which renumbered the tags inside translated messages. ([50583d9])
- react: the package resolves with `require` too. Vite failed to load the config of a package without
  `"type": "module"` that imports `@braceml/react/vite`. ([d2df508])
- react, astro: a `class` or `style` written after a spread stays after it, as in svelte and html. It was moved
  before the spread, so the spread's own `className` or `style` won. ([73e2452])
- react: the Vite plugin keeps `'use client'` and other directives first when a template needs a helper import,
  which used to go above them and turn them off. ([efe99d6])
- cli: `braceml check` prints `tsc` mistakes that have no file, such as a wrong option, and runs a project with
  `references` correctly under `tsc`.
- react: `${…}` in a template is a `BraceMLError`, with its column, like other template errors.
- astro: nothing is added inside `pre` and `textarea`. Indentation and line breaks between the elements there were
  shown on the page, and the spaces of a text next to an element could be lost.
- react: a multi-line text with entities inside `pre` or `textarea` keeps its line breaks. ([c489df6])
- core: in a multi-line `` md` `` text, a line that starts with a code fence or a code span no longer ends the text.
  ([c489df6])
- tree-sitter: a bare attribute before the closing parenthesis of a group, as in `button(disabled)` or
  `input(type=checkbox checked)`, no longer turns the rest of the file into an error. ([67ed089])
- html: a double quote inside the `{…}` of a quoted `class` value, `p class="a {on ? "b" : "c"}"`, ended the attribute in the output.
  The html target has no expressions, so it escapes the quote as `&quot;` there. Svelte still reads `{…}` as JavaScript.
- svelte: an expression in a quoted `class` value, `class="a {on}"`, is mapped to its own column in the source map, as in other attributes.
  The columns after an `#id` or an attribute printed in a different length were off.
- svelte: a backslash in a selector class, `p.a\b class={x}`, is escaped in the `class={['a\\b', x]}` array it prints, not read as `\b`.
- core, svelte, vue, astro, prettier-plugin, cli: a `</template>` in an expression, a comment or an `@html` string of a `<template lang="braceml">` block no longer ends
  the block: it ends at the first `</template>` where a node could start. A `</template>` in a text doesn't end it
  either, but the compiled page then holds a stray `</template>` that Svelte and Vue reject: write `&lt;/template>` in a text.
  A block inside an HTML comment, a
  `<script>`, a `<style>` or an Astro frontmatter is not found, so `braceml fmt` and the language server leave it alone,
  and Prettier no longer empties a commented-out block in a `.svelte` or `.astro` file. A `<script>` or `<!--` in an
  expression or an attribute value of the markup, such as `{'<script>'}`, still hides the blocks after it; a `<script` or
  `<style` tag that is not finished no longer does.
- svelte, vue, astro: a `<template lang="braceml">` that begins a line and has no `</template>` is now an error at the opening tag.
  It used to be left in the file as markup, and the framework failed later or not at all. The tag in the middle of a line,
  such as `{'<template lang="braceml">'}` in a text or an expression, is not a block and is left alone.
- core, react: in a `.jsx` or `.tsx` file, a template error is reported at its file column after an escaped backtick, `${` or backslash, in `braceml fmt`, Prettier, the Vite plugin and the Jest transform.
- language-server: in `.jsx`/`.tsx` files, diagnostics, definition, references, rename, hover, symbols and folding no longer point
  one character early per `` \` ``, `\\` or `\${` before them, and completion and hover work at the end of a template.
- vscode: the TextMate grammar ends `{` in a text at the end of the line, ends a backtick text on a backtick alone on its line
  (an inline code span no longer ends it), reads an escaped backtick in a JSX template, a `placeholder`, `loading` or `error`
  branch on its own line, Angular `(click)` and `[x]` attributes, `List<User>.wide`, `/-p` and braces in `@const`.
- tree-sitter: a class or id name in a selector takes any character the parser takes (`md:flex`, `w-1/2`, `-mt-2`,
  `p-[3px]`); Tailwind classes gave ERROR nodes. A text after `js`, `html` or `md` is injected as that language. The
  grammar and its `package.json` are 0.2.0, as the extensions are.
- zed: `highlights.scm` marks type arguments, and there are `indents.scm` and `folds.scm`. `injections.scm` reads `js`,
  `html` and `md` texts. The extension needs a new `rev` for the changed grammar.
- language-server: a file named `x.component.braceml` is checked against the angular target, so `defer` and Angular
  bindings are no longer errors, and a file that starts with `@props` against the html rules. Completion and hover read
  `List<User> items=`, `Tabs.Root`, a multi-line `@preview {…}`, `/- node` and a backtick block that holds a backtick
  as the parser does; the cursor was taken for a chained node, a tag named `items`, an attribute of `-`, or code.
  Completion offers an import by the name it has in the file (`Modal as Dialog`) and no longer a `type` import
  (`import { type Props }`). A plain error in the formatter is logged and answers with no edits, instead of failing
  the request, and a change of settings keeps the options the client passed at the start.
- vscode: forwarding to the Svelte or Vue extension compiles with the `braceml.allowUnknownTags` setting (a file with a
  custom tag found no copy), and no longer waits 1.5 s for a copy of a file with CRLF line ends, whose compiled code mixes
  `\r\n` and `\n`. A completion request that comes while an earlier one for the same file is still answered is no longer
  dropped. A saved file is copied again when its drive letter has another case (`c:\` and `C:\`), and one project
  has one copy.
- vscode: the language server also serves unsaved files (`untitled:`).

### Docs

- html: `docs/server.md` says that an `each` over an object with a numeric `length` from data loops that many times, so check that a visitor's JSON is an array first (audit 12-18 WP5).
- docs: `audit-2026-12-18.md` has a "Status after the fixes" table, and the plan records that WP5 only documents `each` over an object with a `length` (audit 12-18 WP15).
- docs: `SECURITY.md`: how to report a vulnerability, what is in scope and which versions are supported (audit S3).
- docs: `server.md` says that a `style:` value and a URL from data are trusted, with what to do (audit S5, S6).
- docs: `language.md` section 5.7 is a table of what each target supports, written from `tests/support.ts` with `pnpm support:update` and tested for every cell. `server.md` has a section, "What the renderer trusts". `audit-plan.md` has the rules for running an audit.
- docs: `language.md` lists the astro target in its Targets table, and `audit-plan.md` has the current status and which open items the second audit closed (audit D1, D2).
- docs: `audit-2026-12-17.md`, a second audit with a security review: what it found, each with the template that shows it, and what the first audit left open. `audit-2026-12-17-plan.md` plans the fix for each, with the model and effort to use.
- docs: `audit-2026-12-18.md`, a third audit with a security review: the previous audit's findings run again, the repository's settings and the published packages, and what is new, each with the template that shows it.
- docs: `audit-2026-12-18-plan.md` plans the fix for each finding of the third audit and the open items of the roadmap: the order, and the model and effort for each step.
- `docs/language.md`: how `class` and `style` meet a spread in the html and vue targets.
- core: `keepComments` says that it also keeps filters, `md` text and `@preview` as written.
- `docs/roadmap.md` and `docs/comparison.md` no longer call released features "the next release", the comparison's
  order list matches its headings, and the playground's README says its `check` script runs `braceml check`.
- The README's roadmap lists the online playground as done.
- `docs/roadmap.md` section 25 plans trial migrations of two React apps, Actual Budget and Saleor Dashboard, and
  lists what has to be solved first.
- react: `docs/react.md` warns that message extractors miss the messages in templates and that `i18next-cli` can
  then delete translations, and gives a script that compiles the templates first.
- playground: the site has a `sitemap.xml`, a canonical link on each page and its own description for the language guide, so search engines index it. The packages' `homepage` is the site.
- `docs/language.md` says where a `<template lang="braceml">` block ends and which blocks are not compiled, in the
  `.svelte`, `.vue` and `.astro` bullets.
- `docs/roadmap.md` section 26 plans what keeps the audit's bugs from coming back: a truncation test, a corpus of awkward
  JavaScript for every scanner, the same data through every target, a tested table of what each target supports,
  security tests and a threat model for the server renderer, CRLF fixtures, no silent skips in CI, scanner ownership
  rules, a TextMate check against the fixtures and rules for running an audit.
- playground: the language guide's description names all six targets: HTML, Svelte 5, React, Angular, Vue and Astro.
- docs: `braceml check --allow-unknown-tags` is in the Svelte, Vue, React and Angular guides; the audit pages list each finding with the commit that fixed it, and what was not reproduced or stays open (audit WP22).
- docs: the React docs say the transform needs the `braceml` import unshadowed; the CLI docs say `braceml preview` runs the template as JavaScript; the roadmap's open items point to the third audit's plan (audit 12-18 WP14).

### Infrastructure

- ci: the release job builds before it tests, reinstalls and builds the VS Code extension, as `ci.yml` does. Its tests read the built packages, and it failed on the first run after the Version Packages merge (audit 12-18 WP1).
- ci: `ci.yml` and `playground.yml` pin `actions/checkout` and `actions/setup-node` at v7, as `release.yml` does, and `actions/deploy-pages` at v5.0.1 (audit 12-18 WP13).
- ci: `actions/upload-pages-artifact` is at v5, as `deploy-pages` is (audit 12-18 WP13).
- dependencies: the VS Code extension uses `vscode-languageclient` 12 (its `minimatch` 11 is the fixed one, and it is bundled into the extension), and the root `pnpm.overrides` takes `postcss-selector-parser` under `@tailwindcss/typography` to 6.1.5+. `pnpm audit` went from 11 advisories (1 high, 7 moderate, 3 low) to 8 (1 high, 4 moderate, 3 low); `--prod` from 5 to 3. What is left: `@sveltejs/kit` 2.x (fixed only in 3.1.1+) in `examples/sveltekit`, and `css-what` 7 under Astro's `svgo` (fixed only in 8.1.0) (audit 12-18 WP12).
- repo: Dependabot for npm and GitHub Actions, weekly; CI runs `pnpm audit --prod --audit-level high`; the SvelteKit, React and Svelte examples and `ws` are updated for the audit (audit S3).
- tests: every fixture is cut at every offset for the parser, the language server's diagnostics and the formatter; read through one corpus of awkward JavaScript by every consumer of `walkCode`; rendered with data by the html, Svelte, Vue and React targets and compared; compiled again with CRLF line ends; and tokenized with the TextMate grammar. There are security tests for the server renderer, and a test that only core looks for a `<template>` block. The language server's built-server tests fail in CI when the build is missing instead of skipping (roadmap section 26).
- cli: the copy of a project that `braceml check` checks (`Mirror`, the compilers, the tsconfig rewrite) is in `mirror.ts`; `@braceml/cli/check` exports the same names.
- cli: the preview-data tokenizer is in `preview-tokens.ts`, and the sample values in `preview-values.ts`.
- convert: the React converter's shared JSX helpers are in `react-jsx.ts`, and `sameReactCode` in `react-same.ts`; `@braceml/convert/react` exports the same names.
- convert: the Svelte, Vue, Angular and React converters share one `quoteText`, `textLine`, `elementLines`, `oneLine`,
  `sortBetween` and `UnsupportedError` in `shared.ts`, in place of their own copies. No output changes.
- vue, angular, html: one copy of `quoteAttr` and `singleQuote`, in core; `@braceml/react/compiler` still exports both.
- tsconfig.json: `pnpm typecheck` also covers `packages/*/test` and `scripts`. express: the engine from `braceml()` takes `options: object`, so it type-checks as an argument of `app.engine()`.
- ci.yml, release.yml: CI builds the VS Code extension, fails the preview-host test instead of skipping it, and also runs on Node 24 and Windows, building the Eleventy and Nest examples; the release workflow reads contents only by default, and tests, type-checks and checks formatting before packing.
- astro, html: unit tests for `@braceml/astro` (compile, Vite plugin, integration, source maps in a CRLF file) and for CRLF views and the names of `Object.prototype` in the html renderer.
- core: `splitEachHeader`, `splitSnippetSignature` and the parser's other header helpers are in `headers.ts`; the package exports are unchanged.
- CI: actions are pinned to commit SHAs, ci.yml has read-only permissions, the pages permissions are on the deploy job only, and npm is installed at an exact version (audit S2).
- zed: the extension's grammar `rev` points at b3358d8.
- CI: the `pnpm audit` step runs in one job, not all five, so a new advisory fails one check (audit WP22).
- tests: the Express render-data tests check the page, so an error page can't pass; the `Object.hasOwn` rule also covers a table that another file of the package exports and imports by name.

## [0.7.0] - 2026-12-05

### Added

- core, angular: a `defer` block with `placeholder`, `loading` and `error` branches prints Angular's `@defer`
  (roadmap 13.1).
- core, html: `@props` declares what a component file takes, with defaults and `...rest`; an attribute it doesn't
  declare is an error. The language server completes and shows them (roadmap 17).
- cli: `braceml fmt --sort-classes` sorts Tailwind classes with the project's `prettier-plugin-tailwindcss`
  (roadmap 11.2).
- vscode: **BraceML: Open Preview** shows the page of `braceml preview` beside the editor, updated as you type
  (roadmap 16.2).
- cli: `braceml preview <file>` renders a template with sample data from `Name.preview.json`, serves it and reloads on
  change; it also previews the templates in `.svelte`, `.vue`, `.astro` and `.jsx` files (roadmap 16.1).
- html: a `preview` compile option that leaves out handlers and directives and draws a box for a missing component.
- cli: `braceml build --source-map` writes `x.component.html.map` next to each output, and adds no comment to the HTML
  (roadmap 20).
- react: in development, `Await` warns once when it gets a new promise on five renders in a row, which is what
  `await load() { }` does, and names `useMemo` (roadmap 14.2).

### Docs

- svelte: `docs/svelte.md` says how to upgrade a BraceML project from SvelteKit 2 to 3. `sv migrate sveltekit-3`
  stops at the first BraceML block, so the blocks are hidden while it runs (roadmap 24.4).

### Fixed

- vue: `{…}` in the text of a `v-pre` element is an error; it printed a garbled `{{ … }}` that Vue showed on the
  page (roadmap 12.2).
- react, astro: source maps point at the column of an expression in an attribute or a text, as the svelte, vue and
  angular targets already did, instead of the start of the element (roadmap 21).
- react: positions after an escaped backtick in a `braceml` template are no longer shifted.

### Changed

- core: **Breaking:** text in `script` and `style` has no interpolation in any target, as HTML reads it; `{expr}` there was run when
  the page was rendered, and CSS braces were an error (roadmap 15.2).

## [0.6.0] - 2026-12-05

### Added

- svelte: SvelteKit 3 support is tested, next to SvelteKit 2. `examples/sveltekit-3` passes `preprocess` to the
  `sveltekit()` plugin in `vite.config.ts`, and a test runs `braceml check` on a Kit 3 project with `#lib` imports
  and `./$types` (roadmap 24.1–24.3).
- editors: a tree-sitter grammar for BraceML in `editors/tree-sitter-braceml/`, with an external scanner for the
  newline that ends an element head, a corpus test and a check that every fixture parses without error nodes. Queries for highlights,
  JavaScript injections, folds and indents, a Zed extension in `editors/zed`, and Neovim and Helix setup in
  [docs/editors.md](docs/editors.md) (roadmap 8).
- cli: `braceml migrate [dir] [--dry-run]` converts the `.svelte` files of a Svelte project to BraceML in place. A file is
  written only when the BraceML compiles back to the same markup; the others are listed with a reason. It refuses a
  working tree with uncommitted changes, and prints the setup steps instead of editing the configuration. Vue, Angular and
  React are not converted yet.
- convert: `@braceml/convert/svelte` exports `svelteToBraceml(source)`, which converts the markup of a `.svelte` file to a
  `<template lang="braceml">` block and keeps `<script>` and `<style>`, and `sameSvelteMarkup(a, b)`. Every fixture's
  `expected.svelte` converts and compiles back to the same markup. `svelte` is an optional peer dependency. This is the
  first part of `braceml migrate` (roadmap 6).
- core: inline Markdown in `md` text. `p md'Read the **guide**'` compiles `**strong**`, `*em*`, `_em_`, `` `code` ``,
  `[text](url "title")` and `~~del~~` to elements in every target; `{expr}` stays an expression, braces in a code span
  are literal, and `\` escapes a marker. The formatter and the language server keep the text as written. Blocks (headings,
  lists, paragraphs) are not read yet.
- core, fmt, language server, grammar: backtick text, `` `…` `` as a third quote form that needs no escape for
  either other quote, and a backtick at the end of a line opens a multi-line text like `'''`. `${x}` is an error that
  suggests `{x}`. In a `.jsx` or `.tsx` file the formatter now reads the template without its `` \` `` escapes and writes
  them back.
- cli, core: `braceml classes [dir] [-o file] [--watch]` writes every class the BraceML templates under a folder use
  to `.braceml/classes.txt`, for Tailwind's `@source`; Tailwind reads only the last class of `.card.flex.gap-2`. core
  exports `classNames(text, kind)`.
- core, react, vue, astro: `braceml({ classes: true })` in the Vite plugins writes the same list when a build starts and
  when a template changes. `@braceml/core/node` exports `collectClasses`, `writeClasses` and `classListHooks`.
- core: the formatter keeps a children block that was written on one line, such as `p { 'a ' strong 'b' '.' }`, on
  one line when it holds only texts and elements that print on one line and fits the width.
- angular: `key x { }` prints a loop over one item, `@for ($key of [x]; track $key) { }`, which recreates its content
  when `x` changes, instead of an error.
- react: `svelte:element this={tag}` compiles to a dynamic tag, `(($Tag) => <$Tag …>…</$Tag>)(tag)`, instead of an error.
- html: `svelte:element this={tag}` renders in the server renderer (`compileHtmlFunction`, `createRenderer`). The tag
  name is read from the data and checked when the page renders; a void element gets no closing tag.

### Changed

- core: a text with the `md` prefix that contains `*`, `_`, `` ` `` or `[` now reads them as Markdown, which is what the
  prefix says. Before, they printed as they were written. Escape a marker with a backslash to keep it.

### Fixed

- vue: the output of `each … else` type-checks. Since 0.5.0 its empty test read `xs?.size` and `xs?.length` directly,
  so `vue-tsc` and `braceml check` reported "Property 'size' does not exist" for an array, and the same for `length` on a
  Set or a Map. It reads them through `Object(xs)` now.
- editors: the tree-sitter grammar and the language server read a `//` or `/* */` comment inside an `{expression}` as a
  comment, so an apostrophe in it no longer starts a string. The grammar also reads `then { default: Map } {`. VS Code
  was already right, as it hands expressions to the JavaScript grammar.
- core, convert, cli: found by converting svelte.dev, Hugging Face chat-ui and Immich with `braceml migrate`. A comment
  inside an `{expression}` no longer has its apostrophes read as a string; `then { default: Map } {` takes a
  destructuring pattern; the svelte target keeps a `class` written after a spread after it, where it used to move it
  before the spread and change which value won; `marquee`, `center` and `font` are known tags. `migrate` joins a special
  tag that Svelte wrote over several lines, no longer puts sibling components on one line, ignores comment layout and
  an empty `class=""` when it compares, and says why it leaves a file: text right against an element, a lower-case
  component such as `<data.component>`, or a `{const x = $derived()}` declaration, or `<enhanced:img>`, which @sveltejs/enhanced-img reads before the
  preprocessors run and so can't read BraceML.
- core: a children block whose first line is a bare `...`, as a placeholder in an example, is an error ("Expected an
  expression after '...'") instead of an element with no children, and children after the `...` are no longer read
  as a spread. `{...}` with nothing after the dots reports the same error. A spread `{...props}` must now start on
  the line of its `{`.

### Docs

- svelte, cli: `docs/svelte.md`, the `@braceml/svelte` README, the README and `docs/llms.txt` show the setup for
  SvelteKit 3, and the error of `braceml check` outside a project mentions its `vite.config`.
- `docs/roadmap.md` sections 16 and 17 take two ideas from Jetpack Compose: previews (`braceml preview`, which
  renders a template with sample data and reloads on change, then a VS Code preview panel and maybe a `preview`
  block later) and `@props` for html-target component files, with defaults, `...rest` and checked names and
  attributes.
- `docs/roadmap.md` sections 18–21: inline markup in text (agreed: Markdown in `md` text, with children on one
  line for the rest, chosen over Pug-style `#[…]`), selector classes found by Tailwind, source maps from
  `braceml build`, and source maps to the column of an expression. Migrating a project and other editors move up
  in the order.
- `docs/roadmap.md` section 22 (agreed): backticks as a third quote form for text, `` `…` `` on one line and one
  backtick for multi-line text with the rules of `'''`. Inside a React `` braceml`…` `` template it is written
  `` \` ``, or the text uses `'''`.
- `docs/roadmap.md` section 23: a bug where a children block that starts with a bare `...` is read as an empty
  `{...}` spread, so the element loses its children (or spreads them as an expression) with no error; it
  should be the same error as a bare `...`.
- `docs/roadmap.md` section 24: supporting SvelteKit 3 next to SvelteKit 2 (an example in CI, the config in
  `vite.config`, `braceml check` with `#lib`, upgrading a BraceML project with `sv migrate`) and trial migrations
  of svelte.dev, Hugging Face chat-ui and Immich web.

### Infrastructure

- CI: the `braceml check` step failed with `braceml: not found`, because the command is linked only once
  `@braceml/cli` is built. The playground is now built before it is
  checked. On Node 20, CI skips what needs a newer Node: the playground, the
  SvelteKit 3 example, the Angular example's build and the Astro examples.

## [0.5.0] - 2026-11-29

### Added

- A language name before a text, with no space: `pre > code js'''`, `html'<b>x</b>'`, `.help md'''`. VS Code
  highlights the text as JavaScript, HTML or Markdown, with `{…}` interpolation on top; the compiler drops the
  name, and the formatter keeps it. `p js'x'` was a boolean attribute `js` and a text, and `html'x'` an `<html>`
  element; with a space they still are. (core, VS Code extension)
- Render functions in the html target: `compileHtmlFunction(source)` compiles a template to `(data) => html`, and
  `compileHtmlModule(source)` returns the same function as a standalone ES module (`braceml page.braceml --module`).
  Blocks, snippets, `@const`, `@html`, `await` and `{expressions}` work as in Svelte. Names are read from the data,
  output is HTML-escaped, and upper-case tags call components passed in the data. `compileHtml` stays static.
  (html, cli) ([d1fe36a])
- Components from files in the html target: `compileHtmlFile(path, { components })` from `@braceml/html/node`
  resolves `Layout` to `Layout.braceml` in the given directories and compiles it into the same render function,
  with its attributes as data and its children as the `children` snippet. `compileHtmlFileModule` and
  `braceml page.braceml --module --components <dir>` bundle the components into one standalone module. A
  `resolveComponent` option does the same for sources that aren't files. Components can be nested and
  recursive, and a page becomes async when a component awaits. The language guide has a "Coming from Nunjucks
  or Pug" table. (html, cli)
- Svelte attachments: `div {@attach tooltip(text)}` in an element head, read like the spread `{...props}`
  because a children block can't start with `@attach`. An element may have several, also inside
  `tag(` … `)`. The svelte target prints them, and the react target prints a React 19 ref callback: `ref={fn}`
  for one attachment, and one callback that runs and cleans up each, and sets `bind:this`, for several. The html
  target reports them as Svelte-only. The
  VS Code grammar and the language server treat them as part of the head, and the language server offers
  `{@attach}` as an attribute. (core, svelte, react, language-server) ([f0b7d21])
- The BraceML playground and docs site, a SvelteKit app in `playground/` with every route template written in
  BraceML: a live playground with HTML, Svelte and React output, an HTML preview and shareable links; the HTML
  to BraceML converter, moved here from pavlovt.github.io; and `docs/language.md` rendered as a docs page.
  Built with Tailwind, shadcn-svelte and Paraglide (English and Bulgarian). BraceML issues it turned up are
  listed in `playground/BUGS.md`. ([c597e44])
- An Angular target: `@braceml/angular` compiles to Angular 17+ templates with `@if`, `@for` (tracked by key, or
  by `$index`), `@switch`, `@let`, `ng-template` snippets rendered with `ngTemplateOutlet`, `<ng-content />`
  for `@render children()`, `[x]` bindings and `{{ }}` interpolation, and `&#123;`, `&#125;` and `&#64;` for the
  characters Angular reserves in text. i18n ICU messages (`{count, plural, …}`, `select`) are printed as they
  are. Angular's own `(event)`, `[prop]` and `#ref` syntax passes through, and
  Svelte-only features are errors that name the Angular form. `braceml build <dir> -t angular [--watch]` writes
  `x.component.html` next to each `x.component.braceml`, and `-t angular` compiles one file.
  `examples/todo-angular` is the todo app in Angular 22. (angular, cli) ([861ff83])
- A Vue target: `@braceml/vue` compiles to Vue 3 templates, with `v-if`/`v-else-if`/`v-else` and `v-for` on the
  branch's element or on a `<template>`, `:x` bindings, `@click` for `onclick`, `v-model` for `bind:value`,
  merged `:class` and `:style`, `v-html`, `<component :is>` (`component` is now a known tag), and snippets passed to a component as named slots.
  `@braceml/vue/vite` compiles `<template lang="braceml">` in `.vue` files before the Vue plugin, with source
  maps and hot reload. `braceml fmt`, the Prettier plugin, the language server (with the Vue rules) and the VS
  Code extension work in `.vue` files, and `-t vue` compiles one file. `examples/todo-vue` is the todo app in
  Vue. (vue, core, cli, language-server) ([861ff83])
- Server rendering, like Nunjucks or Pug: `createRenderer({ views, components, globals, cache })` from
  `@braceml/html/node` renders views by name, keeps them compiled, and outside production compiles a view again
  when it or one of its components changes. `@braceml/express` is an Express view engine, which NestJS uses on
  its default platform, and `@braceml/eleventy` is an Eleventy 3 plugin for `.braceml` pages and layouts. Hono
  uses `createRenderer` with `c.html()`. `examples/express-site`, `nest-site`, `hono-site` and `eleventy-site`
  are the same blog on each. (html, express, eleventy)
- Globals in html render functions: `render(data, globals)` takes names that the template and every component it
  uses can read, so layouts and components can use site-wide values. Data and attributes override them. (html)
- `>` takes a `@render` or `@html` child: `header.flex > @render languages()`. (core)
- Object patterns in `each`: `each items as { id, name } (id) { }`. A `{` right after `as` starts the pattern. The
  vue and react targets destructure; angular reports it, as for array patterns. (core, VS Code extension)
- `each` over an array-like written in braces, as in Svelte: `each { length: 3 }, i { }`. The react target prints
  `Array.from(collection, …)` for an `each` without `as` or over an object, and the vue target wraps an object in
  `Array.from`. (core, react, vue)
- Svelte's attribute shorthand inside a group: `img({src} {alt})` is `img(src={src} alt={alt})`. Outside a group
  `{` still opens the children. The svelte target prints `{src}`, the others `src={src}` in their own syntax; the
  formatter keeps the group, the VS Code grammar highlights the name as an attribute, and the language server
  completes attributes after it. (core, svelte, language-server, VS Code extension)
- `braceml check`, type-checking for Svelte projects: it runs the project's `svelte-check` on a copy in
  `.braceml-check/` in which each `<template lang="braceml">` block is compiled, and reports every diagnostic at
  its line and column in the BraceML source. `--watch` checks again on change. It works with SvelteKit 2 and 3,
  and the playground and the SvelteKit example run it in CI. (cli, svelte, core)
- `braceml check` in Vue and Angular projects: a project that depends on `vue` is checked with its own `vue-tsc`
  on a copy with each BraceML block compiled, and a project with `angular.json` gets its templates built and
  checked with `ngc`. Errors are reported at the BraceML line and column, and `--watch` works for both.
  `examples/todo-vue` is TypeScript now, and the Vue and Angular examples run `braceml check` in CI.
  `compileAngularWithMap` from `@braceml/angular` returns a template with its source map, `transformVue` from
  `@braceml/vue/vite` returns segments, and both targets' maps point at columns. (cli, vue, angular, core)
- `compileSvelteFile(content)` from `@braceml/svelte`, the preprocessor's transform, also returns segments that
  `originalOffset` from `@braceml/core` maps back to the source. The svelte target's source maps now point at the
  column of each expression, attribute and tag name, not only at the line. (svelte, core)
- An Astro target: `@braceml/astro` compiles BraceML to the markup of `.astro` components, and its integration
  (`integrations: [braceml()]`) compiles `<template lang="braceml">` in `.astro` files before Astro's compiler,
  in `astro dev` and `astro build`, with source maps. Blocks become expressions, `class:x` becomes `class:list`,
  `@html` a `<Fragment set:html>`, `await` an async expression Astro awaits, `@render` a `<slot>` or
  `Astro.slots.render`, and snippets passed to a component become slots. Astro's directives pass through; event
  handlers, `bind:`, `{@attach}`, `key` and `@debug` are errors. `braceml fmt`, the language server, the VS Code
  extension and `-t astro` work with `.astro` files. `examples/astro-site` is the blog of the server examples in
  Astro 7. (astro, react, core, cli, language-server, VS Code extension) ([fef92c3])
- Completion and hover inside expressions in `.svelte` and `.vue` files, in VS Code: the extension compiles the
  editor's text into the `braceml check` copy of the project, asks the Svelte or Vue extension about the same
  place in the compiled file, and maps the answer back. `braceml.forwardExpressions` turns it off. Items the
  original file already gets from other extensions aren't listed a second time (roadmap 4.4).
  `generatedPosition` from `@braceml/core` maps a BraceML offset to the compiled file. In a SvelteKit project the
  copy's `tsconfig.json` now extends the project's, so editors and `svelte-check` read the same config.
  (VS Code extension, core, cli, language-server) ([641a6aa])
- Generic snippets: `snippet row<T>(item: T) { }`. The react target prints `const row = <T,>(item: T) => …` for a
  `.tsx` file; vue and angular report them. (core, react, vue, angular)
- Language server navigation: go to definition and find references for snippets (`@render row(x)` ↔
  `snippet row`), `@const` names and components, rename for snippets and `@const` names, document symbols
  (snippets, `@const`, components and ids), folding for children blocks, multi-line text and block comments, and
  quick fixes for the common mistakes: quote `p {x}`, turn `img {src}` into `img src={src}` or `img({src})`, and
  move text that follows a void element onto its own line. A component goes to the file it's imported from, or to
  `Name.braceml` next to a `.braceml` view. VS Code gets them through the extension. (language-server, VS Code
  extension)
- The Prettier plugin formats the templates in `.svelte`, `.astro`, `.jsx` and `.tsx` files, not only
  `.braceml` and `.vue` files. It wraps `prettier-plugin-svelte` and `prettier-plugin-astro`, now optional peer
  dependencies, so list it after them; their parsers failed on the BraceML in a `<template lang="braceml">`. For
  `.jsx` and `.tsx` it wraps Prettier's `babel`, `babel-ts` and `typescript` parsers. (prettier-plugin)
- With `prettier-plugin-tailwindcss` in the Prettier config, the Prettier plugin sorts Tailwind classes in
  BraceML: selector classes (`.p-4.flex`), `class="…"` and the string literals in `class={…}`. `format()` takes a
  `sortClasses` option for this, and its check that a template is unchanged compares classes as sets when it's
  given. (prettier-plugin, core)

### Changed

- `class={…}` takes a string, an array or an object, nested, as clsx does, in every target, and falsy values
  are dropped. The react target prints `className={cx('a', e)}` for `class={e}` and `class:x`, with `cx` from
  `@braceml/react`, so an object no longer prints `[object Object]` and a nested array no longer a comma. The
  svelte target prints `class={['a', e]}` on an element, because Svelte prints a bare `false` as a class.
  Angular's `[class]` doesn't drop falsy array entries; `docs/angular.md` lists its limits. (core, react)
- The language server reports every syntax error in a template, not only the first: after an error the parser
  skips the broken node and goes on at the next line. `parse(source, { errors })` collects the errors in an array
  instead of throwing the first one. (core, language-server)
- An attribute name may appear only once on an element, as in XML: a repeat is an error at its second
  occurrence, so the editor marks it instead of Svelte reporting it in the generated markup or the browser
  dropping it. `#id` counts as `id`; selector classes still merge with one `class` attribute; `on:` and `use:`
  directives may repeat. (core, language-server)
- The svelte target self-closes elements without children inside `svg` (`<path d="…" />`), except inside
  `foreignObject`, whose content is HTML. (core, svelte)
- `Field {field} value={v}`, Svelte's attribute shorthand, now reports that `{field}` opens a children block
  and suggests `field={field}`, instead of an unknown element `field`. (core)

### Fixed

- A component named like a void element, such as `Input`, `Link`, `Base` or `Source`, can have children: every
  target reported `<Input> is a void element and cannot have children`, because the check lower-cased the tag
  name. (core, html, react)
- Quotes inside a `{…}` in text or in a quoted attribute value no longer end the string, so
  `p '{ok ? 'yes' : 'no'}'` and `p class="a {on ? "b" : "c"}"` work. Before, the text ended early with no error
  and the target failed on markup the user never wrote. A `{` with no matching `}` on its line stays an
  ordinary character. (core)
- `Tabs.Root` is a member component, as Bits UI and shadcn-svelte write them; it compiled to `Tabs` with the
  class `Root`. A class on a component can't start with an upper-case letter now. The Angular error suggests
  `<app-tabs-root>`. (core, angular)
- The svelte target prints the expression in `class={expr}` as written: `"` inside it came out as `&quot;`,
  which Svelte rejected. (core)
- A bare spread reads a member chain with calls and indexes, so SvelteKit's remote form fields work without
  braces: `input ...form.fields.title.as('text')` printed `{...form.fields.title.as} ('text')`. (core)
- The Prettier plugin indents a `<template lang="braceml">` block in a `.vue` file under `<template>`, as
  `braceml fmt` does; it was printed at the start of the line. (prettier-plugin)
- `each` loops over a `Map`, a `Set` or another iterable in the react and astro targets, as in Svelte: it
  printed `xs.map(…)`, which threw, and with an `else` branch `xs.length > 0`, which dropped the items. It
  prints `Array.from(xs, …)` now. In the vue target, the `else` branch of an `each` over an iterable, an
  object or a number was shown next to the items, because it tested `xs?.length`. (react, astro, vue)
- `each … else` in the react and astro targets reads its collection once: a generator rendered neither items
  nor the `else` branch, and a call ran twice. A `null` or `undefined` collection is empty, as in the other
  targets, instead of throwing. (react, astro)
- A static `style` in the react and astro targets is split only between declarations, so
  `url(data:image/png;base64,…)` and `;` in a string or a `{…}` are kept. (react, astro)
- In html render functions, a name in the data is read from the data even when JavaScript has a global with
  that name, such as `name`, `status` or `performance`; before, which names were left to the globals depended
  on where the template was compiled. Names may use letters outside ASCII, such as `año`. (html)
- In html render functions, text in `pre` and `textarea` that goes through a component's children or a
  snippet is no longer indented: a layout added spaces to code blocks and form values. (html)
- A spread in html render functions skips keys that aren't attribute names and `on*` event handlers, which
  could inject markup or scripts, and a later attribute replaces an earlier one with the same name, as in
  Svelte, instead of printing both: `div.a {...attrs}` printed two `class` attributes. (html)
- `@render` in html render functions must call a snippet or function, as in Svelte and the other targets; any
  other value was inserted unescaped. (html)
- The svelte target escapes quotes in a quoted attribute value only outside its `{…}` expressions, as it
  already did for `class`: `title="it's {ok ? "a" : "b"}"` printed `&quot;` into the JavaScript. (core)
- Triple-quoted text in a file with Windows line endings no longer keeps a `\r` at the end of each line,
  which browsers showed as an extra line at the end of a `pre`. (core)
- The language server no longer reports `doctype html` as an error in a `.braceml` file, which may be an html
  page or layout. (language-server)
- `braceml check` skips `build`, `dist` and `node_modules` only at the project root, so a route such as
  `src/routes/build` is checked, and reads a Vue project's `tsconfig.json` with `/* */` comments or trailing
  commas, which failed with `Unexpected token`. (cli)
- `braceml check`, and the VS Code extension that uses its copy of the project, no longer read a file that is
  copied as is when its copy is up to date, and don't compile a file again when the editor asks about text
  it compiled already. The language server parses a JSX template once to check it. (cli, VS Code extension,
  language-server)

### Docs

- `docs/roadmap.md` 4.4 records duplicate completion items in forwarded expressions in `.svelte` files, and
  4.5 plans a language name before a text (`html'''`, `js'''`, `md'''`) for highlighting.
- `docs/roadmap.md` section 10 plans clsx semantics for `class={…}` in every target: a `cx` helper in the react
  target, which prints `[object Object]` for an object today, a check of Angular's `[class]`, and `cn()` with
  tailwind-merge left to the user's own expression.
- `docs/roadmap.md` section 11 plans embedded templates in the Prettier plugin (`.vue`, `.svelte`, `.astro`,
  `.jsx`, `.tsx`) by wrapping the host parsers, and Tailwind class sorting through
  `prettier-plugin-tailwindcss/sorter`.
- Svelte, Vue and React islands in an Astro site: the Svelte, Vue and React guides show the setup, and
  `examples/astro-islands` is an Astro 7 page with one BraceML island per framework.
- `docs/comparison.md` plans `braceml check` for Svelte (C16): a mirror of the project with compiled templates,
  checked by `svelte-check`, with diagnostics mapped back to the BraceML source.
- `docs/coming-from.md` maps HTML, Nunjucks and Pug syntax to BraceML, one table per language, with a
  template in each.
- `docs/comparison.md` compares BraceML with Nunjucks, Pug, Slim/Haml, Marko, templ, Handlebars, Liquid, Blade,
  Angular, Vue and KDL, and turns the missing features that fit into a roadmap: doctype, whitespace, node comments,
  `switch`, multi-line strings, html render functions, file components, an XML mode, and Angular and Vue targets.
  ([0f793e8])
- `docs/roadmap.md` lists the Svelte and SvelteKit features BraceML doesn't support yet, with proposed syntax,
  the affected targets and tools, and an order. ([f0b7d21])
- `docs/roadmap.md` covers every target now. It plans the fixes for the open playground bugs that miscompile
  silently, `braceml migrate` to convert a whole HTML, Svelte, Vue, Angular or React project with a round-trip
  check, language server navigation, a tree-sitter grammar for other editors, and feature reviews of the Vue,
  Angular, React and server targets.
- `docs/comparison.md` no longer plans an XML mode. Tier 3 borrows two XML rules instead: unique attribute names
  (C9) and self-closing SVG in the Svelte target (C10). The XML section lists the XML features BraceML already has.
- A "Related projects" section in the README and the language guide lists the projects that write their
  templates in BraceML: the playground, brace-store, brace-cms and Kvesto. ([c852ef9])
- `docs/angular.md` and `docs/vue.md` are full guides to the new targets, like the Svelte guide: setup, writing
  templates, bindings, components and slots, blocks, i18n (Angular), options, troubleshooting and limitations.
  `docs/language.md` specifies the targets in sections 5.4 and 5.5, and says how to write a literal brace. The
  docs page of the playground links the Svelte, React, Angular and Vue guides above the language guide. `docs/llms.txt`, and so the reference `braceml agents` writes, covers `.vue` files and
  Angular components. `docs/comparison.md` marks C10a, C11 and C12 done. ([861ff83])
- `docs/server.md` is a guide to rendering on a server with Express, NestJS, Hono and Eleventy: setup, views,
  layouts and components, globals, async data, caching, precompiling and a Nunjucks table. The language guide,
  the README and the playground's docs page link it.
- `docs/comparison.md` proposes filters as function-call sugar (C14): `{title -> upper}` for `upper(title)`,
  using an operator that isn't valid JavaScript. It isn't scheduled.
- `docs/comparison.md` plans Astro support (C15): islands in BraceML first, then an astro target for `.astro`
  components, with a mapping table, a Vite plugin and integration, and a check against Astro 7 as the first
  phase.
- `docs/roadmap.md` section 9 reviews the Vue, Angular, React and server targets feature by feature, and
  sections 12–15 list what it found: `each … else` over a `Map` or `Set` shows the `else` branch next to the
  items in Vue and drops the items in React, `@defer` has no BraceML block, and `svelte:element`, `key` in
  Angular and `@debug` on the server could be supported. Sections 7 and 11 are done, and 4.2 is marked done in
  VS Code.

### Infrastructure

- `examples/sveltekit` turns off the Svelte extension's TypeScript diagnostics in its `.vscode/settings.json`,
  as the playground does, so its BraceML templates don't show a false `Expected token }` error.
- A workflow deploys the playground to GitHub Pages at `/braceml/`, and CI builds it. ([c597e44])
- Publish to npm with trusted publishing instead of a token. The release workflow is split into the jobs
  Changesets recommends: select-mode, version (opens the Version Packages PR), pack (builds and packs with
  pnpm) and publish. Only the publish job can request an npm identity token, and it upgrades to npm 11 because
  trusted publishing needs npm 11.5.1 or later. The `NPM_TOKEN` secret is no longer used, and staged
  publishing, which held 0.4.0 for manual approval, is no longer used either. ([a6defc8])
- Release with changesets/action v2, so git tags and GitHub releases are created again. v1 couldn't read the
  publish output of @changesets/cli v3, so 0.4.0 reached npm without tags or releases (they were added by
  hand). ([0685f80])
- The markup printer takes a `MarkupDialect` for each target, so html, svelte, angular and vue share one printer;
  html and svelte output is unchanged. `splitInterpolation()` and `splitList()` in core split `{expr}` text and
  argument lists while skipping strings and template literals. The fixture targets and their validity checks
  (Svelte compile, JSX parse, Angular `parseTemplate`, Vue `compileTemplate`) are listed once in
  `tests/targets.ts`. `@angular/compiler` and `@vue/compiler-sfc` are new dev dependencies. (core) ([861ff83])
- Express, Hono and Eleventy are new dev dependencies, used by the tests of the server integrations.

## [0.4.0] - 2026-11-23

### Added

- `braceml agents` writes `docs/llms.txt`, the BraceML reference for AI assistants, into the project's
  AGENTS.md (https://agents.md/) between `braceml:start` and `braceml:end` markers. It creates the file if
  needed and updates the section on later runs. (cli) ([421ebfa])

### Fixed

- `braceml <file>`, `braceml fmt` and `braceml convert` print "Can't read '<file>': file not found." and exit
  with code 1 when an input file doesn't exist, instead of a raw Node stack trace. Other read errors, such as
  passing a directory, still surface unchanged. (cli) ([f87d5f6])

### Docs

- The repo's own AGENTS.md uses the same markers, `pnpm agents:update` refreshes it, and a test fails when it
  drifts from `docs/llms.txt`. The spec link in `llms.txt` is now a full URL so it works outside this repo.
  ([421ebfa])
- A full-width banner at the top of the README, with the nested-brace art from the BraceML cover and
  "BraceML · No closing tags", in place of the plain heading. ([39660e9])

### Changed

- The other packages were released at 0.4.0 without changes of their own, to keep one version.

## [0.3.0] - 2026-10-31

### Added

- The React target, `@braceml/react`: `` braceml`…` `` templates in `.jsx` and `.tsx` files, a Vite plugin
  that compiles them to JSX, the `Await` component, and `-t react` in the CLI. (react, cli) ([f74fa82])
- A formatter: `braceml fmt` and `format()` in core. (core, cli) ([6e5f91f])
- An HTML to BraceML converter: `braceml convert` and the new `@braceml/convert` package. (convert, cli)
  ([6e5f91f])
- `@braceml/prettier-plugin`, which formats `.braceml` files with Prettier. (prettier-plugin) ([6e5f91f])
- Source maps from the Svelte preprocessor and the React Vite plugin. (core, svelte, react) ([6e5f91f])
- The language server works in `.jsx` and `.tsx` templates and can format documents, and the VS Code
  extension highlights BraceML in them. (language-server, VS Code) ([6e5f91f])
- Todo examples for React and Svelte in `examples/todo-react` and `examples/todo-svelte`. ([6e5f91f])
- VS Code highlights `braceml` code blocks in Markdown, including the `svelte braceml` fence. (VS Code)
  ([b1fcfba], [1ec12a6])

### Fixed

- Multi-line text in `pre` and `textarea` no longer gains indentation. (core) ([6e5f91f])

### Docs

- The language docs moved from `spec/SPEC.md` to `docs/language.md`, expanded with a quick start, concepts, a
  cookbook and common mistakes, plus a React guide in `docs/react.md`. ([f74fa82])
- The README is expanded, and its top example is shown as an image highlighted by the VS Code grammar, in dark
  and light versions, because GitHub can't color BraceML tags. The README explains the partial highlighting.
  ([6e5f91f], [2a0d822], [77e111a])
- The docs use `svelte braceml` code fences, since GitHub reads only the first word of a fence and has no
  BraceML grammar. ([1ec12a6])

### Infrastructure

- jsdom is pinned so the tests load on Node 20. ([6e5f91f])

## [0.2.0] - 2026-10-31

The first version published to npm.

### Added

- `@braceml/language-server`: compiler diagnostics, warnings for code that compiles but misleads, completion
  and hover, for `.braceml` files and Svelte template blocks. The VS Code extension bundles it.
  (language-server, VS Code) ([0bb847b])
- `BraceMLError` has a `reason` property that holds the message without the position and the code frame.
  (core) ([0bb847b])

### Changed

- The CLI package is now `@braceml/cli`, because npm rejects the name `braceml` as too similar to `brace` and
  `braces`. The command is still `braceml`. (cli) ([83a456f])

### Fixed

- VS Code highlights `else if`, `then` and `catch` after a closing brace. The grammar test now stubs
  `source.js`, so these keywords are tested. (VS Code) ([1c0e99f])

### Docs

- A guide for using BraceML with Svelte (`docs/svelte.md`): setup, component syntax, preprocessor options and
  troubleshooting. It tells Tailwind users to use the `class` attribute, because Tailwind's scanner doesn't
  see selector classes. ([7b8a856], [6f1882a], [83a456f])
- The README links the brace-store example. ([08f4ddb])

### Infrastructure

- CI builds before testing, so the language server's stdio test runs against the built server. ([0bb847b])
- The release workflow passes the npm token to setup-node's `.npmrc`. ([bf1e4a5])

## 0.1.0 - 2026-10-31

The first version. It was not published to npm.

### Added

- The language: elements written as `tag#id.class attr=value` with `{ }` children, a quoted text body or a
  `>` single child; `if`, `each`, `await`, `key` and `snippet` blocks; `@render`, `@html`, `@const` and
  `@debug`; comments; and Svelte directives passed through. Specified in `spec/SPEC.md` with shared
  conformance fixtures in `spec/fixtures`. ([930a016])
- `@braceml/core`: the parser, the AST, errors with code frames and the markup printer shared by the targets.
  (core) ([930a016])
- `@braceml/html`, the HTML target. (html) ([930a016])
- `@braceml/svelte`, the Svelte 5 target, with a preprocessor for `svelte.config.js` that compiles
  `<template lang="braceml">` blocks. (svelte) ([930a016])
- The `braceml` CLI: `braceml <file> -t html|svelte -o <file>`. (cli) ([930a016])
- A VS Code extension with a grammar for `.braceml` files and `<template lang="braceml">` in `.svelte` files,
  and snippets. (VS Code) ([930a016])
- A SvelteKit example in `examples/sveltekit`. ([930a016])
- `docs/llms.txt` and AGENTS.md, the reference for AI assistants. ([930a016])

### Infrastructure

- CI, and a release workflow with Changesets. ([930a016])

[0.8.1]: https://github.com/pavlovt/braceml/compare/0a95e5c...ef8d652
[0.8.0]: https://github.com/pavlovt/braceml/compare/f6374c7...0a95e5c
[0.7.0]: https://github.com/pavlovt/braceml/compare/e5b6e10...f6374c7
[0.6.0]: https://github.com/pavlovt/braceml/compare/8ef2f2c...e5b6e10
[0.5.0]: https://github.com/pavlovt/braceml/compare/d829c57...8ef2f2c
[0.4.0]: https://github.com/pavlovt/braceml/compare/2ceef45...d829c57
[0.3.0]: https://github.com/pavlovt/braceml/compare/e89f0e4...2ceef45
[0.2.0]: https://github.com/pavlovt/braceml/compare/930a016...e89f0e4
[930a016]: https://github.com/pavlovt/braceml/commit/930a016
[7b8a856]: https://github.com/pavlovt/braceml/commit/7b8a856
[6f1882a]: https://github.com/pavlovt/braceml/commit/6f1882a
[08f4ddb]: https://github.com/pavlovt/braceml/commit/08f4ddb
[1c0e99f]: https://github.com/pavlovt/braceml/commit/1c0e99f
[0bb847b]: https://github.com/pavlovt/braceml/commit/0bb847b
[bf1e4a5]: https://github.com/pavlovt/braceml/commit/bf1e4a5
[83a456f]: https://github.com/pavlovt/braceml/commit/83a456f
[f74fa82]: https://github.com/pavlovt/braceml/commit/f74fa82
[6e5f91f]: https://github.com/pavlovt/braceml/commit/6e5f91f
[b1fcfba]: https://github.com/pavlovt/braceml/commit/b1fcfba
[1ec12a6]: https://github.com/pavlovt/braceml/commit/1ec12a6
[2a0d822]: https://github.com/pavlovt/braceml/commit/2a0d822
[77e111a]: https://github.com/pavlovt/braceml/commit/77e111a
[421ebfa]: https://github.com/pavlovt/braceml/commit/421ebfa
[f87d5f6]: https://github.com/pavlovt/braceml/commit/f87d5f6
[39660e9]: https://github.com/pavlovt/braceml/commit/39660e9
[0685f80]: https://github.com/pavlovt/braceml/commit/0685f80
[a6defc8]: https://github.com/pavlovt/braceml/commit/a6defc8
[c597e44]: https://github.com/pavlovt/braceml/commit/c597e44
[c852ef9]: https://github.com/pavlovt/braceml/commit/c852ef9
[f0b7d21]: https://github.com/pavlovt/braceml/commit/f0b7d21
[641a6aa]: https://github.com/pavlovt/braceml/commit/641a6aa
[fef92c3]: https://github.com/pavlovt/braceml/commit/fef92c3
[0f793e8]: https://github.com/pavlovt/braceml/commit/0f793e8
[d1fe36a]: https://github.com/pavlovt/braceml/commit/d1fe36a
[861ff83]: https://github.com/pavlovt/braceml/commit/861ff83
[f339c20]: https://github.com/pavlovt/braceml/commit/f339c20
[317188d]: https://github.com/pavlovt/braceml/commit/317188d
[67ed089]: https://github.com/pavlovt/braceml/commit/67ed089
[c489df6]: https://github.com/pavlovt/braceml/commit/c489df6
[875ad11]: https://github.com/pavlovt/braceml/commit/875ad11
[efe99d6]: https://github.com/pavlovt/braceml/commit/efe99d6
[8c077f9]: https://github.com/pavlovt/braceml/commit/8c077f9
[6e5809d]: https://github.com/pavlovt/braceml/commit/6e5809d
[71fa8d0]: https://github.com/pavlovt/braceml/commit/71fa8d0
[e0f17f2]: https://github.com/pavlovt/braceml/commit/e0f17f2
[73e2452]: https://github.com/pavlovt/braceml/commit/73e2452
[441b7f9]: https://github.com/pavlovt/braceml/commit/441b7f9
[1d63fb9]: https://github.com/pavlovt/braceml/commit/1d63fb9
[7e6130a]: https://github.com/pavlovt/braceml/commit/7e6130a
[50583d9]: https://github.com/pavlovt/braceml/commit/50583d9
[d2df508]: https://github.com/pavlovt/braceml/commit/d2df508
[e72e28c]: https://github.com/pavlovt/braceml/commit/e72e28c
[faaba9f]: https://github.com/pavlovt/braceml/commit/faaba9f
[b15e633]: https://github.com/pavlovt/braceml/commit/b15e633
[d0525b5]: https://github.com/pavlovt/braceml/commit/d0525b5
[031341a]: https://github.com/pavlovt/braceml/commit/031341a
[ad27803]: https://github.com/pavlovt/braceml/commit/ad27803
[ec7e144]: https://github.com/pavlovt/braceml/commit/ec7e144
[e34fbba]: https://github.com/pavlovt/braceml/commit/e34fbba
[a74dbe7]: https://github.com/pavlovt/braceml/commit/a74dbe7
[1b1107b]: https://github.com/pavlovt/braceml/commit/1b1107b
[6a02962]: https://github.com/pavlovt/braceml/commit/6a02962
[170d364]: https://github.com/pavlovt/braceml/commit/170d364
[bd7249b]: https://github.com/pavlovt/braceml/commit/bd7249b
[c6402b3]: https://github.com/pavlovt/braceml/commit/c6402b3
[2ebb350]: https://github.com/pavlovt/braceml/commit/2ebb350
[f15875b]: https://github.com/pavlovt/braceml/commit/f15875b
[fa73121]: https://github.com/pavlovt/braceml/commit/fa73121
[b111341]: https://github.com/pavlovt/braceml/commit/b111341
[e63826e]: https://github.com/pavlovt/braceml/commit/e63826e
