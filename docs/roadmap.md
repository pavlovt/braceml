# Roadmap

Sections 1–4 list the Svelte 5 and SvelteKit features that BraceML didn't support, the syntax
proposed for each one, what it touches and the order to do them in. They were written against
Svelte 5.57.3 and `@braceml/core` 0.4 by compiling one BraceML snippet per feature to
Svelte and then compiling that with `svelte/compiler`. All of them are done except 4.2.

Sections 5–10 are the next work, for every target: open bugs, migrating existing projects,
editor support, a review of the other targets and class values that mean the same everywhere.

Each item follows AGENTS.md: spec in `docs/language.md`, a fixture in `spec/fixtures/`, then
the parser, with `docs/llms.txt` kept in sync.

Columns: **svelte**, **html** and **react** are the targets. **fmt** is the formatter
(`format.ts`, also used by the Prettier plugin), **LS** the language server, **grammar** the
VS Code TextMate grammar. The HTML → BraceML converter reads plain HTML only, so none of
these change it.

## Already supported

No work is needed for these:

- Blocks: `if` / `else if` / `else`, `each` with index, key, `else` and array patterns
  (`as [k, v] (k)`), `each xs` without `as` when the collection is a name, `await` with
  `then` / `catch` and their shorthands, `key`, `snippet` (also typed parameters such as
  `row(a: string, b?: number)`, and snippets as component children).
- Special tags: `@render` (also `x?.()`), `@html`, `@const` (also `@const Icon = t.icon`
  for dynamic components), `@debug`.
- Attributes: expressions, spreads (`{...props}`, `...props`), `bind:` including
  `bind:this`, `bind:group`, `bind:files` and function bindings `bind:value={get, set}`,
  `class:`, `class` as an object or array, `style:` and `style:--var`, `--css-var` props on
  components, `use:`, `transition:` / `in:` / `out:` with parameters and `|global` /
  `|local`, `animate:`, event attributes, and legacy `on:` with modifiers.
- Special elements: `svelte:head`, `svelte:window`, `svelte:document`, `svelte:body`,
  `svelte:element`, `svelte:boundary` (with `failed` and `pending` snippets),
  `svelte:options`, and legacy `svelte:component`, `svelte:fragment`, `slot`, `slot=` and
  `let:`.
- Member components such as `Tabs.Root` (5.3).
- `/* svelte-ignore … */` comments.
- Async Svelte (5.36): `await` in text (`p '{await load()}'`), in an `if` test and in an
  `each` collection; `$effect.pending()`.
- SvelteKit: `data-sveltekit-*` attributes, `use:enhance`, remote form functions spread with
  braces (`form {...createPost}`, `input {...createPost.fields.title.as('text')}`), and
  `<script module>` / `<style>`, which the preprocessor leaves untouched.

## 1. Attachments and small fixes (next minor release)

### 1.1 `{@attach}` (Svelte 5.29). Done, in the next release

```braceml
div {@attach tooltip(text)} 'Hover me'
canvas(
  width=320
  {@attach draw}
  {@attach resize(opts)}
)
```

`{@attach expr}` goes in the element head, like the Svelte-style spread `{...props}`. A
children block can never start with `@attach`, so `{` followed by `@attach` is read as an
attachment. An element may have several, and they may go inside `tag(` … `)`. On a
component, Svelte passes the attachment on as a prop, and BraceML prints it the same way.

| svelte | html | react | fmt | LS | grammar |
|---|---|---|---|---|---|
| prints `{@attach expr}` | error: Svelte only | error for now (see 4.3) | reprints the source slice; needs a test | `@attach` completion and hover after `{` in a head | scope it like a spread |

AST: a new attribute kind `{ kind: 'attach'; expression; loc }` in `ast.ts`.

### 1.2 A bare spread that calls a function. Done, in the next release

`input ...form.fields.title.as('text')` compiles, with no error, to
`<input {...form.fields.title.as} ('text')>`, which Svelte rejects. SvelteKit's remote form
functions are written this way. The bare form `...name` stops at `(`.

Fix: let the bare form continue through balanced `(…)` and `[…]`, so it reads
`a.b(c).d[e]`. Or, if that is too loose, report "wrap the expression in braces:
`{...a.b('x')}`". Parser only; a fixture covers both targets.

### 1.3 `>` followed by `@render`. Done, in the next release

```braceml
header.flex > @render languages()
```

`>` takes one child, and a snippet render is one child. Today it reports "Expected an
element or text after '>'". Allow `@render` (and `@html`) after `>`. Parser only; fmt keeps
the chain.

