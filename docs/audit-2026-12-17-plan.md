# Fix plan for the audit of 2026-12-17

This plans the fix for every item in [audit-2026-12-17.md](audit-2026-12-17.md), and for the items the first plan,
[audit-plan.md](audit-plan.md), left open. Nothing here is started.

## Rules for every work package

- A failing test or fixture first, then the fix; `pnpm test` and `pnpm typecheck` before each commit.
- A line under `## Unreleased` in `CHANGELOG.md` naming the package, and a changeset (patch for a fix, minor for a new
  option or a new error on input that compiled before).
- A fixture's expected output changes only where the package says so; the regenerated files are named in the commit.
- One commit per work package, on main. No push until asked.
- A step runs on an agent with the model and effort named here: `opus-plan` and `opus-review` for Opus, `sonnet-work`
  for Sonnet, `haiku-work` for Haiku. Each agent gets the full work package text and the audit's section for it.

## Models and effort

| Tier | Use for |
|---|---|
| **Opus 5.5, high** | A fix whose design is a security decision or touches the parser's limits; reviewing those |
| **Sonnet 5.5, high** | A fix in a printer or the renderer where a wrong result is silent |
| **Sonnet 5.5, medium** | A clear fix with a clear test in one or two files |
| **Sonnet 5.5, low** | A flag, a diagnostic or a test wired through existing code |
| **Haiku 5.5, low** | Docs tables, YAML keys, config, version numbers |

## Decisions needed first

| | Question | Default taken if no answer |
|---|---|---|
| Q1 | S1: may `@braceml/express` stop reading component directories from the render data when `components` is not given? The alternative keeps today's behaviour and only stops one request from setting up the next | Keep the behaviour, key the renderer by its directories, refuse `settings` that is not Express's own object (see WP1) |
| Q2 | S4: the nesting limit. A number (200) fixed, or an option | Fixed at 200, a BraceML error |
| Q3 | S5: drop a `style:` value that holds `;`, or only document that the value is trusted as CSS | Document only: Svelte prints the same |
| Q4 | S6: URL check (`javascript:` in `href`, `src`): an opt-in option, or docs only. D2 of the first plan was answered "nothing" | Docs only |
| Q5 | B3: a comment with `-->`: a compile error, or print it as `--&gt;` | Print `--&gt;` (no template stops compiling) |
| Q6 | B4: `class:w-1/2` in Svelte: print `class={[…, { 'w-1/2': x }]}`, or a BraceML error | Print the `class={…}` form, as the other targets do |
| Q7 | B7: `each` over a number or an object: an error always (as Svelte), or only with `strict` | Always an error; it is a minor bump for `@braceml/html` |
| Q8 | D4: test Node 18 in CI, or raise `engines` to `>=20` | Raise to `>=20`: Node 18 is past its end of life. Minor bump for every package |
| Q9 | S3: Dependabot or Renovate | Dependabot: no app to install |

## Phase 1: security

| WP | Item | Fix | Files | Model / effort |
|---|---|---|---|---|
| WP1 | S1 | Test first in `tests/html-security.test.ts`: an Express app with `res.render('home', req.body)`; a body with `settings.views` and `cache` must not load `uploads/Layout.braceml`, in that request or the next. Fix: Express puts its own settings object in the data, and data from JSON can't be that object, so remember the first `settings` object seen per engine only when it has Express's own keys (`view engine`, `env`, `etag`) and read `views` and `view cache` from that one, never from a later, different object; put the component directories in the renderer's key. Then a paragraph in `docs/server.md`, "What the renderer trusts": render data must not be a visitor's object; `settings`, `cache` and `_locals` are named | express `index.ts`, the security test, `docs/server.md` | Design and review: Opus, high. Code: Sonnet, high |
| WP2 | S5, S6 | Docs only (Q3, Q4): `docs/server.md` says a `style:` value is trusted as CSS and a URL from data is not checked, each with one example and what to do (`style:color` from a fixed list; check the scheme before passing a URL). One test each in the security test that pins today's output, so a change is seen | `docs/server.md`, the security test | Sonnet, low |
| WP3 | S2 | Pin every `uses:` to a commit SHA with the tag in a comment; `npm install -g npm@11.x.y` exact; `permissions: contents: read` at the top of `ci.yml` and `persist-credentials: false` on its checkouts; move `pages: write` and `id-token: write` in `playground.yml` to the deploy job. The SHAs are looked up with `gh api`, not written from memory | the three workflows | Haiku, low; the SHA lookup and a read of the result: Sonnet, low |
| WP4 | S3 | `.github/dependabot.yml` for npm (weekly, grouped, the examples and playground included) and for GitHub Actions; `SECURITY.md` (where to report, what is in scope, the supported version); a CI step `pnpm audit --prod --audit-level high` that fails only for the published packages' paths; update `examples/sveltekit` (vite, `@sveltejs/kit`) and the root's path to `ws`, then `pnpm audit` again and put the count in the commit. `@types/markdown-it` stays a dependency if the package's `.d.ts` names its types; check, and say which | workflows, `SECURITY.md`, examples' `package.json`, lock file | Sonnet, medium |

