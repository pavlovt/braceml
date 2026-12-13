# BraceML Project Audit Report

## Executive Summary

BraceML is a well-engineered, cohesive monorepo (`~12k LOC` across 14 packages, 3 editor integrations, 12 examples, and 67 spec fixtures). The core language design is clean, `pnpm typecheck` passes with zero errors, and documentation (`docs/language.md`, `docs/llms.txt`, `AGENTS.md`) is unusually well-synchronized.

However, a multi-model deep audit uncovered **concrete weak points** clustered around five systemic causes:

1. **Fragmented JS lexical scanning**: String, template-literal, comment, and bracket scanning is re-implemented 5+ times across `parser.ts`, `interpolation.ts`, `format.ts`, `classes.ts`, `react/src/print.ts`, and `language-server/src/navigation.ts` — each omitting different JS constructs (`//` comments, `${...}` nesting, regex literals), causing real parser bugs, formatter corruption, and broken LSP features.
2. **Silent target miscompilations**: Verified codegen bugs exist in Angular (`attr.aria-label="{{ ... }}"`), Astro (`await`/`svelte:element` double-bracing and slot snippet misclassification), React (`interpolate()` on `{}` in strings, `svelte:element` breaking HTML attr mapping, `bind:this` + `{@attach}` double-eval), Vue/Angular multi-line `class:`/`style:`, and `@braceml/html` (`@const`, `expr()` line comments, `each` shadowing).
3. **Server runtime & security hardening gaps**: `@braceml/html` traverses `Object.prototype` in `$$attrs`/`$$get`/`$$strict`, does not resolve symlinks in `createRenderer.renderFile`, and `@braceml/express` leaks per-request view locals into component `$$globals` while breaking component resolution when `settings.views` is unset.
4. **Fragile regexes & error recovery gaps**: `<template lang="braceml">` extraction is duplicated via non-greedy regexes across 4 packages; `parseBlockComment()` and `parseNodeComment()` bypass `recoverable()`, crashing LSP diagnostics on mid-typing `/*` or `/-`; and `braceml check` has monorepo path/config edge cases and Windows cleanup flakiness.
5. **CI & editor parity blind spots**: CI runs only on `ubuntu-latest` (Node 20/22) without building `editors/vscode` (silently skipping VS Code preview-host tests), while TextMate and Tree-sitter grammars lag behind BraceML features (Tailwind selectors, backtick blocks, Angular `(click)` attrs, `List<T>`).

---

### Baseline Health Check

| Check | Result | Notes |
|---|---|---|
| `pnpm typecheck` | **Pass** (`13s`) | `packages/*/test` and `scripts/` are excluded from `tsconfig.json` `include`. |
| `pnpm test` | **1,334 / 1,337 passed** (`67s`) | 39/40 suites passed. [check.test.ts](../tests/check.test.ts) had 3 failures (`SyntaxError: Unexpected end of JSON input` in `dependencies()`, Angular `broken` exit code `0`) and an `afterAll` `EPERM` on `tests/.check-tmp` (Windows `rmSync` without retries). |
| Git tracked binaries | **Clean** | No `.vsix`/`.obj`/`.lib` tracked in git (stale local copies exist in `editors/`). |

### Model Allocation Used

| Workstream | Model Tier | Focus |
|---|---|---|
| 1. Core Compiler & Language Design | `pro` | `packages/core`, `packages/markdown`, `docs/language.md` |
| 2. Security, Server Runtime & Target Compilers | `pro` | `packages/{html,react,svelte,vue,angular,astro,express,eleventy}` |
| 3. CLI, Type-Checking & Migration Converters | `flash` | `packages/cli`, `packages/convert` |
| 4. Editor Tooling, LSP & Formatter | `flash` | `packages/{language-server,prettier-plugin}`, `editors/{vscode,zed,tree-sitter-braceml}` |
| 5. Test Suite, CI/CD & Build Setup | `flash` | `tests/`, `spec/fixtures`, `.github/workflows/`, root & package configs |
| 6. Docs, Examples, Playground & Repo Hygiene | `flash_lite` | `docs/`, `README.md`, `CHANGELOG.md`, `AGENTS.md`, `examples/`, `playground/` |
| 7. Verification & Synthesis | `inherit` | Direct code verification, deduplication, prioritization |

