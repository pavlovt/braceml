# Audit remediation plan

The plan for the findings in [audit.md](audit.md), checked against the code on 2026-12-13 (main at `2262f04`).

## Status (2026-12-13)

All work packages WP1–WP31 are done and committed on main: 118 commits from `2262f04` to `d13f951`. `pnpm test`:
50 files, 1,798 tests pass. `pnpm typecheck` is clean. The WP7, WP13 and WP15 work was reviewed by Opus and the
review findings were fixed. Everything up to `84a27b2` was pushed on 2026-12-17; the later commits of the second audit
(`84a27b2`..`d6062f7`) were pushed on 2026-12-18. Nothing is tagged or published; the release is still to do (see Open).
The second audit (2026-12-17) and its fix plan are in [audit-2026-12-17-plan.md](audit-2026-12-17-plan.md).
The third audit (2026-12-18) and its fix plan, with the rest of the roadmap, are in [audit-2026-12-18-plan.md](audit-2026-12-18-plan.md).

Commits per phase, oldest first. Phases 3 to 6 are interleaved, so their ranges overlap:

| Phase | WPs | First..last commit | Main commits |
|---|---|---|---|
| 1 | WP1–WP12 | `af14883`..`b07cab3` | one or two per WP; WP7 is `e0132bc` and `f187fd0` |
| 2 | WP13–WP16 | `318ee83`..`7e63d83` | scanner `318ee83`; WP14 `7b400e4`, `4f845d4`; WP15 `f7709ea`..`3b3baa6`; WP16 `5902a3a`..`7e63d83` |
| 3 | WP17–WP18 | `b3ae867`..`7ec220a` | WP17 `b3ae867`..`26b776e`; WP18 `feb625a`..`7ec220a` |
| 4 | WP19–WP22 | `260f8fb`..`c30ff21` | one per WP: `260f8fb`, `b3358d8`, `3bcfd1b`, `c30ff21` |
| 5 | WP23–WP26 | `ef5c4e4`..`1603f79` | WP23 `ef5c4e4`; WP24 `a51936c`; WP25 `7aa7a61`; WP26 `1603f79` |
| 6 | WP27–WP31 | `96f2f08`..`d13f951` | WP27 `96f2f08`, `17c2450`; WP28 `c73a589`, `fdaeee3`; WP29 `571fcaa`..`29ac81b`; WP30 `1f81671`; WP31 `bff7a78`..`d13f951` |

Decisions taken (defaults, since no answer was given):

- D1: components keep seeing per-request locals in Express (no change). Templates can read any global, e.g. `{typeof process}`.
- D2: no URL scheme sanitization in `@braceml/html`.
- D3: no new dev dependencies (no `parse5`, no `fast-check`).
- D4: `windows-latest` and Node 24 are added to CI.

Dropped or changed on purpose:

- WP18: the `svelteDialect` move to `@braceml/svelte` is not done. It is not a defect: `printMarkup({ target: 'svelte' })`
  is public, so moving it is breaking, or it copies about 150 lines.
- WP18: "astro without react" is not done. `AstroPrinter` extends `JsxPrinter` by design. Only `quoteAttr` and
  `singleQuote` moved to core.
- WP18: `innerHtml` got the signature `(expression, node, ctx)` instead of the audit's `(node, ctx)`. The change is additive.
- WP26: aligning `typescript` across `examples/*` is skipped. It would move `@sveltejs/kit` from 2 to 3 and the Angular
  peers, which is a migration decision. The optional `@braceml/markdown` peerDependency is skipped until that package's
  first npm release (`pnpm install` fails with a 404 today).
- WP28: a boolean `style` in React/Astro does not produce invalid output (`style={{  }}`), so it is left alone.
- WP31: the `shape()` check in `format.ts` stays. It is linear, and it is the guard against the formatter changing a
  template. The EOF `slice` in `groupLines` did not reproduce. The `Parser` class stays whole (no seam). The Angular
  checker stays in `check.ts`.

Measured (WP31): the `errors.ts` line index takes about 70 ms for 4,000 errors, down from about 1,000 ms
(8,000 errors: 4,927 ms down to 117 ms). `format` costs 2.5 to 3 times a parse, which is linear.

Open (not done, found along the way):