### 1.4 A better hint for `{name}` after attributes. Done, in the next release

`FieldInput {field} value={v}` reports "Text and expressions must be quoted, e.g.
'{field}'", which is the wrong fix for a Svelte user. When a children block holds only one
bare lower-case identifier, the hint suggests `field={field}` as well. Errors only.

## 2. `each` and `snippet` headers

### 2.1 Object patterns in `each`. Done, in the next release

```braceml
each items as { id, name } (id) {
  li '{name}'
}
each items as { id, tags: [first] }, i {
  li '{i}: {first}'
}
```

Today the header ends at the first `{`, so `as {` fails, and the spec says object patterns
aren't accepted. Proposed rule: a `{` directly after `as` starts the pattern, which runs to
its matching `}`. The children block is the next `{` after the pattern, index and key.

| svelte | html | react | fmt | LS | grammar |
|---|---|---|---|---|---|
| passes the header through | error (as now) | `.map(({ id, name }) => …)`; needs a test | header slice; test | none | the `each` header rule must not end at the pattern's `{` |

### 2.2 `each` without `as` over an expression in braces (Svelte 5.x). Done, in the next release

```braceml
each { length: 3 }, i {
  Skeleton
}
```

`each xs { }` and `each xs, i { }` already work. A collection that starts with `{` doesn't:
"'each' requires an expression". Rule: when the header is empty and the next character is
`{`, read a balanced expression; it is the collection if another `{` (or `, i {`) follows.

The react target prints `collection.map(…)`, which fails at runtime for `{ length: 3 }`.
Without `as`, it should print `Array.from(collection, (_, i) => …)`.

### 2.3 Generic snippets. Done, in the next release

```braceml
snippet row<T>(item: T) {
  li '{item}'
}
```

Svelte accepts `{#snippet row<T>(item: T)}`. BraceML reports "'snippet' requires a signature
like name(args)". Accept `<…>` between the name and `(`. The react target prints snippets as
functions; in a `.tsx` file a generic arrow function needs `<T,>`.

## 3. Attribute shorthand `{name}`. Done, in the next release

Svelte writes `<img {src}>` for `src={src}`. In BraceML, `img {src}` means "img with a child
element `src`", and that rule (a `{` not after `=` opens the children) is the core of the
language, so the shorthand can't be accepted everywhere.

Proposal: accept `{name}` as a shorthand only inside `tag(` … `)`, where a `{` can't open
children and is an error today.

```braceml
img({src} {alt} loading=lazy)
```

Outside a group, keep the error and the hint from 1.4. This is a language decision, so it
comes after the items above and needs agreement first. The svelte target prints `{src}`;
html reports it like other expressions; react prints `src={src}`. LS and grammar need the
group rule.

## 4. Tooling

### 4.1 Type-checking templates. Done, in the next release (`braceml check`)

`svelte-check` doesn't run preprocessors, so it reports one parse error per file with a
`<template lang="braceml">` block, and templates get no type errors (playground bug 4,
brace-cms). Proposal: `braceml check`, which compiles each `.svelte` file's BraceML block to
a mirror directory, runs `svelte-check` on the mirror and maps each diagnostic back through
the existing source maps. Every new construct above needs source map coverage for this to
point at the right place.

### 4.2 Expressions in the language server

Expressions in templates get no completion or hover. Once 4.1 exists, the language server
can ask the Svelte language tools about the compiled file and map positions back.

### 4.3 `{@attach}` in the react target. Done, in the next release

React 19 ref callbacks have the same shape as an attachment (they get the element and may
return a cleanup), so `div {@attach fn}` could print `ref={fn}`. An element has one ref, so
several attachments, or an attachment with `bind:this`, would need a merged callback.

## 5. Silent miscompiles. Done, in the next release

These were open in `playground/BUGS.md`. BraceML accepted the template and printed markup the
target then rejected, with an error at code the user never wrote. Each fix has a fixture:
`class-expression-quotes`, `text-expression-quotes` and `member-components`.

### 5.1 Double quotes inside `class={…}` are escaped (BUGS 5). Done

`button class={on ? "a" : "b"} 'Save'` prints `class="{on ? &quot;a&quot; : &quot;b&quot;}"`
in the svelte target, because the expression is put in a quoted attribute to merge it with
the selector's classes. Keep the expression as written: `class={on ? "a" : "b"}` with no
selector classes, and `class="tab {f("x")}"` with them (Svelte accepts `"` inside `{…}` in a
quoted attribute). Conditional Tailwind classes hit this all the time. Check the html,
vue and angular printers for the same merge.