---

## Cross-Cutting Architectural Improvements ("What Could Be Done Better")

Before diving into individual bugs, six structural changes would eliminate the majority of findings across the entire repo:

1. **Create one shared JS expression scanner in `@braceml/core`**: Handle `'...'`, `"..."`, nested `` `...${...}...` ``, `//` & `/* */` comments, regex literals, and balanced brackets in one module. Use it across `parser.ts`, `interpolation.ts`, `format.ts` (`mapStrings`), `classes.ts` (`literals`), `react/src/print.ts` (`interpolate`), and `language-server/src/navigation.ts`.
2. **Store structured `Loc` spans on AST sub-nodes & decouple `keepComments` from lowering**: Stop relying on `indexOf` heuristics (`findInSource` in `printer.ts`, `codeRanges` in `navigation.ts`) and stop gating filter rewriting / markdown expansion on `!keepComments`. Add optional `endOffset` to `BraceMLError` so LSP diagnostics underline full tokens rather than 1 character.
3. **Replace all 4 `<template lang="braceml">` regexes with one BraceML-aware block scanner in `@braceml/core`**: Consolidate [templates.ts](../packages/core/src/templates.ts), [svelte/src/index.ts](../packages/svelte/src/index.ts), [vue/src/vite.ts](../packages/vue/src/vite.ts), [astro/src/vite.ts](../packages/astro/src/vite.ts), and [prettier-plugin/src/index.ts](../packages/prettier-plugin/src/index.ts). Skip HTML comments, `<script>`/`<style>`, and BraceML strings/comments when finding `</template>`, and return bidirectional offset maps for JSX escaped backticks/CRLF.
4. **Clean up `MarkupDialect` and decouple `@braceml/astro` from `@braceml/react`**: Move `svelteDialect` out of `core/src/printer.ts` into `@braceml/svelte`; lift shared `class`/`style`/spread-ordering and `innerHtml(node, ctx)` source-mapping helpers into `MarkupContext`; move shared JSX-like helpers (`quoteAttr`, `singleQuote`, `splitInterpolation`) to `@braceml/core` so `@braceml/astro` does not inherit React-specific assumptions.
5. **Unify `packages/convert/src/shared.ts` across all 4 framework converters**: Consolidate `UnsupportedError`, `quoteText`, `textLine`, `elementLines`, `oneLine`, spread-order attribute sorting, and `<pre>`/`<textarea>` whitespace preservation (currently duplicated 3–4× with subtle divergences).
6. **Harden CI for cross-platform & full-stack verification**: Add `windows-latest` and Node 24 to [ci.yml](../.github/workflows/ci.yml), build `editors/vscode` so preview-host tests aren't silently skipped, fail instead of `skipIf` in CI, and include `packages/*/test` and `scripts/` in `tsconfig.json`.

---

## Prioritized Findings

### P0 — Correctness, Security & Data-Corruption Bugs

#### Core Compiler, Markdown & Formatter

