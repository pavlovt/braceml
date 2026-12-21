# Fix plan for the audit of 2026-12-20

This plans the fix for every item in [audit-2026-12-20.md](audit-2026-12-20.md). The work packages are numbered from
WP1 again; a changelog line names this plan's date with the number ("audit 12-20 WP3").

## What was verified before the plan

The audit was static: nothing in it was run. Before this plan, the security section was run against `f59bc7c`
(the audit's own commit) on Windows 11 with Node 24.22.3 (VS Code's runtime; Node is not installed on this machine).

| Finding | Result | Note |
|---|---|---|
| S1 | Confirmed, run | `compileHtmlFunction("p 'Hello'", { strict: true })({ $$ctx: { pad: '<img src=x onerror=alert(1)>' } })` prints the tag unescaped. Also through `Card {...userProps}` in a strict renderer. Without `strict` the output is clean. `{ $$esc: 1 }` makes the render throw |
| S4 | Confirmed, run | `{ x: 'hi', undefined: 'hi' }` renders the `if x === undefined` branch, with and without `strict`. `NaN` and `Infinity` are shadowed too. Severity is Low, not High: who chooses the top-level names of the data can set any name |
| S5.1 | Confirmed, run | `sCRIPT '{x}'` prints `<sCRIPT>alert(1)</sCRIPT>`; `script '{x}'` prints the text raw, as documented. Needs the author to write the mixed-case tag: Low |
| S5.2 | Confirmed, run | `script { 'const a = "</scr' 'ipt><img src=x>"' }` prints `</script>` inside the script. The author's own text: a missing error, Low |
| S6.4 | Confirmed, run | A `class` array that holds itself ends in `RangeError: Maximum call stack size exceeded` |
| S2, S3 | Read, not run | The code is as the audit says. A file symlink needs elevation on this Windows account (`EPERM`). `componentResolver(dir)('../outside/Secret')` called directly does return the file outside |
| S8 | Confirmed by reading | `publish` runs `pnpm install --frozen-lockfile` with `id-token: write`. The `npm` environment was decided "not now" in the plan of 12-18 (Q7) |
| S5.3, S6.1 to S6.3, S7, S9 and sections 2 to 4 | Not run before the plan | Each work package runs them first: see the first rule below |