- Fixed (WP14 of `audit-2026-12-17-plan.md`, commits "react: class: and style: next to a spread merge …" and "astro: a class or style
  next to a spread is merged …"): React and Astro placed `class:` and `style:` directives next to a spread with `afterSpread`, which
  differed from Svelte. They now merge with the spread's `className`/`class` and `style`.
- Vue: `div {...o} :style="s" style:color="red"` prints two `:style`, and two spreads print two `v-bind` (pre-existing).
  Fixed in `a6bd6bf` (B9 of the second audit): the duplicate `:style`, and two spreads now print one `v-bind="{ ...a, ...b }"`.
- `compileHtml` (markup printer) prints `class:on` and `style:x` as Svelte syntax. Not reproduced (WP22): `class:on={x}` is an error in the html target, "An {expression} attribute value is not supported"; a static `style:color=red` is printed as written.
- The `recoverable()` dedupe in `parser.ts` is O(k²). Measured: 20,000 errors took 780 ms (10,000 took 180 ms). Fixed with a Set: 118 ms (WP18).
- `errors.ts` rebuilds its line index when two large sources alternate (`Mirror.position`). It only matters with thousands of diagnostics. Measured: 5,000 alternating lookups in two 1.2 MB sources took 1.5 s. Fixed by keeping two indexes: under 1 ms (WP18).
- Unused import `splitEachHeader` at `packages/cli/src/preview-data.ts:8`. Removed (WP18).
- A BOM or a leading blank line before Astro frontmatter. Not reproduced (WP22).
- A language-server diagnostic for an unclosed template block. Done in `8ef66f8` (WP15 of `audit-2026-12-17-plan.md`).
- The `Mirror.sync` test failed once in a full run and then passed twice. Possible flake in the tests for `packages/cli` or `tests/vscode-forward.test.ts`. Measured (WP18): 50 runs of the `Mirror` tests in `tests/check.test.ts` alone and 50 more in parallel with `tests/vscode-forward.test.ts`, 0 failures; not reproduced, no change.
- `braceml check` has no `--allow-unknown-tags` or `--markdown` flags, though `Mirror` accepts both. `--allow-unknown-tags`
  is done in `b1b98b6` (WP16 of `audit-2026-12-17-plan.md`). `check` also takes `--markdown` now (`packages/cli/src/index.ts:503`).
- `editors/zed/extension.toml` still pins an old grammar `rev`. Bump it to the commit after `b3358d8` once pushed.
  Done in `8dfe66f` (WP19 of `audit-2026-12-17-plan.md`).
- The stale `editors/vscode/braceml-vscode-0.1.0.vsix` is git-ignored and local only. Delete it by hand.
- Markdown `{…}` inside a code span in `md` text is unmapped in source maps (decision D4 of WP17).
- A quote inside `{…}` in a text is not read in `context.ts` (language server) the way the parser's `braceEndOnLine` reads it. Fixed in `3e320eb` (roadmap 26.2).
- Decided by default: `class=""` stays dropped (an empty class attribute carries no information, so WP14 did not keep it) on elements; a component keeps it (WP19), and
  `protectMarkdownCode` and `unprotectMarkdownCode` (added to `@braceml/core` by WP11) stay public.
- Release, as AGENTS.md describes: the Version Packages PR, then rename `## Unreleased`. Push only after `npm view`
  shows every package at the new version.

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

## Running an audit

What the first audit got wrong was its method more than its code. Part of it ran on smaller models, and the check above found
that some claims did not hold: Angular's `attr.aria-label="{{ }}"` is valid, the React `interpolate()` and html `@const` problems did
not reproduce, the `.gitignore` files were not needed, and the Windows `check.test.ts` failures did not happen on this machine. Checking
them took longer than some of the fixes. The next audit follows these rules:

- **A finding has a minimal template or call that reproduces it, and the output it gives.** No snippet, no finding.
- **A claim about a target is checked with that target's own compiler** before it is written down, as roadmap section 9 does and
  as the Angular case shows.
- **A finding that does not reproduce stays in the report as "not reproduced", with its snippet**, and becomes a regression test, as the
  plan above did. It is the cheapest test there is.
- **The report names the commit it was run against**, and the plan says which findings were run again.
- **A claim about a machine** (a Windows failure, a flaky test) says which machine, which Node version and how often it happened.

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
| WP1 (done) | Parse `/*` and `/-` inside `recoverable()`; make `skipBrokenNode()` handle `'''`, `` ` `` and `(…)`; put `parse()` inside the `try` in `diagnostics.ts` (P0.1) | core `parser.ts`, language-server `diagnostics.ts` | Sonnet, high |
| WP2 (done) | Replace the fixed-length `src.slice(pos, pos + n)` lookaheads (lines 562, 587, 1122, 1130, 1140, 1201) with sticky `/y` regexes (P0.4) | core `parser.ts` | Sonnet, medium |
| WP3 (done) | Astro: emit `Await` and `printDynamic` as bare expressions, adding braces only in child position; stop registering a component's direct-child snippets (P0.9) | astro `index.ts` | Sonnet, high |
| WP4 (done) | React: track `svelte:element` apart from `component` so attributes and events are mapped and `@html` works; cache `bind:this` in `printRef` with `{@attach}`; take the raw template from `code` in `vite.ts` for CRLF (P0.10) | react `print.ts`, `vite.ts` | Sonnet, high |
| WP5 (done) | Vue and Angular: escape `\n` and `\r` in the JS strings of `class:` and `style:` (P0.11) | vue, angular `index.ts` | Sonnet, low |
| WP6 (done) | `@braceml/html` compile: emit `expr()` with the trailing newline it was checked with; raise a BraceML error on duplicate `each` names; run `scanNames` on snippet defaults; check `@const` TDZ (P0.12, P1) | html `render.ts` | Sonnet, medium |
| WP7 (done) | `@braceml/html` security: `Object.hasOwn` in `$$attrs`, own-property lookups in `$$get`/`$$strict`, `realpathSync` in `renderFile`; D2 if chosen. Express: `components` falls back to `undefined`, not `[]`; D1 if chosen; leave the `settings`/`cache` key names alone (P0.12, P3) | html `render.ts`, `node.ts`, express `index.ts` | Sonnet, medium for the work; **Opus, high** to review the security half |
| WP8 (done) | `braceml check`: guard `parseJsonc`; repoint `paths` with or without `baseUrl`; keep absolute paths outside the mirror in `Mirror.locate`; print unmatched `ngc` stderr; handle `ENOENT` in `Mirror.update` and new folders in `--watch`; add `.braceml` to `SKIP`. Tests: `rmSync` with `maxRetries: 3` (P0.13, P3) | cli `check.ts`, `tests/check.test.ts` | Sonnet, high (Windows paths, watch races) |
| WP9 (done) | `parseTripleText`: unescape only the delimiter's quote (P0.5). First check [language.md](language.md) on escapes inside `'''`. | core `parser.ts` | Sonnet, medium |
| WP10 (done) | Formatter: keep an attribute group that holds only comments (P1) | core `format.ts` | Sonnet, low |
| WP11 (done) | Markdown: mask code spans before `splitInterpolation()`; skip HTML tags in `markdownInline`; leave attribute escaping to the targets; don't run `checkDollarBrace` on `` md` `` code blocks (P0.6) | core `markdown.ts`, `parser.ts:777`, markdown `index.ts` | Sonnet, high |
| WP12 (done) | Converters: keep `<pre>`/`<textarea>` whitespace in nested elements and in the normalizers; recurse into children of `<pre>` in `htmlToBraceml`; stop double-escaping JSX string literals; guard `key?.exp` and `<slot v-if>` in Vue (P0.14) | convert `angular.ts`, `svelte.ts`, `vue.ts`, `index.ts`, `react.ts` | Sonnet, medium |

WP1, WP2 and WP9 all edit `parser.ts`, so they run in that order. WP3–WP8 and WP10–WP12 can run in parallel.

## Phase 2: shared scanners (approval needed: more than 5 files)

| WP | Fix | Model / effort |
|---|---|---|
| WP13 (done) | **Shared JS expression scanner** in `@braceml/core`: quotes, nested template literals with `${…}`, `//` and `/* */` comments, regex literals, bracket depth that never goes below 0. Used by `parser.ts` (`braceEndOnLine`, `readLineExpression`, `readHeader`, `splitEachHeader`, `readAttributeName`, comments inside `tag(…)`), `interpolation.ts` (`applyFilters`, and the tighter filter-name regex from P3), `format.ts` `mapStrings`, `classes.ts` `literals`, react `interpolate`, language-server `navigation.ts`. Closes P0.2, P0.3, P0.5, P1 navigation, P3 filters, and `skipJsString` pointing at the opening quote (P2). | `opus-plan` **Opus, xhigh** → `sonnet-work` **Sonnet, high** → `opus-review` **Opus, high** |
| WP14 (done) | `printer.ts` `class` handling: escaping of `"`, `\` and `'`; keep `class=""`; Svelte column mapping (P0.7, first half). Runs after WP13, which it builds on. | Sonnet, high |
| WP15 (done) | **Shared `<template lang="braceml">` scanner** that skips HTML comments, `<script>`, `<style>`, and BraceML strings and comments; one map of escape and CRLF offsets, used by svelte, vue, astro, prettier-plugin and language-server `regions.ts` (cross-cutting 3, P1 LSP offsets) | `opus-plan` **Opus, high** → `sonnet-work` **Sonnet, high** → `opus-review` **Opus, medium** |
| WP16 (done) | `convert/src/shared.ts`: one copy of `UnsupportedError`, `quoteText`, `textLine`, `elementLines`, `oneLine` and spread ordering. A refactor with no behaviour change (cross-cutting 5), after WP12. | Sonnet, medium |

## Phase 3: structure (approval needed: core API)

| WP | Fix | Model / effort |
|---|---|---|
| WP17 (done) | `Loc` spans on AST sub-nodes and `BraceMLError.endOffset`; replace `findInSource` and `codeRanges`; split `keepComments` from lowering (filters, markdown); source-map line marks (P0.7, second half; cross-cutting 2; P2 coarse offsets) | `opus-plan` **Opus, xhigh** → `sonnet-work` **Sonnet, high** → `opus-review` **Opus, high** |
| WP18 (done) | `MarkupDialect` cleanup: `innerHtml(node, ctx)` and `copy()` in Vue/Angular `@html`, slots, `each` and snippets; spread order of `class`/`style` in html and vue (P1); move `svelteDialect` to `@braceml/svelte`; move `quoteAttr`, `singleQuote` and `splitInterpolation` helpers to core so astro stops depending on react (cross-cutting 4) | `opus-plan` **Opus, high** → `sonnet-work` **Sonnet, high** |

## Phase 4: editors and language server

| WP | Fix | Model / effort |
|---|---|---|
| WP19 (done) | TextMate: `#interpolation` ends at end of line, backtick blocks only at line start, `\\.` in the JSX injection; multi-line `placeholder`/`loading`/`error`, Angular `(click)`, `List<User>.wide`, `/-p`, `@const` with `{}` (P0.15, P2) | Sonnet, medium |
| WP20 (done) | Tree-sitter: widen the selector regex to match language.md:504; `text_language`; Zed `highlights.scm`, `indents.scm`, `folds.scm`; align the `0.0.0`/`0.1.0` versions (P0.15, P2, P3) | Sonnet, medium |
| WP21 (done) | Language server: route `*.component.braceml` to angular and `@props` files to html rules; mirror the parser in `context.ts` (`List<User>`, `Tabs.Root`, `@preview`, `/-`, backtick blocks); in `bin.ts`, catch non-BraceML errors in formatting and merge config instead of replacing it; `import { type Props }` in completion (P1, P2) | Sonnet, high |
| WP22 (done) | VS Code: CRLF in `forward.ts`, overlapping completions, drive-letter case in `mirror.ts`, pass `allowUnknownTags`, the `untitled:` scheme; stop importing `packages/cli/src` privately (P1, P2) | Sonnet, high (Windows-specific) |

## Phase 5: CI, tests and config

| WP | Fix | Model / effort |
|---|---|---|
| WP23 (done) | `ci.yml`: build `editors/vscode` and fail the preview-host test instead of skipping it in CI; Windows and Node 24 if D4 says so; `release.yml`: `permissions: contents: read`, a format check, `test` and `typecheck` before pack, smoke tests for the server examples (P0.15, P1, P2) | Sonnet, low |
| WP24 (done) | Add `packages/*/test` and `scripts` to `tsconfig.json` `include`, then fix the type errors that shows. Only fix the code; don't loosen the tests. (P2) | Sonnet, medium |
| WP25 (done) | `packages/astro/test/`; CRLF, symlink and prototype tests (with WP7); `parse5` and `fast-check` if D3 says so (P1) | Sonnet, medium |
| WP26 (done) | Align the `vitest.config.ts` aliases with `tsconfig.json`; align `typescript` across `examples/*`; optional `peerDependencies` for astro and markdown (P2, P3) | Haiku, low |

## Phase 6: polish

| WP | Fix | Model / effort |
|---|---|---|
| WP27 (done) | Diagnostics UX: `codeFrame` with tabs; a better error for two element bodies; compile errors for hyphenated `class:`/`style:` shorthands; reject `style:x|important` outside svelte (P2) | Sonnet, medium |
| WP28 (done) | `KNOWN_TAGS`: MathML children and SVG filter elements. React `EVENT_NAMES`/`ATTRIBUTE_NAMES`: `onscrollend`, `fetchPriority`, `popoverTarget`. Boolean `style` in React/Astro; the `usesAwait` false positive (P2, P3). | Haiku, low (lists); Sonnet, low (the rest) |
| WP29 (done) | CLI: `CliError` around `parseArgs` and `copy-jsx`; `on:` and escape handling in `preview-data.ts`; cache the class sorter; per-command flag checks; debounce `build --watch`; diffs in `migrate --dry-run`; skip `.git`, `dist` and `build` in `copy-jsx`. Caches: record missing component paths, and match `[\\/]node_modules[\\/]` in the Vite plugins (P1, P2, P3) | Sonnet, medium |
| WP30 (done) | Jest transform: forward source maps, add the `markdown` option, avoid compiling twice (P1, P2) | Sonnet, medium |
| WP31 (done) | Splitting the big files (`parser.ts`, the react converter, `preview-data.ts`, `check.ts`) and the `format.ts`/`errors.ts` performance items: only after WP13 and WP17, under the refactor rules, one step at a time with tests after each | `opus-plan` **Opus, high**, then Sonnet, medium |

## Release

After Phase 1 (or any batch), run the Version Packages release as AGENTS.md describes, using the 36 pending
changesets plus the new ones. Push only after `npm view` shows every package at the new version.