1. **Unhandled `BraceMLError` on `/*` and `/-` crashes error recovery & LSP diagnostics**
   - **Where**: [parser.ts](../packages/core/src/parser.ts#L463-L471), [diagnostics.ts](../packages/language-server/src/diagnostics.ts#L34-L53)
   - **Issue**: `parseBlockComment()` and `parseNodeComment()` are called outside `this.recoverable(...)`, and `diagnostics.ts` calls `parse(..., { errors })` outside its `try/catch`. Typing an unclosed `/*` or `/-` crashes LSP diagnostics.
   - **Fix**: Wrap both in `this.recoverable(...)`, handle `"""`/`` ` ``/`(...)` in `skipBrokenNode()`, and guard `parse()` in `diagnostics.ts`.

2. **Formatter corrupts code in `class={...}` when comments contain apostrophes (`sortClasses`)**
   - **Where**: [format.ts](../packages/core/src/format.ts#L47-L75), [classes.ts](../packages/core/src/classes.ts#L6-L21)
   - **Issue**: `mapStrings()` and `literals()` do not skip `//` / `/* */` comments or `${...}` template holes. `// it's active` followed by `'p-4 flex'` pairs quotes across newlines, corrupting code (and `shape()` uses the same `mapStrings()`, so the AST-preservation guard misses it).
   - **Fix**: Use the shared comment- and `${...}`-aware JS scanner; split interpolated static `class` values with `splitInterpolation()` in `classes.ts`.

3. **`readLineExpression()` and `readHeader()` swallow `//` comments and allow negative bracket depth**
   - **Where**: [parser.ts](../packages/core/src/parser.ts#L290-L362)
   - **Issue**: Trailing `//` comments on `@const`, `@html`, `@render`, `@debug`, `@props` are captured inside `expression`, commenting out closing `;`/`)`/`}` in target output; apostrophes in comments throw `Unterminated string`; stray `)`/`]` drives `depth` to `-1`, swallowing enclosing blocks.
   - **Fix**: Stop `readLineExpression()` before `//`, skip `/* */` via `skipJsComment()`, and disallow `depth < 0`.

4. **Fixed-length `src.slice()` lookaheads misparse `switch   x {`, `{     ...props}`, and multi-line `{ @attach }`**
   - **Where**: [parser.ts](../packages/core/src/parser.ts#L562), [parser.ts](../packages/core/src/parser.ts#L1122-L1130)
   - **Issue**: `slice(pos, pos + 9)` for `switch`, `+ 8` for `{...`, and `+ 16` for `{@attach` truncate when extra whitespace/indentation is present — silently turning `switch   x {` into an SVG `<switch>` element.
   - **Fix**: Replace fixed-length slices with sticky (`/y`) regexes at `this.pos`.

5. **Nested template literals, escaped quotes, regexes, and `'''` unescaping bugs in parser**
   - **Where**: [parser.ts](../packages/core/src/parser.ts#L156-L240), [parser.ts](../packages/core/src/parser.ts#L652-L734), [interpolation.ts](../packages/core/src/interpolation.ts#L73-L146)
   - **Issue**:
     - `braceEndOnLine()` fails on nested `` `${`}`}` `` and unescapes `\\` inside `{...}` after scanning.
     - `parseTripleText()` (`L730`) strips both `\'` and `\"` regardless of delimiter, corrupting `\"` inside `js'''...'''`.
     - JS regex literals containing `'`, `"`, or `}` (`/'/.test(s)`) break expression scanning and `applyFilters`.
     - `splitEachHeader()` (`L1366-L1382`) ignores strings in `(key)` expressions; `parseSnippet()` (`L990`) rejects `<T extends () => void>`.
     - Block comments `/* ... */` inside `tag(...)` (`L1117`) are parsed as HTML attributes; stray `]` in `readAttributeName()` (`L1272`) drives `bracket` to `-1` and swallows `}`.
   - **Fix**: Unify expression scanning, unescape only matching quotes in `parseTripleText()`, skip/reject `/* */` in `tag(...)`, and guard bracket depth `>= 0`.

6. **Markdown (`markdownInline` & `@braceml/markdown`) corrupts `{`/`}` in code spans, HTML attrs, and URL query strings**
   - **Where**: [markdown.ts](../packages/core/src/markdown.ts#L44-L125), [packages/markdown/src/index.ts](../packages/markdown/src/index.ts#L21-L80), [parser.ts](../packages/core/src/parser.ts#L777)
   - **Issue**:
     - Both mask `{expr}` *before* parsing code spans, so `` md'Write `{` to open and `}` to close' `` merges across backticks.
     - `markdownInline` transforms `*`/`_`/`` ` `` inside HTML attributes (`<a href="/_a_b_">`).
     - `@braceml/markdown` writes `&amp;` into interpolated `href="/search?q={q}&page={p}"`, which React/Vue/Astro emit into JS template literals without HTML-decoding.
     - `parseBacktickBlock()` runs `checkDollarBrace()` on `` md` `` fenced code blocks, rejecting `echo ${HOME}` contrary to spec.
   - **Fix**: Mask code spans/blocks before `splitInterpolation()`, skip HTML tags in `markdownInline`, defer attribute escaping to targets, and exempt `md` code blocks from `checkDollarBrace`.

7. **`svelteLike` `class` printer & `findInSource` source-map inaccuracies**
   - **Where**: [printer.ts](../packages/core/src/printer.ts#L310-L333), [printer.ts](../packages/core/src/printer.ts#L370-L397), [sourcemap.ts](../packages/core/src/sourcemap.ts#L102-L196)
   - **Issue**: `html` target emits unescaped inner `"` in `class='x {a ? "b" : "c"}'`; Svelte `class="... {expr}"` skips `interpolate()` column mapping; `el.classes` doesn't escape `\` in `class={[...]}`; `class=""` is dropped; `findInSource()` mismatches duplicated names (`input value={value}`, `a href="/users/{users}"`) and multi-line expressions drop intermediate line mappings.
   - **Fix**: Reuse `interpolate()` and `target === 'svelte'` handling on `class`, escape `\`/`'`, preserve `class=""`, and emit per-line marks / AST `Loc` spans.

#### Target Compilers & Server Security

8. **Angular interpolated `aria-*`, `data-*`, hyphenated, and SVG attributes emit invalid `attr.<name>="{{ ... }}"`**
   - **Where**: [packages/angular/src/index.ts](../packages/angular/src/index.ts#L147-L160)
   - **Issue**: Line 158 emits `${target}=${quoteAttr(quoted(value))}` without brackets (`attr.aria-label="Hi {{ name }}"`), creating literal DOM attributes named `attr.aria-label` instead of `aria-label`.
   - **Fix**: Emit `${name}=${quoteAttr(quoted(value))}` (or `[${target}]=...`).

9. **Astro `await` & `svelte:element` double-bracing and slot snippet misclassification**
   - **Where**: [packages/astro/src/index.ts](../packages/astro/src/index.ts#L108-L161), [packages/astro/src/index.ts](../packages/astro/src/index.ts#L186-L224)
   - **Issue**:
     - `Await` and `printDynamic` include outer `{...}` braces even when invoked via `JsxPrinter.printExpression()` (sole child of `if`/`each`/`snippet`), emitting invalid `{cond ? ({(() => ...)()}) : null}`.
     - `walk(ast)` registers component slot snippets (`Card { snippet header() {} }`) in `this.snippets`, turning `@render header()` into `{header()}` (`ReferenceError`) instead of `<slot name="header" />`.
   - **Fix**: Emit bare expressions for `Await`/`printDynamic` and only add `{...}` in JSX-child positions; don't register direct component-child snippets in `this.snippets`.

10. **React/Astro `interpolate()`, `svelte:element`, `bind:this`+`{@attach}`, and CRLF Vite offsets**
    - **Where**: [packages/react/src/print.ts](../packages/react/src/print.ts#L148-L171), [print.ts](../packages/react/src/print.ts#L589-L772), [packages/react/src/vite.ts](../packages/react/src/vite.ts#L78-L88)
    - **Issue**:
      - `interpolate()` counts `{`/`}` without skipping strings, breaking `a href="/u/{ok ? '}' : 'none'}"`.
      - `printDynamicElement` sets `component: true`, disabling HTML/event attribute mapping (`onclick`, `for`, `tabindex`) and breaking `@html` on `svelte:element`.
      - `printRef` doesn't parenthesize or cache `bind:this={expr}` when combined with `{@attach}`, causing precedence bugs and double evaluation.
      - `transformBraceML` mixes `\r\n` `padding` with Babel's `\n`-normalized `raw`, drifting source-map/error columns on Windows CRLF files.
    - **Fix**: Use `splitInterpolation()` in `interpolate()`, track dynamic elements separately from `component`, cache `const $ref = (${bound})` in `printRef`, and slice raw template text directly from `code`.

11. **Vue & Angular multi-line strings in `class:`/`style:` emit unterminated JS string literals**
    - **Where**: [packages/vue/src/index.ts](../packages/vue/src/index.ts#L53), [packages/angular/src/index.ts](../packages/angular/src/index.ts#L130)
    - **Issue**: Single-quoted JS string builders don't escape `\n` or `\r`.
    - **Fix**: Escape `\n` and `\r` (or share `singleQuote` from `@braceml/core`).

12. **`@braceml/html` JS check/emit mismatches & server security/Express gaps**
    - **Where**: [packages/html/src/render.ts](../packages/html/src/render.ts#L13-L78), [render.ts](../packages/html/src/render.ts#L445-L625), [packages/html/src/node.ts](../packages/html/src/node.ts#L85-L116), [packages/express/src/index.ts](../packages/express/src/index.ts#L48-L60)
    - **Issue**:
      - **Compile bugs**: `expr()` validates with trailing `\n` but emits without it (line comments break closing `)`); `@const` validates `let` but emits `const`; `Each` allows duplicate `pattern`/`index` (`const i; const i;`); `Snippet` skips `scanNames` on default param expressions (`ReferenceError`).
      - **Security**: `$$attrs` (`for...in` without `Object.hasOwn`) and `$$get`/`$$strict` (`in` on plain object) traverse `Object.prototype` (`constructor`, `__proto__`); `createRenderer.renderFile` checks `relative()` without `realpathSync()` (symlink escape); URL-bearing attributes (`href`/`src`/`srcdoc`) have no optional scheme sanitization.
      - **Express**: Missing `settings.views` passes `components: []`, silently breaking component resolution; `renderFile(file, locals, locals)` leaks all page locals into component `$$globals`.
    - **Fix**: Align check/emit syntax, use `Object.keys` / `Object.create(null)`, resolve paths via `realpathSync`, pass `components: options.components ?? (views.length ? views : undefined)`, and keep `globals` separate from per-request `locals` in Express.

#### CLI, Type-Checking & Migration Converters

13. **`braceml check` crashes, path-mapping bugs, and swallowed `ngc` errors**
    - **Where**: [packages/cli/src/check.ts](../packages/cli/src/check.ts#L184-L205), [check.ts](../packages/cli/src/check.ts#L278-L336), [check.ts](../packages/cli/src/check.ts#L458-L491), [check.ts](../packages/cli/src/check.ts#L583-L599)
    - **Issue**:
      - `checkTsc()` calls `parseJsonc()` without `try/catch`, crashing on invalid `tsconfig.json`.
      - `copiedTsconfig()` skips repointing `paths` whenever `baseUrl` is defined (breaking monorepo aliases).
      - `Mirror.locate` + `Report.print` shifts paths outside `.braceml-check` one directory too high.
      - `checkAngular` discards non-diagnostic `ngc` stderr lines, printing `0 errors` while exiting `1`.
      - `Mirror.update` has TOCTOU `ENOENT` races and ignores newly created/moved directories in `--watch`.
    - **Fix**: Wrap `parseJsonc`, repoint `paths` regardless of `baseUrl`, keep absolute paths outside `this.dir`, log unmatched `ngc` stderr on failure, and harden `Mirror.update`.

14. **`packages/convert`: Silent `<pre>`/`<textarea>` data loss and JSX/Vue conversion bugs**
    - **Where**: [convert/src/angular.ts](../packages/convert/src/angular.ts#L66-L74), [convert/src/svelte.ts](../packages/convert/src/svelte.ts#L283-L384), [convert/src/vue.ts](../packages/convert/src/vue.ts#L129-L170), [convert/src/index.ts](../packages/convert/src/index.ts#L110-L141), [convert/src/react.ts](../packages/convert/src/react.ts#L325-L331)
    - **Issue**:
      - `angular.ts` collapses all `<pre>`/`<textarea>` whitespace; `svelte.ts`/`vue.ts` collapse whitespace inside `<pre><code>` (and their normalizers do too, so `migrate` round-trip verification passes!).
      - `htmlToBraceml` drops element children inside `<pre>` (`<pre><code>x</code></pre>` -> `pre ''`).
      - `reactToBraceml` double-escapes `\"`/`\'`/`\n` in `StringLiteral` attributes.
      - `vue.ts` crashes on empty `:key=""` (`key.exp` is null) and miscompiles `<slot v-if="...">`.
    - **Fix**: Propagate `preserve` into nested elements/normalizers, recurse into element children inside `<pre>`, fall back to `={JSON.stringify(...)}` on escaped JSX literals, and guard `key?.exp` / `SLOT` in `vue.ts`.

15. **Editor grammar & CI test-skip bugs**
    - **Where**: [braceml.tmLanguage.json](../editors/vscode/syntaxes/braceml.tmLanguage.json#L69-L201), [braceml-jsx.injection.json](../editors/vscode/syntaxes/braceml-jsx.injection.json#L10-L32), [grammar.js](../editors/tree-sitter-braceml/grammar.js#L99-L102), [vscode-preview-host.test.ts](../tests/vscode-preview-host.test.ts#L80-L81)
    - **Issue**:
      - TextMate `#interpolation` doesn't bound to EOL (`p 'Use { to open'` breaks rest of file) and backtick blocks end on inline `` `code` ``; JSX injection terminates on escaped `` \` ``.
      - Tree-sitter `class_name`/`id_name` rejects Tailwind characters (`:`, `/`, `[`, `]`, leading `-`), producing `ERROR` nodes on valid templates.
      - `pnpm build` excludes `editors/vscode`, so `vscode-preview-host.test.ts` is silently skipped in CI.
    - **Fix**: Line-bound `#interpolation`, add line-start backtick-block rules & `\\.` escape in JSX injection, widen Tree-sitter selector regex to `[^\s.#{}'"()=>]+`, and build `editors/vscode` in CI.

---

### P1 — Architecture, Maintainability & High-Priority Gaps

| Area | Finding & Location | Recommendation |
|---|---|---|
| **LSP** | False diagnostics on `@props` `.braceml` files and Angular `*.component.braceml` (`defer`) — [diagnostics.ts](../packages/language-server/src/diagnostics.ts#L34-L53) | Route `*.component.braceml` to `@braceml/angular` and `.braceml` with `@props` to HTML rules. |
| **LSP** | Corrupted offsets/ranges in `.jsx`/`.tsx` after `` \` ``, `\\`, `\${` — [regions.ts](../packages/language-server/src/regions.ts#L23-L31), [templates.ts](../packages/core/src/templates.ts#L40-L50) | Track removed escape indices in `TemplateRegion` with bidirectional offset helpers. |
| **LSP** | `contextAt()` misclassifies `List<User>`, `Tabs.Root`, `@preview`, `/-`, backtick blocks; `navigation.ts` misses `${x}` & breaks folding on `// don't` — [context.ts](../packages/language-server/src/context.ts#L35-L192), [navigation.ts](../packages/language-server/src/navigation.ts#L169-L274) | Mirror parser rules in `context.ts`, use comment/triple-quote-aware `matchingClose()`, and offset `indexOf` past keywords. |
| **LSP / VS Code** | Formatting throws `-32603` on plain `Error` & `onDidChangeConfiguration` wipes `initializationOptions` ([bin.ts](../packages/language-server/src/bin.ts#L47-L113)); VS Code forwarding has CRLF stall, overlapping completion drop, Windows drive-letter casing, missing `allowUnknownTags` ([forward.ts](../editors/vscode/src/forward.ts#L27-L78), [mirror.ts](../editors/vscode/src/mirror.ts#L29-L70)) | Catch non-`BraceMLError` in formatting, merge config, normalize EOLs/Windows paths, and pass `allowUnknownTags`. |
| **Formatter** | Drops comments in empty attribute groups `input(\n // note\n)` — [format.ts](../packages/core/src/format.ts#L303) | Keep group formatting when `syntax.groupComments.length > 0`. |
| **Targets** | `class`/`style` override order after `{...spread}` broken in `@braceml/html` ([render.ts](../packages/html/src/render.ts#L709-L745)) and `@braceml/vue` ([vue/src/index.ts](../packages/vue/src/index.ts#L213-L223)); React `printEach` miscompiles `[a,b][0]`, duplicate `class`/`className`, duplicate `style` keys ([react/src/print.ts](../packages/react/src/print.ts#L562-L655)); `@braceml/html` `@const` TDZ & `<script>` comment hazard ([render.ts](../packages/html/src/render.ts#L405-L549)) | Match `afterSpread` logic across all targets, fix React literal/dedup checks, and guard `@const` shadowing & `<script>` comments. |
| **Server Caching** | Unbounded `Map` caches in [html/src/node.ts](../packages/html/src/node.ts#L86) and [express/src/index.ts](../packages/express/src/index.ts#L36); `cache: false` misses newly created component files; Vite plugins check `/node_modules/` (fails on Windows `\node_modules\`) | Track probed missing component paths (also in [preview.ts](../packages/cli/src/preview.ts#L146-L151)), consider bounded cache, and use `/[\\/]node_modules[\\/]/`. |
| **Source Maps** | `MarkupDialect.innerHtml` lacks `ctx` (no `copy()` in Vue/Angular `@html`), missing `copy()` in Vue slots/each & Angular snippets, and Jest discards source maps ([jest.ts](../packages/react/src/jest.ts#L54)) | Pass `(node, ctx)` to `innerHtml` and forward source maps in Jest. |
| **CLI / Preview** | Top-level `parseArgs` & `copy-jsx` dump raw stack traces ([cli/src/index.ts](../packages/cli/src/index.ts#L101-L127)); `preview-data.ts` doesn't skip `on:*` directives and corrupts `\n`/`\t` escapes ([preview-data.ts](../packages/cli/src/preview-data.ts#L435-L633)); `fmt --sort-classes` re-initializes Tailwind sorter per file ([cli/src/index.ts](../packages/cli/src/index.ts#L205)) | Wrap `parseArgs`/`copyJsx` in `CliError`, fix `on:` regex & escape decoding, and cache the class sorter. |
| **Tests & CI** | CI only runs on `ubuntu-latest` Node 20/22 (no Windows, no Node 24); `packages/astro` has zero dedicated unit tests; `html` fixtures have no HTML validator; no CRLF, symlink/XSS, or fuzz/property tests; `tests/check.test.ts` fails `EPERM` on Windows `rmSync` | Add `windows-latest` + Node 24 to CI, add `packages/astro/test/`, add `parse5` HTML validation & CRLF/security/property tests, and pass `{ maxRetries: 3, retryDelay: 100 }` to `rmSync` in `tests/check.test.ts`. |
| **Monoliths & Perf** | `parser.ts` (1,403 LOC), `react.ts` converter (831 LOC), `preview-data.ts` (717 LOC), `check.ts` (640 LOC); `format.ts` re-parses + `JSON.stringify`s on every call; `errors.ts` rescans from offset 0 per error | Split by responsibility, avoid EOF slices in loops, index line offsets once for multi-error runs, and consider making `format.ts` `shape()` check opt-in. |

---

### P2 — Developer Experience, Tooling & Config

- **Diagnostics UX**:
  - `skipJsString()` points `'Unterminated string in expression'` at EOF instead of the opening quote ([parser.ts](../packages/core/src/parser.ts#L172)).
  - `codeFrame()` misaligns `^` on tab-indented lines ([errors.ts](../packages/core/src/errors.ts#L29)); `rewriteFilters()` / `parseProps()` report coarse outer offsets; double element bodies (`p 'a' { p 'b' }`) give a misleading `Text must be quoted` error ([parser.ts](../packages/core/src/parser.ts#L590)).
  - Hyphenated `class:is-active` / `style:font-size` shorthands emit `is - active` subtraction instead of a compile error across `html`/`vue`/`angular`/`react`.
  - `KNOWN_TAGS` omits MathML children and several SVG filter elements despite [docs/language.md](language.md#L499) claiming MathML support.
- **Target & Framework Polish**:
  - Reject `style:prop|important` modifiers consistently in non-Svelte targets; expand React `EVENT_NAMES` / `ATTRIBUTE_NAMES` (e.g., `onscrollend`, `fetchPriority`, `popoverTarget`); add `markdown` option & avoid double compilation in [packages/react/src/jest.ts](../packages/react/src/jest.ts#L15-L65).
- **CLI & Editor Polish**:
  - Validate per-subcommand flags and missing directory args in `check`/`migrate`; debounce `build --watch`; show unified diffs in `migrate --dry-run`.
  - Sync `editors/zed/languages/braceml/highlights.scm` (`(type_arguments) @type`), add `indents.scm`/`folds.scm`, and expose `text_language` in Tree-sitter `grammar.js` for `js`/`html`/`md` injections.
  - Fix remaining TextMate grammar drifts (multi-line `placeholder`/`loading`/`error`, Angular `(click)`, `List<User>.wide`, `/-p`, `@const` with `{}`).
  - Enable `untitled:` scheme in [editors/vscode/src/extension.ts](../editors/vscode/src/extension.ts#L17-L24) and fix `import { type Props }` in [completion.ts](../packages/language-server/src/completion.ts#L115-L117).
- **Build, CI & Package Config**:
  - Add `"packages/*/test"` and `"scripts"` to [tsconfig.json](../tsconfig.json#L90-L95) `"include"`.
  - Add `permissions: contents: read`, formatting check, remaining example smoke tests (`nest-site`, `eleventy-site`, `express-site`, `hono-site`), and pre-pack `test`/`typecheck` in [release.yml](../.github/workflows/release.yml#L75).
  - Add optional `peerDependencies` for `astro` in `@braceml/astro` and `@braceml/markdown` in `@braceml/cli`; avoid private relative imports from `editors/vscode` into `packages/cli/src/`.
  - Add missing `.gitignore` files in 7 example directories (`sveltekit`, `sveltekit-3`, `express-site`, `hono-site`, `todo-react`, `todo-svelte`, `todo-vue`) and ignore `*.check-tmp/` at root; plan a version release to consume the 35 accumulated `.changeset/*.md` files.

---

### P3 — Minor Cleanup & Hygiene

- Tighten `applyFilters()` name regex (`x -> a.` currently passes) — [interpolation.ts](../packages/core/src/interpolation.ts#L58).
- Avoid `usesAwait` regex false positives on `'{ "await" }'` — [html/src/render.ts](../packages/html/src/render.ts#L254).
- Avoid dropping user view keys literally named `settings` or `cache` in Express — [express/src/index.ts](../packages/express/src/index.ts#L55).
- Handle boolean `div style` cleanly in React/Astro instead of emitting `style={{  }}` — [react/src/print.ts](../packages/react/src/print.ts#L635).
- Add `.braceml` to `SKIP` in [cli/src/check.ts](../packages/cli/src/check.ts#L29) and filter `.git`/`dist`/`build` in `copy-jsx`.
- Align `vitest.config.ts` aliases with `tsconfig.json` (`@braceml/react/jest`), align `typescript` versions across `examples/*/package.json`, sync `tree-sitter-braceml` version (`0.0.0` vs `0.1.0`), and remove stale local `editors/vscode/braceml-vscode-0.1.0.vsix` and `editors/tree-sitter-braceml/*.{obj,lib,exp}`.

---

## Suggested Remediation Roadmap

1. **Phase 1 — High-Impact Quick Fixes (1–2 days)**
   - Wrap `parseBlockComment`/`parseNodeComment` in `recoverable()` + guard `diagnostics.ts`.
   - Fix P0 target codegen bugs: Angular `attr.*` interpolation, Astro `await`/`svelte:element`/slot snippets, React `interpolate()`/`svelte:element`/`printRef`/CRLF, Vue+Angular multiline `class:`/`style:`, and `@braceml/html` `expr()`/`@const`/`Each`/`Snippet`/Express fixes.
   - Fix `format.ts` `mapStrings()` + empty-group comment loss, and `check.ts` `parseJsonc`/`ngc` stderr/monorepo paths.
   - Fix `tests/check.test.ts` Windows `rmSync` retry + add missing example `.gitignore`s.

2. **Phase 2 — Shared Core Abstractions (3–5 days)**
   - Introduce a single shared JS expression scanner in `@braceml/core` and migrate `parser`, `interpolation`, `format`, `classes`, `react/print`, and `language-server`.
   - Introduce a single BraceML-aware `<template lang="braceml">` scanner with escape/CRLF offset mapping for `svelte`, `vue`, `astro`, `prettier-plugin`, and `language-server`.
   - Harden `@braceml/html` (`Object.create(null)`, `Object.keys`, `realpathSync`) and consolidate `packages/convert/src/shared.ts` (fixing `<pre>`/`<textarea>` preservation across all 4 converters).

3. **Phase 3 — Editor Parity, Testing & CI Hardening (2–4 days)**
   - Fix TextMate & Tree-sitter grammar drifts (`#interpolation`, backtick blocks, Tailwind selectors, JSX `` \` ``, Angular `(click)`) and sync Zed queries.
   - Add `windows-latest`, Node 24, `editors/vscode` build, `packages/*/test` typecheck, and `packages/astro` unit tests to CI.
   - Add `Loc` sub-spans / `BraceMLError.endOffset` and property-based fuzz tests (`fast-check`) for parser recovery and formatter idempotency.