### 5.2 A quote inside a text expression ends the text (BUGS 2). Done: quotes are skipped

In ``code '{a ? `x` : ''}'`` the `'` inside `{…}` closes the text with no error. Either skip
quotes inside balanced `{…}` in text, which is a language change and goes into
`docs/language.md` first, or report an unbalanced `{` at the BraceML position. The error is the
smaller change. Skipping the quotes is friendlier, but it changes how existing text is read.

### 5.3 Dotted component names (BUGS 1). Done

`Tabs.Root value="a" { }` printed `<Tabs class="Root" />` in every target, although this page
listed dotted names as supported. Now an upper-case tag followed by `.Upper` is a member
component (spec 2.1 Selector), and a class on a component can't start upper-case.

## 6. Migrating a project: `braceml migrate`

`braceml convert page.html` converts one plain HTML file and prints it. Svelte, Vue,
Angular and JSX syntax in it stays as text, so nobody can move an existing app to BraceML
without rewriting every template by hand. This is the biggest barrier to adoption.

```sh
braceml migrate src            # every template under src, in place
braceml migrate src --dry-run  # print a report and the diffs, write nothing
```

The framework is detected the same way `braceml check` detects it (`svelte`, `vue`,
`angular.json`, `react` in package.json). Each converter parses with the framework's own
compiler, so it reads exactly what the framework reads, and prints a BraceML AST through
`format`:

| source | parser | result |
|---|---|---|
| `.html` | parse5 (as now) | `.braceml` next to it |
| `.svelte` | `svelte/compiler` `parse` (modern AST) | markup replaced by `<template lang="braceml">`; `<script>` and `<style>` untouched |
| `.vue` | `@vue/compiler-sfc` + `@vue/compiler-dom` | `<template>` becomes `<template lang="braceml">`; `v-if`/`v-for` become blocks, `@click` becomes `onclick`, `v-model` becomes `bind:value` |
| `x.component.html` (Angular) | `@angular/compiler` `parseTemplate` | `x.component.braceml`; `@if`/`@for`/`@switch`/`@let` become blocks |
| `.jsx` / `.tsx` | TypeScript or Babel | JSX roots become `` braceml`…` ``; see below |

Rules:

- **Round trip as the test.** After converting a file, compile the BraceML back to the
  source framework and compare the two templates, ignoring whitespace. A file that doesn't
  match is left alone and listed in the report, so `migrate` never makes a project worse.
  The fixtures in `spec/fixtures/` give a corpus for free: compile each one to every target,
  convert it back and compare.
- **Project setup.** Add the preprocessor or Vite plugin (`svelte.config.js`,
  `vite.config.ts`) and the `@braceml/*` dependency, or print what to add if the config
  is too unusual to edit safely. Run `braceml agents` so AI tools know the syntax.
- **Partial results.** A file that uses something BraceML can't express (a Vue directive
  with no BraceML form, a JSX expression the converter doesn't recognise) stays in its
  original syntax, and the report names the line. `--force` is not planned.
- **Git.** Refuse to run on a dirty working tree unless `--dry-run`, so the change is one
  reviewable diff.

React is the hardest part: JSX is an expression inside JavaScript, not a template. Convert
a JSX tree only when every `{…}` in it maps to BraceML: `cond && <x/>` and `c ? <a/> : <b/>`
become `if`, `xs.map((x) => <li key={x.id}/>)` becomes `each xs as x (x.id)`, and anything
else (a `.map` with a block body, JSX stored in variables) keeps that subtree as JSX.

Order: Svelte first (one parser, the main target), then Vue and Angular, then React.
`htmlToBraceml` stays the html path; the framework converters go in `@braceml/convert`
behind subpath exports (`@braceml/convert/svelte`, …) so a plain HTML user doesn't install
compilers.

## 7. Language server navigation

The language server has completion, hover, formatting and diagnostics. Add, in this order:

- go to definition and find references for snippets (`@render row(x)` ↔ `snippet row`),
  for components (to the imported file, or `Layout.braceml` on a server) and for `@const`
  names;
- rename for snippets and `@const`;
- document symbols (snippets, components, `id`s) and folding ranges for children blocks
  and `'''` text;
- code actions for the common mistakes in `docs/llms.txt`: quote `p {x}`, turn `img {src}`
  into `img({src})`, move text that follows an element onto its own line.

None of these need 4.2; snippets and `@const` are in the BraceML AST already.

## 8. Other editors

