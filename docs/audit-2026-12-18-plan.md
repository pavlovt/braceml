# Fix plan for the audit of 2026-12-18, and the rest of the roadmap

This plans the fix for every item in [audit-2026-12-18.md](audit-2026-12-18.md), and then the items of
[roadmap.md](roadmap.md) that are still open. Nothing here is started. The work packages are numbered from WP1 again,
as in the two earlier plans; a changelog line names this plan's date with the number ("audit 12-18 WP3").

## Rules for every work package

- A failing test or fixture first, then the fix; `pnpm test` and `pnpm typecheck` before each commit.
- A line under `## Unreleased` in `CHANGELOG.md` naming the package, and a changeset (patch for a fix, minor for a new
  option or a new error on input that compiled or rendered before).
- A fixture's expected output changes only where the package says so; the regenerated files are named in the commit.
- One commit per work package, on main. No push until asked.
- A step runs on an agent with the model and effort named here: `opus-plan` and `opus-review` for Opus, `sonnet-work`
  for Sonnet, `haiku-work` for Haiku. Each agent gets the full work package text and the audit's section for it.
- Scanning follows AGENTS.md: `walkCode` and `skipBalanced` for JavaScript, `Object.hasOwn` for a name from data.

## Models and effort

The tiers of the previous plan, unchanged:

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
| Q1 | S9: refuse `script` and `style` as the tag of `svelte:element` in the html renderer, or only document that the tag is trusted (Svelte's server renderer prints them) | Refuse, with an error that says to write the element by name. Minor bump for `@braceml/html` |
| Q2 | S10: key the view cache by the file's real path, or refuse a name that differs from the file in case only | Key by the real path: every spelling still renders, and is compiled once |
| Q3 | S11: `each` over a plain object with a numeric `length`: the same error as other objects (B7), or keep it and document it. The previous plan's WP12 kept array-likes on purpose | An error for a plain object (prototype `Object.prototype` or `null`); arrays, strings, typed arrays, `arguments` and iterables stay. Minor bump |
| Q3 outcome | WP5 (decided during the work) | The default was not done: `each { length: 3 }` is a documented idiom (`docs/language.md`, the conformance table) with tests, and the html target would differ from Svelte, React and Astro. WP5 only documents that an object with a `length` from data is a list of that many items, and a test pins it |
| Q4 | B10: svelte target, `class:off="x"`: print `class:off={'x'}`, or a BraceML error | Print the expression form, which is how the other targets read it |
| Q5 | B12: `<{url}>` in full Markdown: put the expression back as text between `<` and `>`, or a BraceML error | An error that names `[text]({url})`: an autolink can't be told from a tag before the value is known |
| Q6 | S13: `examples/sveltekit` is the SvelteKit 2 example that roadmap section 24 keeps next to `sveltekit-3`. Update it inside 2.x and accept what stays, or remove it | Update to the newest 2.x, run `pnpm audit` again, and list what is left in the commit and in the audit file |
| Q7 | S8: an `npm` environment for the publish job. It also has to be named in the trusted-publisher setup on npm, which only the owner can change | Not now; the four switches only |
| Q8 | D8: the React transform and a local `braceml` that shadows the import, or `R.braceml` after `import * as R` | A sentence in the React docs; no code |
| Q9 | Typed props (roadmap 17, "later"): wanted now? It changes the language | No. It stays "later" until a server view needs `braceml check` |
| Q9 outcome | WP21 | Answered yes, with `as` for the type (`title as string`; `title: string` is a rename) and a repeatable `--components <dir>` for `braceml check`. Done: roadmap 17, `docs/language.md` 4.9, `docs/server.md` |

## Phase 1: the release

| WP | Item | What | Files | Model / effort |
|---|---|---|---|---|
| WP1 | S7, D6 | Before it: check whether npm's trusted publishing can make the first publish of `@braceml/markdown`, a package that is not on npm yet (npm's docs; if not, the owner publishes a first version by hand). Push `main`. The owner merges the Version Packages pull request (number 7). Then, as AGENTS.md says: `npm view` for all fourteen packages, rename `## Unreleased`, add the compare link, push. Then a draft GitHub security advisory for `@braceml/express` below the fixed version, with the workaround from the audit; the owner publishes it | `CHANGELOG.md` | By hand with the session's model; no agent. The advisory text: Opus, high |
| WP2 | S8 | Turn on private vulnerability reporting, Dependabot alerts, secret scanning and push protection, and "Require actions to be pinned to a full-length commit SHA". Read the settings back with the `gh api` calls of the audit | none (repository settings) | The owner, or the session with `gh api` after a yes; no agent |