Baseline of `pnpm test` at `f59bc7c` on this machine, with six other processes running: 71 files, 4,221 passed, 3 skipped,
8 failed. Seven of the eight are timeouts of tests that start a child process (`cli.test.ts` "missing input file",
`html-render.test.ts` "--module", three in `migrate-unknown-tags.test.ts`, `tailwind.test.ts` "misses the classes before the
last one", `vscode-preview-host.test.ts` "starts, renders again"), and one is `react.test.ts` "has a different key for another
option or version of BraceML". They are run again alone before the last review.

## Rules for every work package

- **A failing test or fixture first, and it is the verification.** The audit ran nothing, so the test is where a finding
  is shown to be real. A finding whose test passes without a fix is "not reproduced": the test stays as a regression test,
  no code changes, and the report says so ("Running an audit" in [audit-plan.md](audit-plan.md)).
- A claim about a target is checked with that target's own compiler (`tests/targets.ts`) before code changes.
- The tests of the files a package touched, and `tsc --noEmit`, before it is reported done. The whole suite runs between waves.
- A line under `## Unreleased` in `CHANGELOG.md` naming the package, and a changeset (patch for a fix, minor for a new
  option or a new error on input that compiled or rendered before).
- A fixture's expected output changes only where the package says so, and only that fixture is regenerated.
- No commit and no push until asked. Git refuses this folder on this machine (ownership check), so the diff of a wave
  is taken against a copy of the tree made before WP1.
- Each work package runs on an agent with the model and effort named in its row.
- Scanning follows AGENTS.md: `walkCode` and `skipBalanced` for JavaScript, `findTemplates` for blocks, `Object.hasOwn`
  for a name from data.

## Models and effort

The tiers of the two earlier plans, unchanged:

| Tier | Use for |
|---|---|
| **Opus 5.5, high** | A fix whose design is a security decision or touches the parser's limits; reviewing those |
| **Sonnet 5.5, high** | A fix in a printer, the renderer or a scanner where a wrong result is silent |
| **Sonnet 5.5, medium** | A clear fix with a clear test in one or two files |
| **Sonnet 5.5, low** | A flag, a diagnostic or a test wired through existing code |
| **Haiku 5.5, low** | Docs tables, YAML keys, config |

## Decisions, with the default that is taken

| | Question | Default taken |
|---|---|---|
| Q1 | S4: may data hold the names `undefined`, `NaN` and `Infinity` | No: the three are never read from the data, with and without `strict` |
| Q2 | S3: a component reached through a link that leads out of its directory | Refused, as `docs/server.md` already says; `componentResolver` also refuses a name that is not a component name |
| Q3 | S8: an `npm` environment for the publish job | Still not now (Q7 of 12-18: only the owner can name it on npmjs.com). `--ignore-scripts` only |
| Q4 | Vue and Angular: `online={x}` on a component is read as the event `line` | On a component, `on` + a lower-case name is an event only when it is a DOM event name; any other name is a prop. On an HTML element nothing changes |
| Q5 | Angular: `td colspan={n}` prints `[colspan]` | `[attr.name]` for a name that is an HTML attribute with no DOM property of that name, checked with Angular's compiler first. The first audit got an Angular claim wrong, so no code before the compiler says so |
| Q6 | S5.2: text of `script` and `style` split over several nodes | The closing-tag check reads the joined text. A new error: minor bump for core |
| Q7 | Section 3: streaming HTML and a Fastify adapter | Not planned here: they are documented limitations and roadmap items |
| Q8 | Section 3.2: Vue, Angular and Astro in the playground | Added (WP26), since the compilers run in the browser already |

## Phase 1: security

| WP | Items | Fix | Files | Model / effort |
|---|---|---|---|---|
| WP1 | S1, S4, S6.4 | Tests first in `tests/html-security.test.ts`: a `$$` name in the data, at the top level and through a component spread, is never read by compiled code in `strict`; `undefined`, `NaN`, `Infinity` are not read from data (Q1); a `class` value that is cyclic or 10,000 deep gives an error with the file and line, not a `RangeError`. Then "What the renderer trusts" in `docs/server.md` | html `render.ts`, the security test, `docs/server.md` | Sonnet, high |
| WP2 | S5.1, S5.2 | Tests first: `sCRIPT`, `sTYLE` are raw-text elements like `script`, `style`; the joined text of a raw-text element is checked for its closing tag (Q6), in every target that prints it | core `parser.ts`, `printer.ts`, a new `tests/raw-text.test.ts` | Sonnet, high |
| WP3 | S2, S7, S9 (`-t toString`) | Tests first (`it.skipIf` where a file symlink can't be made; a junction where one is enough): `copy-jsx` never writes through a link and never to a path outside `-o`; `Mirror.refresh` skips a link as `sync` does and a circular junction ends; `-t toString` is "unknown target" | cli `index.ts`, `mirror.ts`, `tests/cli.test.ts`, `tests/check.test.ts` | Sonnet, high |
| WP4 | S3 | Tests first: a component file that is a link out of its directory is refused (Q2), with the same real-path rule as a view; `componentResolver` refuses a name with a path in it; a views directory that is itself a junction still works | html `node.ts`, `tests/html-renderer.test.ts` | Sonnet, medium |
| WP5 | S5.3, the shared `code` flag (2.1), the sentinel (S9) | Tests first in `tests/markdown.test.ts`: `<script>` text in full Markdown is checked for `</script`; `{name}` after a `<style>` or `<script>` is still an expression; no `\uE002` in the output; literal `bRaCeMl0bRaCeMl` text survives | markdown `index.ts`, the Markdown test | Sonnet, high |
| WP6 | S6.1 to S6.3, `codeSpan` (2.1) | Tests first in `tests/performance.test.ts` and `tests/nesting.test.ts`: `'* **'` 5,000 times gives the nesting error, not a stack overflow; 20,000 backticks, `<` or `[` parse in linear time (a step count, or a bound today's code fails); an unclosed backtick run is literal text | core `markdown.ts`, two tests | Opus, high |
| WP7 | S8, S9 (playground URL, webview roots) | `--ignore-scripts` in the publish job; the docs page escapes the URL and refuses `javascript:`; `localResourceRoots: []` | `release.yml`, playground `docs/+page.ts`, vscode `preview.ts` | Sonnet, low |
| R1 | Review | One review of the diff of WP1 to WP6 with the audit's section 1: does each fix close the finding, what does it miss, what does it break | none | Opus, high |

WP1 to WP7 touch different files and run together. R1 follows; what it finds is fixed on the tier of the package it is in.

## Phase 2: silent wrong output in the targets

| WP | Items (audit 2.2, 2.3) | Files | Model / effort |
|---|---|---|---|
| WP8 | React and Astro printer: `class:name={a \|\| b}` precedence, `style:` before `style=`, `if a ? b : c`, `@debug`, `snippet row<T,>`, `@html` in a void element (all four targets), `svelte:element` comments, `@const` and sibling snippets, `splitDeclarations` with `walkCode`, `each` heuristics; Astro `await a ? b : c` and `class:list` after a spread | react `print.ts`, astro `index.ts`, core `printer.ts` (void `@html` only), fixtures | Sonnet, high |
| WP9 | Vue: quotes in a `class:` key, `on…` props (Q4), `svelte:element this="h{level}"`, `each … else` on an iterable, `:class` twice, `style` between spreads, quoted `bind:value`, the `@render` hint, `{{` in text | vue `index.ts`, fixtures | Sonnet, high |
| WP10 | Angular: `on…` props (Q4), `[attr.x]` (Q5), `@const x = 1, y = 2`, `parseAll`, `class:w-1/2`, quoted `class:on`, the ICU regex | angular `index.ts`, fixtures | Sonnet, high |
| WP11 | html renderer: `@props Object`, typed `...rest as T`, a hyphen in a component name, destructuring defaults in `scanNames` and `usesAwait`, quoted `class:on="{flag}"`, component children through `printBody`, the five `compileHtmlCheck` items, the four Low items, `file:line` in the errors of `$$component`, `$$render` and `$$void`; Express `..sub` views | html `render.ts`, `node.ts`, express `index.ts` | Sonnet, high |
| WP12 | `findTemplates` (a generic `<script>`, `<template-card>`, mismatched quotes), `jsxTemplates` (`'https://'`, comments, strings), `constRune` with type arguments, `walkCode` before `from` | core `templates.ts`, `scan.ts` | Sonnet, high |
| WP13 | React converter: `Array.from(rows, fn)`, hoisted aliases that an inner scope shadows, `Converter.name`, `dropFragmentImport` | convert `react.ts`, `react-same.ts`, `react-jsx.ts` | Sonnet, high |

WP11 comes after WP1 and WP4 (the same files); WP8 after WP2 (`printer.ts`). The others are independent.

## Phase 3: core, CLI, converters and tools

| WP | Items | Files | Model / effort |
|---|---|---|---|
| WP14 | `format()`: multi-line inline backtick text, comments in a one-line group, a wrapped unquoted value with a comma | core `format.ts` | Sonnet, high |
| WP15 | `parseProps` empty default, `readPropsValue` after a comment, `parseBacktickBlock` closing early, the `parser.ts:840` slice (S6.3), `skipBrokenNode` and `"""`, `lint()` false positives, `applyFilters` and `//`, `positionAt` | core `props.ts`, `parser.ts`, `lint.ts`, `interpolation.ts`, `errors.ts` | Sonnet, high |
| WP16 | `@braceml/svelte/eslint` (six items), `compileSvelteFile` and trailing spaces, `joinWithMap` | svelte `eslint.ts`, `index.ts`, core `sourcemap.ts` | Sonnet, high |
| WP17 | `braceml lint --markdown` with `@props`, `allowUnknownTags` as a list, skipped folders and sorted `--json`; `braceml preview`: defaults and types of `@props`, `memberShape`, `preview-tokens` with `walkCode`, `--css` and `</style>` | cli `lint-command.ts`, `preview-data.ts`, `preview-values.ts`, `preview-tokens.ts`, `preview.ts` | Sonnet, medium |
| WP18 | `braceml check`: `--fail-on-warnings` and `--threshold` outside Svelte, dangling links and file-to-folder swaps, empty Eleventy front matter, the double first report in `--watch`, multi-line `ngc` errors; `braceml agents`: `CLAUDE.md` as the target, CRLF; `build --watch`: dot folders and new selectors; uncaught `ENOTDIR`, `EISDIR`, `JSON.parse` | cli `index.ts`, `mirror.ts`, `check.ts`, `agents.ts` | Sonnet, medium |
| WP19 | Converters: `quoteText`, Vue `#children`, Angular `attr.`, a comment in `textarea`, grouped `@case`, `track(x.id)`, Svelte `oneLine` and `snippetHeader` through the shared scanner | convert `shared.ts`, `vue.ts`, `angular.ts`, `svelte.ts` | Sonnet, medium |
| WP20 | Language server: `parseProps` outside `try`, `skipString` and quotes in `{…}`, `)` in a group, quick fixes on chained elements and JSX lines, `navigation.ts` (defaults, typed `@const`, object keys), `importOf`, folding ranges, `@render` completion, `doctype`, `validate` in `bin.ts` | language-server `features.ts`, `context.ts`, `actions.ts`, `navigation.ts`, `completion.ts`, `bin.ts` | Sonnet, high |
| WP21 | VS Code preview host: the timer with two refreshes in flight, `open()` after `asExternalUri`; the header comment | vscode `preview-host.ts`, `preview.ts` | Sonnet, medium |
| WP22 | Prettier plugin: a rejected Tailwind sorter stays cached, the 200-character slice. React Vite and Jest: lint columns through `inFile`, the import on line 1, a map from the inner transformer | prettier-plugin `index.ts`, react `vite.ts`, `jest.ts`, `index.ts` (`Await` loop) | Sonnet, medium |

WP15 comes after WP2 and WP6 (the parser), WP18 after WP3 (`index.ts`, `mirror.ts`), WP21 after WP7 (`preview.ts`).

## Phase 4: parity, editors, configuration and docs

| WP | Items | Files | Model / effort |
|---|---|---|---|
| WP23 | `classNames` and unquoted object keys (3.1) | core `classes.ts`, `tests/tailwind.test.ts` | Sonnet, medium |
| WP24 | Grammars: TextMate (`#id`, groups after type arguments and `[…]`, multi-line `{…}` and `@props` defaults), tree-sitter and Zed injections for a spread and `@attach`, the scanner and comments in prop types; backtick pairs in VS Code and Zed; snippets for `javascriptreact` and `typescriptreact`; the preview icon | `editors/` | Sonnet, medium |
| WP25 | Eleventy: `indent`, `addWatchTarget` | eleventy `index.ts` | Sonnet, low |
| WP26 | Playground: Vue, Angular and Astro (Q8), duplicate heading ids, `lang`, the TypeScript version; `eval-agent.ts` (duplicate targets, a timeout, one failed worker, backticks in a table), `render-example.ts` and CRLF | `playground/`, `scripts/` | Sonnet, medium |
| WP27 | `prettier --check .github` in `ci.yml`, `timeout-minutes` in every job, `tree-sitter-cli` from the workspace, `@braceml/markdown` as an optional peer of the CLI, paths for `@braceml/svelte/eslint` and the language server in `tsconfig.json` and `vitest.config.ts` | workflows, `package.json`, configs | Haiku, low |
| WP28 | Docs: filters and regex literals in `language.md`, `markdown` in the options table of `server.md`, and `docs/llms.txt` where the spec changed, then `pnpm agents:update` | docs | Haiku, low |

## Phase 5: a second look

| WP | What | Model / effort |
|---|---|---|
| R2 | A review of the whole diff since the copy of the tree, with this plan and the audit | Opus, high |
| WP29 | `pnpm test` and `pnpm typecheck` with nothing else running. Then the status of every finding is written into `audit-2026-12-20.md`: fixed in which WP, or not reproduced, with the test that shows it | By hand with the session's model; no agent |
| WP30 | The release, 0.9.0: by the owner, as AGENTS.md says | The owner |

## Order

1. WP1 to WP7 together, then R1 and its fixes, then the whole suite.
2. WP8 to WP13 (WP11 after WP1 and WP4, WP8 after WP2), then the whole suite.
3. WP14 to WP22, then the whole suite.
4. WP23 to WP28.
5. R2, WP29. WP30 on the owner's word.

## Status

WP1 to WP28 are done: WP1 to WP27 in `fd5eced`, then R2 (an Opus review of the whole diff), WP11 (which `fd5eced` had left out) and the
fixes R2 asked for. WP29 is written in section 7 of [audit-2026-12-20.md](audit-2026-12-20.md). WP30 is the owner's.