WP1 waits for Q1. WP2, WP3 and WP4 are independent of each other and of WP1.

## Phase 2: parser limits

| WP | Item | Fix | Files | Model / effort |
|---|---|---|---|---|
| WP5 | S4 (nesting), B8 | Test first: 201 nested `div {` gives a BraceML error at the 201st, in `parse`, `format`, every target and the language server's diagnostics (a diagnostic, not a throw); 200 levels work everywhere. Fix: a depth counter in the parser's element and block recursion. `format` and the printers recurse on the AST, so the parser's limit covers them; check that `format` at 200 is far from the stack limit on Node 20 | core `parser.ts`, `docs/language.md` (one line), the truncation or a new test | Opus, high |
| WP6 | S4 (time) | Test first, as a count of steps or a generous time bound that today's code fails at n = 20,000: a text of n `{`, and `md'*a *a …'`. Fix: in the text scan, remember where the search for a closing brace failed so the next `{` doesn't search the same line again; the same for the unmatched `*` in `markdownInline` | core `parser.ts` or `interpolation.ts`, `markdown.ts` | Sonnet, high; review: Opus, high |

WP5 and WP6 both touch `parser.ts`: one after the other, WP5 first.

## Phase 3: bugs

| WP | Item | Fix | Files | Model / effort |
|---|---|---|---|---|
| WP7 | B1, B2, D3 | Tests first: `p constructor="x"` prints `<p constructor="x">` in react; `p constructor:x={y}` gives the error without a function in it, in react, vue, angular and astro; `braceml preview` gives a template that reads `toString` a sample value. Fix: `Object.hasOwn` at the attribute table (react `print.ts`, before line 717), the directive hint tables (`print.ts:568`, the shared printer and each dialect's), and `preview.ts:130` and `:134`. Then widen `tests/scanning-rules.test.ts`: a lookup `TABLE[name]` on a module-level object literal with a name from the template fails unless the table has a null prototype or the line uses `Object.hasOwn`. Add the js-corpus names (`constructor`, `__proto__`, `toString`, `hasOwnProperty`) as an attribute, a directive, a class and a filter for every target | react `print.ts`, core `printer.ts`, vue, angular, astro `index.ts`, cli `preview.ts`, two tests | Sonnet, medium |
| WP8 | B3 | Fixture `comment-end`: `/* a --> b */` and `/* a --!> b */`. Print `--&gt;` and `--!&gt;` (Q5) in the three places a comment is printed; one shared function in core | core `printer.ts`, astro `index.ts`, html `render.ts`, one fixture | Sonnet, low |
| WP9 | B4 | Fixture `class-directive-names`: `.w-1/2 class:w-1/2={x} class:md:flex={y} class:on={z}`. Svelte prints a name that is not a plain identifier-with-dashes through `class={[…, { 'w-1/2': x }]}` (Q6), merged with the element's other classes the way the Vue dialect already does. Check the output with the Svelte compiler in `tests/support.test.ts` | core `printer.ts` (svelte dialect), one fixture | Sonnet, high |
| WP10 | B5 | Test first: `A:B` is a BraceML error in the svelte target and in `compileHtmlFunction`, with the line and column; `svelte:element`, `svelte:head` and the other `svelte:` tags still work. Fix in the parser if no target accepts an upper-case tag with a colon, otherwise in the two printers | core `parser.ts` or `printer.ts`, html `render.ts` | Sonnet, medium |
| WP11 | B6 | Tests first in the convert tests: `<p>it's {x}</p>` and `href="a{b}"` convert to text that prints the braces back in every target (compile the result with svelte and react and compare the text). Fix: `escapeText` and `quoteValue` write `&#123;` and `&#125;`. Check that the Svelte, Vue, Angular and JSX converters don't go through the same functions for real expressions | convert `index.ts` | Sonnet, medium |
| WP12 | B7 | Tests first: `each n as i` with `n = 3` and with `{ a: 1 }` rejects with a BraceML error that names the template line and the value's type; `null`, `undefined`, arrays, strings, Map, Set and array-likes keep today's output (Q7). Fix in `$$each`, with the position passed as the other run-time errors do. A row in `tests/same-data.test.ts` data is not needed: Svelte throws too | html `render.ts`, the render tests, `docs/server.md` | Sonnet, medium |
| WP13 | B9 and the open Vue item | Fixture: `div {...o} :style="s" style:color="red"`, `div :class="c" class:on={x}`, `div {...a} {...b}`. A Vue-own `:style` or `:class` joins the array the dialect already builds for `style={s}`; two spreads print `v-bind="{ ...a, ...b }"`. Check with `@vue/compiler-sfc` | vue `index.ts`, one fixture | Sonnet, high |

WP8 and WP9 both touch `printer.ts`, and WP5, WP6 and WP10 `parser.ts`: those run one after another. WP7, WP11, WP12
and WP13 are independent.

## Phase 4: open items of the first plan

| WP | Item | Fix | Files | Model / effort |
|---|---|---|---|---|
| WP14 | React and Astro: `class:` and `style:` after a spread | Needs a design first: Svelte merges the spread's `class` with the directive at run time, JSX lets the later attribute win. Plan a `cx(props.className, …)` merge for a spread that is a plain name, and what to do for a spread that is an expression. Approval needed before the code: it changes the output of the react and astro targets (minor). Then remove `class-after-spread` from `knownDifferences`. Done in `4e7426e` and `19b34d4`; the entry stays, because it is the data key `class` against `className` and not the merge (WP14 found) | react `print.ts`, astro `index.ts`, react runtime `cx`, fixtures | Plan: Opus, high (`opus-plan`). Code: Sonnet, high. Review: Opus, high |
| WP15 | Language server: no diagnostic for an unclosed template block | Test first: `<template lang="braceml">` with no end tag in `.svelte`, `.vue` and `.astro` gives one diagnostic at the opening tag. `findTemplates` with `strict` already knows; report it | language-server `diagnostics.ts`, its test | Sonnet, low |
| WP16 | `braceml check --allow-unknown-tags` | The flag is read like `--markdown` and passed to `Mirror`; a test with a custom tag without a hyphen; the help text | cli `index.ts`, `check.ts`, its test | Sonnet, low |
| WP17 | D5: `within()` on Windows | Test first (Windows only, `it.runIf`): `copy-jsx src -o SRC\x` is refused. Compare the paths lower-cased on `win32` | cli `index.ts` | Sonnet, low |
| WP18 | Small leftovers: unused import in `preview-data.ts:8`; `recoverable()` O(k²); the `errors.ts` line index; the `Mirror.sync` flake | Remove the import. For the other three: measure first (10,000 errors in one file; two large sources alternating; the `Mirror.sync` test 50 times), and fix only what the numbers show. Report the numbers either way | cli, core | Sonnet, medium |
| WP19 | Zed grammar `rev` | Set `rev` in `editors/zed/extension.toml` to the pushed commit that holds the current grammar, and run the tree-sitter tests | `editors/zed/extension.toml` | Haiku, low |

## Phase 5: docs and release

| WP | Item | Fix | Files | Model / effort |
|---|---|---|---|---|
| WP20 | D1, D2 | Add astro to the Targets table in `docs/language.md`, then `docs/llms.txt` if it has the table and `pnpm agents:update`. In `docs/audit-plan.md`: the status line (everything is pushed), and mark the open items this plan closed or took over | docs | Haiku, low |
| WP21 | D4 | Q8: `engines.node` to `>=20` in every package and the README's requirements, a changeset (minor) and a Changed line | every `package.json`, README | Haiku, low |
| WP22 | A second look | After Phases 1 to 4: `opus-review` over the whole diff since `c4ae518`, with this plan and the audit. Then the audit's snippets are run again and each result is written into `audit-2026-12-17.md` next to its finding ("fixed in WPn, commit …") | the audit file | Opus, high |
| WP23 | Release | As AGENTS.md says: merge the Version Packages PR, rename `## Unreleased`, add the compare link, push only after `npm view` shows every package at the new version | `CHANGELOG.md` | Done by hand with the session's model; no agent |

## Order

1. Answers to Q1 to Q9, or a yes to the defaults.
2. WP1 (the only finding a visitor can reach).
3. WP3, WP4, WP2 (no source changes; any order).
4. WP5, then WP6, then WP10 (`parser.ts`).
5. WP7, WP11, WP12, WP13, then WP8 and WP9 (`printer.ts`).
6. WP15 to WP19.
7. WP14, after its plan is approved.
8. WP20, WP21, WP22, WP23.

## Every item and its work package

| Item | WP | | Item | WP |
|---|---|---|---|---|
| S1 | WP1 | | B7 | WP12 |
| S2 | WP3 | | B8 | WP5 |
| S3 | WP4 | | B9 | WP13 |
| S4 | WP5, WP6 | | D1, D2 | WP20 |
| S5, S6 | WP2 | | D3 | WP7 |
| B1, B2 | WP7 | | D4 | WP21 |
| B3 | WP8 | | D5 | WP17 |
| B4 | WP9 | | Open: spread and `class:` | WP14 |
| B5 | WP10 | | Open: template block diagnostic | WP15 |
| B6 | WP11 | | Open: `check` flag | WP16 |
| Open: import, O(k²), line index, flake | WP18 | | Open: Zed `rev` | WP19 |
| Open: the release | WP23 | | | |

Not planned, with the reason: a BraceML diagnostic for a raw `<` or `}` in text (the audit lists it as a possible
improvement, not a finding; it would be a language change), and the source map of `{…}` in a Markdown code span
(decided as D4 of WP17 in the first plan).