WP1 comes first because the Medium finding is S1 in the released `@braceml/express`, and because 124 changesets are
waiting. Nothing else in this plan is held back by it: Phases 2 to 5 go into the release after it.

## Phase 2: the server renderer

| WP | Item | Fix | Files | Model / effort |
|---|---|---|---|---|
| WP3 | S9 | Test first in `tests/html-security.test.ts`: `svelte:element this={tag}` with `script`, `style`, `SCRIPT` and `Style` rejects with a BraceML error at the element; `h2` and a custom element still print. Fix in `$$tag` (Q1). Then "What the renderer trusts" in `docs/server.md`: the tag of a dynamic element, and the sentence from "Not reproduced" (escaping makes a value safe as text and as a quoted attribute value, not as a tag or attribute name) | html `render.ts`, the security test, `docs/server.md` | Sonnet, medium |
| WP4 | S10 | Test first (`it.runIf` on `win32` and `darwin`): sixteen spellings of one view name with `cache: true` compile the file once; a count of compiles, not a time. Fix: the key of `compiled` is `real(path)` (Q2). Add the "seen on the way" note to `docs/server.md`: a component file is a view too, so a view name from a request is checked against the application's own list | html `node.ts`, a renderer test, `docs/server.md` | Sonnet, medium |
| WP5 | S11 | Tests first: `each xs as x` with `JSON.parse('{"length":3}')` rejects with B7's error; an array, a string, a `Uint8Array`, a Map, a Set and `null` keep today's output (Q3). Fix in `$$each` | html `render.ts`, the render tests, `docs/server.md` | Sonnet, medium |
| WP6 | B11 | Tests first: `Date title="x"`, `String title="x"` and `Function title="x"` with no such file give "Component 'Date' is not defined", with and without `strict`; a component passed in the data or in the renderer's globals still renders. Fix: a component name is looked up in the data and the renderer's globals, never in `globalThis` | html `render.ts`, the render tests | Sonnet, high |
| WP7 | B13 | Test first in `tests/preview.test.ts`: `snippet row(a: Map<string, number>, b: number)` previews; a default holding a comma in a string, a regex and a template literal still does. Fix: `jsSignature` splits at top-level commas with `skipBalanced` and `typeArgumentsEnd` from core, and `withoutType` loses its own quote loop (line 868), which the AGENTS rule forbids | html `render.ts`, the preview test | Sonnet, medium |

WP3, WP5, WP6 and WP7 all touch `render.ts`: one after another, in that order. WP4 is independent. After WP6, one
`opus-review` (Opus, high) over the diff of WP3 to WP6 with the audit's sections: three of them are security
decisions, and one review of the four is cheaper than one each.

## Phase 3: parser, printer and Markdown

