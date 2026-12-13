# Audit remediation plan

The plan for the findings in [audit.md](audit.md), checked against the code on 2026-12-13 (main at `2262f04`).

## Status (2026-12-13)

Phase 1 (WP1–WP12) and Phase 2 (WP13–WP16) are committed on main: 66 commits since the audit, `pnpm test` 1,608 of
1,608, `pnpm typecheck` clean. The WP7, WP13 and WP15 work was reviewed by Opus and the review findings were fixed.
Detailed plans for the two scanners are WP13 (`packages/core/src/scan.ts`) and WP15 (`findTemplates` in
`packages/core/src/templates.ts`).

Not done yet: Phase 3 (WP17, WP18; both change core's API and need approval), Phase 4 (editors and language server),
Phase 5 (CI, tests and config), Phase 6 (polish), and the release. Open decisions: D1 (what components see in
Express; `{typeof process}` is readable from any template), D2 (URL scheme sanitization), D3 (`parse5` and
`fast-check`), D4 (Windows and Node 24 in CI), whether `class=""` is kept, and whether the two functions
`protectMarkdownCode` and `unprotectMarkdownCode` (added to `@braceml/core` by WP11) stay public.

## What the check found

`pnpm test` passes: 1,337 of 1,337 tests, 40 of 40 files. The three `tests/check.test.ts` failures and the `EPERM` the
audit reports did not happen here, so they depend on the machine or the timing. The `rmSync` retry is still worth adding.

Each claim below was run through the compilers, or read in the code:

| Finding | Result |
|---|---|
| P0.1 unclosed `/*` and `/-` throw even with `errors: []`; `diagnostics.ts` calls `parse()` outside its `try` | **Confirmed** |
| P0.3 `@const y = f(1) // it's fine` throws *Unterminated string*; `@html raw // note` prints `{@html raw // note}` | **Confirmed** |
| P0.4 `switch   x {` fails with *'case' outside a 'switch'*; `div {     ...props}` fails | **Confirmed** (an error, not a silent `<switch>`) |
| P0.5 `\"` inside `js'''…'''` loses its backslash | **Confirmed** |
| P0.8 Angular `attr.aria-label="Hi {{ name }}"` | **False positive.** `@angular/compiler` parses it as an attribute binding (`BindingType.Attribute`) named `aria-label`. Valid Angular, no change. |
| P0.9 Astro `await` in `if` prints `a ? ( {(async …)()} ) : null`; a component's slot snippet turns `@render header()` into `{header()}` | **Confirmed** |
| P0.10 React `svelte:element` keeps `onclick` and `for` unmapped | **Confirmed** |
| P0.10 React `interpolate()` with `'}'` inside a string | **Not reproduced**: `href="/u/{ok ? '}' : 'none'}"` compiles correctly |
| P0.11 Vue `style:color` with a multi-line string prints a raw newline inside a JS string | **Confirmed** |
| P0.12 html: `p '{a // c` + newline + `}'` → `SyntaxError`; `each xs as i, i` → JS `SyntaxError` instead of a BraceML error; a snippet's default `(a = b)` → `ReferenceError`; `'{constructor}'` prints `function Object()`; `{...o}` prints inherited keys | **Confirmed** |
| P0.12 html `@const y = 1 // c` | **Not reproduced**: renders correctly |
| P0.12 Express passes `components: []` when `settings.views` is unset | **Confirmed** (`componentResolver([])` finds nothing) |
| P0.12 Express gives components the page's locals | **A design decision, not a bug**: the code comment says it is on purpose. See D1. |
| P0.13 `parseJsonc` unguarded at `check.ts:445`; `paths` repointed only without `baseUrl` (`check.ts:468`) | **Confirmed in the code** |
| P0.15 Tree-sitter `class_name` is `[A-Za-z_][\w-]*`, while [language.md:504](language.md#L504) allows any character but whitespace and a few others | **Confirmed** |
| P0.15 / P1 CI runs `ubuntu-latest` only; `tsconfig.json` `include` leaves out `packages/*/test` and `scripts` | **Confirmed** |
| P2 missing `.gitignore` in 7 examples | **Not needed**: the root `.gitignore` already covers `node_modules`, `dist`, `build` and `.svelte-kit` |
| P3 stale `.vsix`, `.obj`, `.lib` files | **Local files only**: they are already git-ignored. Delete them by hand. |
| P2 "35 changesets" | There are 36 |

Most of the P1–P3 items were not run. Since the repo's rule is to write a failing test first, every fix below starts
by reproducing its finding. A finding that doesn't reproduce gets a regression test and is closed.

## How the work is ordered

The audit fixes the scanning bugs one by one in Phase 1, then replaces that code with a shared scanner in Phase 2,
so the same code would be written twice. Here the order changes:

1. Fixes that don't touch JS scanning, each one independent and small.
2. The shared JS scanner, which closes the scanning bugs together.
3. The structural changes, each needing approval first.
4. Editors, CI and polish.

Every fix follows the repo rules: a failing test or fixture first; a line under `## Unreleased` in `CHANGELOG.md`
naming the package; a changeset (patch for fixes, minor for a new option); and `pnpm test` and `pnpm typecheck`
before each commit. `parser.ts` is touched by WP1, WP2, WP9 and WP14, so those run one after another, never in
parallel. WP3–WP8 touch separate packages and can run in parallel sessions.

## Models and effort

| Tier | Use for |
|---|---|
| **Opus 5.5, xhigh** | Designing the shared scanners and AST `Loc` spans: cross-package API, subtle lexing |
| **Opus 5.5, high** | Parser and printer fixes whose failure is silent; security review; reviewing the big refactors (`opus-review`) |
| **Sonnet 5.5, high** | Codegen fixes in one target that need care: JSX printer, source maps, Windows paths |
| **Sonnet 5.5, medium** | A clear fix with a clear test in one or two files: most of the bug list |
| **Sonnet 5.5, low** | Mechanical one-line fixes, CI YAML |
| **Haiku 5.5, low** | Lists and config: tag tables, event names, version alignment, `permissions:` |

For the big refactors, the chain is `opus-plan` → `sonnet-work` → `opus-review`, with the user's request and the
full previous output passed along each step.

## Decisions needed first

- **D1 Express globals**: should components keep seeing per-request locals (today's behaviour, done on purpose),
  or only `app.locals` and the attributes they're given? The second is a breaking change for anyone who relies on
  the first.
- **D2 URL scheme sanitization** in `@braceml/html` (`javascript:` in `href`/`src`): an opt-in option (minor) or
  nothing. Expressions are already escaped.
- **D3 New dev dependencies**: `parse5` for checking html fixtures, and `fast-check` for property tests. Global
  rules forbid adding these without a yes.
- **D4 CI cost**: is adding `windows-latest` and Node 24 to the matrix worth roughly 2× CI minutes?

## Phase 1: independent fixes

| WP | Fix | Files | Model / effort |
|---|---|---|---|
| WP1 | Parse `/*` and `/-` inside `recoverable()`; make `skipBrokenNode()` handle `'''`, `` ` `` and `(…)`; put `parse()` inside the `try` in `diagnostics.ts` (P0.1) | core `parser.ts`, language-server `diagnostics.ts` | Sonnet, high |
| WP2 | Replace the fixed-length `src.slice(pos, pos + n)` lookaheads (lines 562, 587, 1122, 1130, 1140, 1201) with sticky `/y` regexes (P0.4) | core `parser.ts` | Sonnet, medium |
| WP3 | Astro: emit `Await` and `printDynamic` as bare expressions, adding braces only in child position; stop registering a component's direct-child snippets (P0.9) | astro `index.ts` | Sonnet, high |
| WP4 | React: track `svelte:element` apart from `component` so attributes and events are mapped and `@html` works; cache `bind:this` in `printRef` with `{@attach}`; take the raw template from `code` in `vite.ts` for CRLF (P0.10) | react `print.ts`, `vite.ts` | Sonnet, high |
| WP5 | Vue and Angular: escape `\n` and `\r` in the JS strings of `class:` and `style:` (P0.11) | vue, angular `index.ts` | Sonnet, low |
| WP6 | `@braceml/html` compile: emit `expr()` with the trailing newline it was checked with; raise a BraceML error on duplicate `each` names; run `scanNames` on snippet defaults; check `@const` TDZ (P0.12, P1) | html `render.ts` | Sonnet, medium |
| WP7 | `@braceml/html` security: `Object.hasOwn` in `$$attrs`, own-property lookups in `$$get`/`$$strict`, `realpathSync` in `renderFile`; D2 if chosen. Express: `components` falls back to `undefined`, not `[]`; D1 if chosen; leave the `settings`/`cache` key names alone (P0.12, P3) | html `render.ts`, `node.ts`, express `index.ts` | Sonnet, medium for the work; **Opus, high** to review the security half |
| WP8 | `braceml check`: guard `parseJsonc`; repoint `paths` with or without `baseUrl`; keep absolute paths outside the mirror in `Mirror.locate`; print unmatched `ngc` stderr; handle `ENOENT` in `Mirror.update` and new folders in `--watch`; add `.braceml` to `SKIP`. Tests: `rmSync` with `maxRetries: 3` (P0.13, P3) | cli `check.ts`, `tests/check.test.ts` | Sonnet, high (Windows paths, watch races) |
| WP9 | `parseTripleText`: unescape only the delimiter's quote (P0.5). First check [language.md](language.md) on escapes inside `'''`. | core `parser.ts` | Sonnet, medium |
| WP10 | Formatter: keep an attribute group that holds only comments (P1) | core `format.ts` | Sonnet, low |
| WP11 | Markdown: mask code spans before `splitInterpolation()`; skip HTML tags in `markdownInline`; leave attribute escaping to the targets; don't run `checkDollarBrace` on `` md` `` code blocks (P0.6) | core `markdown.ts`, `parser.ts:777`, markdown `index.ts` | Sonnet, high |
| WP12 | Converters: keep `<pre>`/`<textarea>` whitespace in nested elements and in the normalizers; recurse into children of `<pre>` in `htmlToBraceml`; stop double-escaping JSX string literals; guard `key?.exp` and `<slot v-if>` in Vue (P0.14) | convert `angular.ts`, `svelte.ts`, `vue.ts`, `index.ts`, `react.ts` | Sonnet, medium |

WP1, WP2 and WP9 all edit `parser.ts`, so they run in that order. WP3–WP8 and WP10–WP12 can run in parallel.

## Phase 2: shared scanners (approval needed: more than 5 files)

| WP | Fix | Model / effort |
|---|---|---|
| WP13 | **Shared JS expression scanner** in `@braceml/core`: quotes, nested template literals with `${…}`, `//` and `/* */` comments, regex literals, bracket depth that never goes below 0. Used by `parser.ts` (`braceEndOnLine`, `readLineExpression`, `readHeader`, `splitEachHeader`, `readAttributeName`, comments inside `tag(…)`), `interpolation.ts` (`applyFilters`, and the tighter filter-name regex from P3), `format.ts` `mapStrings`, `classes.ts` `literals`, react `interpolate`, language-server `navigation.ts`. Closes P0.2, P0.3, P0.5, P1 navigation, P3 filters, and `skipJsString` pointing at the opening quote (P2). | `opus-plan` **Opus, xhigh** → `sonnet-work` **Sonnet, high** → `opus-review` **Opus, high** |
| WP14 | `printer.ts` `class` handling: escaping of `"`, `\` and `'`; keep `class=""`; Svelte column mapping (P0.7, first half). Runs after WP13, which it builds on. | Sonnet, high |
| WP15 | **Shared `<template lang="braceml">` scanner** that skips HTML comments, `<script>`, `<style>`, and BraceML strings and comments; one map of escape and CRLF offsets, used by svelte, vue, astro, prettier-plugin and language-server `regions.ts` (cross-cutting 3, P1 LSP offsets) | `opus-plan` **Opus, high** → `sonnet-work` **Sonnet, high** → `opus-review` **Opus, medium** |
| WP16 | `convert/src/shared.ts`: one copy of `UnsupportedError`, `quoteText`, `textLine`, `elementLines`, `oneLine` and spread ordering. A refactor with no behaviour change (cross-cutting 5), after WP12. | Sonnet, medium |

## Phase 3: structure (approval needed: core API)

| WP | Fix | Model / effort |
|---|---|---|
| WP17 | `Loc` spans on AST sub-nodes and `BraceMLError.endOffset`; replace `findInSource` and `codeRanges`; split `keepComments` from lowering (filters, markdown); source-map line marks (P0.7, second half; cross-cutting 2; P2 coarse offsets) | `opus-plan` **Opus, xhigh** → `sonnet-work` **Sonnet, high** → `opus-review` **Opus, high** |
| WP18 | `MarkupDialect` cleanup: `innerHtml(node, ctx)` and `copy()` in Vue/Angular `@html`, slots, `each` and snippets; spread order of `class`/`style` in html and vue (P1); move `svelteDialect` to `@braceml/svelte`; move `quoteAttr`, `singleQuote` and `splitInterpolation` helpers to core so astro stops depending on react (cross-cutting 4) | `opus-plan` **Opus, high** → `sonnet-work` **Sonnet, high** |

## Phase 4: editors and language server

| WP | Fix | Model / effort |
|---|---|---|
| WP19 | TextMate: `#interpolation` ends at end of line, backtick blocks only at line start, `\\.` in the JSX injection; multi-line `placeholder`/`loading`/`error`, Angular `(click)`, `List<User>.wide`, `/-p`, `@const` with `{}` (P0.15, P2) | Sonnet, medium |
| WP20 | Tree-sitter: widen the selector regex to match language.md:504; `text_language`; Zed `highlights.scm`, `indents.scm`, `folds.scm`; align the `0.0.0`/`0.1.0` versions (P0.15, P2, P3) | Sonnet, medium |
| WP21 | Language server: route `*.component.braceml` to angular and `@props` files to html rules; mirror the parser in `context.ts` (`List<User>`, `Tabs.Root`, `@preview`, `/-`, backtick blocks); in `bin.ts`, catch non-BraceML errors in formatting and merge config instead of replacing it; `import { type Props }` in completion (P1, P2) | Sonnet, high |
| WP22 | VS Code: CRLF in `forward.ts`, overlapping completions, drive-letter case in `mirror.ts`, pass `allowUnknownTags`, the `untitled:` scheme; stop importing `packages/cli/src` privately (P1, P2) | Sonnet, high (Windows-specific) |

## Phase 5: CI, tests and config

| WP | Fix | Model / effort |
|---|---|---|
| WP23 | `ci.yml`: build `editors/vscode` and fail the preview-host test instead of skipping it in CI; Windows and Node 24 if D4 says so; `release.yml`: `permissions: contents: read`, a format check, `test` and `typecheck` before pack, smoke tests for the server examples (P0.15, P1, P2) | Sonnet, low |
| WP24 | Add `packages/*/test` and `scripts` to `tsconfig.json` `include`, then fix the type errors that shows. Only fix the code; don't loosen the tests. (P2) | Sonnet, medium |
| WP25 | `packages/astro/test/`; CRLF, symlink and prototype tests (with WP7); `parse5` and `fast-check` if D3 says so (P1) | Sonnet, medium |
| WP26 | Align the `vitest.config.ts` aliases with `tsconfig.json`; align `typescript` across `examples/*`; optional `peerDependencies` for astro and markdown (P2, P3) | Haiku, low |

## Phase 6: polish

| WP | Fix | Model / effort |
|---|---|---|
| WP27 | Diagnostics UX: `codeFrame` with tabs; a better error for two element bodies; compile errors for hyphenated `class:`/`style:` shorthands; reject `style:x|important` outside svelte (P2) | Sonnet, medium |
| WP28 | `KNOWN_TAGS`: MathML children and SVG filter elements. React `EVENT_NAMES`/`ATTRIBUTE_NAMES`: `onscrollend`, `fetchPriority`, `popoverTarget`. Boolean `style` in React/Astro; the `usesAwait` false positive (P2, P3). | Haiku, low (lists); Sonnet, low (the rest) |
| WP29 | CLI: `CliError` around `parseArgs` and `copy-jsx`; `on:` and escape handling in `preview-data.ts`; cache the class sorter; per-command flag checks; debounce `build --watch`; diffs in `migrate --dry-run`; skip `.git`, `dist` and `build` in `copy-jsx`. Caches: record missing component paths, and match `[\\/]node_modules[\\/]` in the Vite plugins (P1, P2, P3) | Sonnet, medium |
| WP30 | Jest transform: forward source maps, add the `markdown` option, avoid compiling twice (P1, P2) | Sonnet, medium |
| WP31 | Splitting the big files (`parser.ts`, the react converter, `preview-data.ts`, `check.ts`) and the `format.ts`/`errors.ts` performance items: only after WP13 and WP17, under the refactor rules, one step at a time with tests after each | `opus-plan` **Opus, high**, then Sonnet, medium |

## Release

After Phase 1 (or any batch), run the Version Packages release as AGENTS.md describes, using the 36 pending
changesets plus the new ones. Push only after `npm view` shows every package at the new version.