Only VS Code has a grammar. A tree-sitter grammar (`tree-sitter-braceml`) would give
highlighting and folding in Neovim, Helix and Zed, and the language server already works
with any LSP client. Document the setup for each in the README. GitHub highlighting through
linguist needs real usage in public repositories first, so it comes later.

## 9. Roadmaps for the other targets

Sections 1–4 cover Svelte only. Do the same review for Vue 3, Angular 17+, React 19 and the
server renderer: compile one snippet per framework feature, list what fails, and propose
syntax or an error for each. Known candidates: Vue `v-slot` on the default slot, `v-memo`,
`<Teleport>` and `<KeepAlive>`; Angular `@defer` and `@empty`; React `Suspense` with
`await`. Each target then gets its own section here.

## 10. Class values: clsx semantics in every target

With 5.1 done, `class={…}` reaches each target as written. What the value may be still depends on
the target. [clsx](https://github.com/lukeed/clsx) accepts strings, numbers, arrays and objects,
nested to any depth, and drops falsy values: `clsx('a', on && 'b', { c: x }, ['d', [e]])`. Most
targets already do this:

| target | `class={…}` prints | strings, arrays, objects, nested |
|---|---|---|
| svelte | `class={e}` | yes (Svelte 5.16 uses clsx) |
| vue | `:class="e"` | yes |
| astro | `class:list={[…]}` | yes (clsx) |
| html, server | `$$cls(e)` in `render.ts` | yes |
| angular | `[class]="e"` | strings, arrays of strings, objects and Sets; nested arrays and falsy array entries to check |
| react | `className={e}` or `[…].filter(Boolean).join(' ')` | strings only: an object prints `[object Object]`, a nested array a comma |

Proposal: make clsx semantics part of the language and fix the two targets that differ.

- **Spec.** `docs/language.md` says what the server target already does, for every target:
  `class` takes a string, an array or an object, nested, merged with selector classes and
  `class:` directives; falsy values are dropped. One fixture, `class-values`, covers a string,
  `on && 'b'`, an object, a nested array, and each of them next to selector classes.
- **react.** Add a `cx` export of about ten lines to `@braceml/react` (the same function as
  `$$cls`), auto-imported the way `Await` is in `compiler.ts`. `printClass` prints
  `className={cx('a', e, on && 'b')}` whenever an item is an expression. A plain string
  attribute and `class:` alone could keep today's output, but one code path is simpler and
  the output reads better than `.filter(Boolean).join(' ')`. Update the table in
  `docs/react.md`.
- **angular.** Check `[class]` with a nested array and with `false` / `null` entries. If
  Angular rejects them, document the limit and report an error only where it shows in the
  source (an array literal with a nested array); don't add a runtime helper to Angular, which
  doesn't need one for the common cases.

What not to take:

- **tailwind-merge** (what `cn` from [SGLara/cn](https://github.com/SGLara/cn) and shadcn add
  on top of clsx). It is about 7 kB, tied to the Tailwind version and its config, and would
  have to run in every target, including the server renderer. Users who want it already have
  it: `class={cn('p-4', props.class)}` works in every target, because the expression is passed
  through. Document this in `docs/language.md`, with one caveat: selector classes are joined
  outside `cn`, so `.p-4 class={cn('p-2')}` keeps both. Put every class inside `cn` when you use it.
- **Compile-time folding** of literal objects (`class={{ on: x }}` into `class:on={x}`). It
  needs a JavaScript expression parser in core, saves a few bytes, and `class:` already
  exists for the static case.
- **New syntax** such as a `cn` keyword or a class list in the selector. `class:` and
  `class={…}` cover it.

Risk: React output changes for every element with `class={…}` or `class:`, so every react
fixture with those regenerates. Review that diff; the rendered class strings must not change
except where the old output was `[object Object]`.

## Not planned

- `@const` directly inside an element: Svelte only allows it inside blocks, snippets and
  components, and BraceML passes Svelte's error through.
- Legacy Svelte 4 syntax beyond what already passes through. `$:`, `export let` and
  stores live in `<script>`, which BraceML doesn't touch.

## Order

1. 1.1 `{@attach}`, with 1.2–1.4 in the same minor release.
2. 2.1–2.3, one fixture each.
3. 3, after the syntax is agreed.
4. 4.1, then 4.2 and 4.3.
5. 5.1–5.3 (done).
6. 6 for Svelte, then 9 (so the Vue, Angular and React converters know what they can't
   convert), then 6 for the other frameworks.
7. 7 and 4.2, alongside 6.
8. 10 at any point: it is small and independent of the others.
9. 8 last.