| WP | Item | Fix | Files | Model / effort |
|---|---|---|---|---|
| WP8 | B14 | Fixture or parser test first: `p a<b 'x'` is a BraceML error at the `<`, in every target; `List<User> items={users}` (react `.tsx` type arguments) and `x={a<b}` still parse. Fix in `readAttributeName`. One line in `docs/language.md`; `docs/llms.txt` only if it lists what a name may hold. Minor bump for core: a new error | core `parser.ts`, `docs/language.md`, one fixture or test | Sonnet, medium |
| WP9 | B10 | Extend `tests/class-directive-quoted.test.ts` or its fixture: `class:off="x"` prints `class:off={'x'}`, ``class:on="a{b}"`` prints ``class:on={`a${b}`}``, `class:on="{a}"` is unchanged (Q4); the output compiles with the Svelte compiler. `style:` directives are not touched. The text inside the quotes is turned into a template literal with the function the other targets already use for a quoted value, not a new one | core `printer.ts` (svelte dialect), a fixture or test | Sonnet, high |
| WP10 | B12 | Test first in `tests/markdown.test.ts`: `<{url}>` and `<{tag}>` in a multi-line `md` text give a BraceML error with the line and column (Q5); `<https://a.b/{p}>`, `[x]({url})` and `{x}` in a code span keep today's output; no output ever holds a `braceml0braceml` tag (search the result of every `md-full-*` fixture) | markdown `index.ts`, the Markdown test | Sonnet, medium |
| WP11 | S12 | Three parts, each with its test first in `tests/nesting.test.ts` or `tests/performance.test.ts`. (a) 3,000 nested template literals in an expression give the BraceML nesting error in `parse`, `format` and the language server's diagnostics, as a diagnostic and not a throw; 200 levels work. (b) `class={[[[ … ]]]}` 2,000 deep gives an error with the file and line from the render compiler's `check()`, not a bare `RangeError`. (c) one text with 40,000 `{b}` parses in time linear in its length: a count of steps, or a bound that today's code fails. The plan says whether (a) is a loop with its own stack in `walkCode` or a depth count, and finds the cause of (c) before any code | core `scan.ts`, `parser.ts` or `interpolation.ts`, html `render.ts`, two tests | Plan: Opus, high (`opus-plan`). Code: Sonnet, high. Review: Opus, high |

WP8 and WP11 both touch the parser: WP8 first. WP9 and WP10 are independent of them and of each other.

## Phase 4: dependencies, workflows and docs

| WP | Item | Fix | Files | Model / effort |
|---|---|---|---|---|
| WP12 | S13 | `examples/sveltekit` to the newest SvelteKit 2.x (Q6); the playground's `postcss-selector-parser`, the extension's path to `minimatch` and `examples/astro-islands`' path to `css-what` by updating the dependency that brings each in, or a pnpm override where none does. Then `pnpm audit` and `pnpm audit --prod`, the counts in the commit; check whether `minimatch` is in the built extension, and say so | examples' and the extension's `package.json`, lock file | Sonnet, medium |
| WP13 | D7 | The three Dependabot pull requests bring `actions/checkout`, `actions/setup-node` and `actions/deploy-pages` to v7, v7 and v5. The owner merges them, or the same bumps are committed on main with each SHA looked up with `gh api` and the pull requests closed. All three workflows then pin the same commit for the same action | the three workflows | Haiku, low; the SHA lookup and a read of the result: Sonnet, low |
| WP14 | D8, D9, the informational items, old status lines | A sentence on shadowing in the React docs (Q8). In `docs/audit-2026-12-17.md`, S3's status points to S13. The CLI docs say that `braceml preview` runs the template and its `@preview` data as JavaScript. In `docs/roadmap.md`, "Still open from the audit" lists only what is open after this plan, and its Order gets a step 21 for this plan. The status line of `docs/audit-plan.md` | docs | Haiku, low |

## Phase 5: a second look and the second release

| WP | Item | What | Files | Model / effort |
|---|---|---|---|---|
| WP15 | A second look | `opus-review` over the whole diff since `0683302`, with this plan and the audit. Then every snippet of the audit is run again and the result written next to its finding in `audit-2026-12-18.md` ("fixed in WPn, commit …"). The parts under "Limits" that no audit has run yet are listed for the next one, not looked into here | the audit file | Opus, high |
| WP16 | Release | As WP1, without the advisory | `CHANGELOG.md` | By hand with the session's model; no agent |

## Phase 6: the rest of the roadmap

These are not audit findings. Each one is hours of work and starts only on a yes of its own.

| WP | Item | What | Done when | Model / effort |
|---|---|---|---|---|
| WP17 | 24.5, svelte.dev | In `D:\work\braceml-trials`: check it is on Svelte 5 runes, `braceml migrate` on SvelteKit 2, build, the app's own tests, `braceml check`, then the upgrade to SvelteKit 3. Every bug found is written down with a snippet and becomes a work package of its own, sized by the tier table; none is fixed inside the trial | The roadmap's "done when": the build and tests pass, `braceml check` reports nothing new, and the prerendered HTML is the same, whitespace aside | The run and the diffing: Sonnet, high. Sorting what was found into bugs and non-bugs: Opus, high |
| WP18 | 24.5, chat-ui | The same, after the bugs of WP17 are fixed and released, so the second trial doesn't find them again | The same, without the HTML diff | The same |
| WP19 | 24.5, Immich web | The same, after WP18. Its end-to-end tests need a Docker stack on this machine; without one, the build, the unit tests and `braceml check` only, and the result says so. The fork stays private (AGPL) | The same; the time `braceml check` takes is recorded | The same |
| WP20 | 25, Saleor screenshots | The Playwright suite of the Saleor trial needs a running Saleor server. With Docker: start one, run the suite on the original and on the migrated code, compare | The same count of passes on both | Sonnet, medium |
| WP21 | 17, typed props | Done (Q9 was yes). Syntax first (`@props title as string, items as Item[] = []`), agreed before any code; then `docs/language.md`, a test in `tests/props.test.ts`, the parser, and `braceml check` for server views | The agreed examples type-check, and a wrong type is reported at the template | Plan: Opus, high. Code: Sonnet, high. Review: Opus, high |

Status (2026-12-18):
- WP16: nothing to release; 0.8.1 already carried every changeset.
- WP17, svelte.dev: done. Three bugs and two papercuts fixed (`braceml check` follows linked workspace packages, a comment before `<script>`, the vitest note, migrate's hints, `fmt` follows Prettier).
- WP18, chat-ui: done. Whitespace between nodes, `await` without a pending part, `$app/env` on Kit 3, `tsconfig_extends_missing`, hints and docs fixed.
- WP19, Immich web: done. An empty `class=""` on a component, the spacing refusal's line, and Svelte 5.56 declaration tags (`{const x = $derived(…)}`) fixed; 46 of the 53 files it left are no longer refused for that. Its Docker e2e suite was not run.
- WP20, Saleor e2e: not run. Docker keeps its data on C:, which has 3.7 GB free; the stack needs about 15 GB. Free the space or move Docker's disk image to D:, then run `pnpm e2e` on `16d1cee` (original) and `07271df` (migrated) in `D:\work\braceml-trials\saleor-dashboard`.
- WP21, typed props: done (`@props title as string`, `braceml check` for server views).

Not planned, with the reason:

- GitHub linguist (roadmap 8): it needs real usage in public repositories first.
- A static check of names in a template (roadmap 17): it needs a JavaScript parser, which BraceML doesn't have;
  `strict` reports the name when the page renders.
- `#[…]` inline elements (roadmap 18.2): decided against in the roadmap.
- A guard in `braceml preview` for a repository that isn't trusted: `SECURITY.md` puts it out of scope; WP14 adds
  the sentence to the CLI docs.
- `p '<{tag}>'` and a spread of a string ("Not reproduced" in the audit): the output is what was written.

## Order

1. Answers to Q1 to Q9, or a yes to the defaults.
2. WP1, the release, and WP2 next to it (settings only).
3. WP3, WP5, WP6, WP7 one after another (`render.ts`), WP4 at any point; then the review of WP3 to WP6.
4. WP8, then WP9 and WP10.
5. WP11: plan, approval, code, review.
6. WP12, WP13, WP14.
7. WP15, then WP16.
8. WP17, WP18, WP19, one at a time, each after the fixes of the one before are released. WP20 when a Saleor server
   can run. WP21 only if Q9 is answered yes.

## Every item and its work package

| Item | WP | | Item | WP |
|---|---|---|---|---|
| S7 | WP1 | | B12 | WP10 |
| S8 | WP2 | | B13 | WP7 |
| S9 | WP3 | | B14 | WP8 |
| S10 | WP4 | | D6 | WP1 |
| S11 | WP5 | | D7 | WP13 |
| S12 | WP11 | | D8, D9 | WP14 |
| S13 | WP12 | | Informational: preview runs code | WP14 |
| B10 | WP9 | | Roadmap 24.5 | WP17 to WP19 |
| B11 | WP6 | | Roadmap 25, screenshots | WP20 |
| Roadmap 17, typed props | WP21 | | The releases | WP1, WP16 |
