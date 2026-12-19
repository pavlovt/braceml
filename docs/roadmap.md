# Roadmap

Sections 1–4 list the Svelte 5 and SvelteKit features that BraceML didn't support, the syntax
proposed for each one, what it touches and the order to do them in. They were written against
Svelte 5.57.3 and `@braceml/core` 0.4 by compiling one BraceML snippet per feature to
Svelte and then compiling that with `svelte/compiler`. All of them are done.

Sections 5–11 came next, for every target: open bugs, migrating existing projects,
editor support, a review of the other targets, class values that mean the same everywhere,
and the Prettier plugin. Sections 12–15 are what the review in section 9 found for Vue,
Angular, React and the server renderer. Sections 16 and 17 take two ideas from Jetpack Compose,
where BraceML's nested-block syntax came from: `@Preview` and declared parameters with defaults.
Sections 18–21 came from a review of what is still missing: inline markup in text, selector
classes with Tailwind, and source maps from the CLI and inside an element. Section 22 adds
backticks as a quote form for text, and section 23 is a bug in the parser. Section 24 is
support for SvelteKit 3 next to SvelteKit 2, and three trial migrations of real apps.
Section 25 is two trial migrations of React apps, and what has to be solved before them.
Section 26 is what stops the bugs of the audit in `audit.md` from coming back: tests, CI rules and how an audit is run.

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

## 1. Attachments and small fixes

### 1.1 `{@attach}` (Svelte 5.29). Done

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

### 1.2 A bare spread that calls a function. Done

`input ...form.fields.title.as('text')` compiles, with no error, to
`<input {...form.fields.title.as} ('text')>`, which Svelte rejects. SvelteKit's remote form
functions are written this way. The bare form `...name` stops at `(`.

Fix: let the bare form continue through balanced `(…)` and `[…]`, so it reads
`a.b(c).d[e]`. Or, if that is too loose, report "wrap the expression in braces:
`{...a.b('x')}`". Parser only; a fixture covers both targets.

### 1.3 `>` followed by `@render`. Done

```braceml
header.flex > @render languages()
```

`>` takes one child, and a snippet render is one child. Today it reports "Expected an
element or text after '>'". Allow `@render` (and `@html`) after `>`. Parser only; fmt keeps
the chain.

### 1.4 A better hint for `{name}` after attributes. Done

`FieldInput {field} value={v}` reports "Text and expressions must be quoted, e.g.
'{field}'", which is the wrong fix for a Svelte user. When a children block holds only one
bare lower-case identifier, the hint suggests `field={field}` as well. Errors only.

## 2. `each` and `snippet` headers

### 2.1 Object patterns in `each`. Done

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

### 2.2 `each` without `as` over an expression in braces (Svelte 5.x). Done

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

### 2.3 Generic snippets. Done

```braceml
snippet row<T>(item: T) {
  li '{item}'
}
```

Svelte accepts `{#snippet row<T>(item: T)}`. BraceML reports "'snippet' requires a signature
like name(args)". Accept `<…>` between the name and `(`. The react target prints snippets as
functions; in a `.tsx` file a generic arrow function needs `<T,>`.

## 3. Attribute shorthand `{name}`. Done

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

### 4.1 Type-checking templates. Done (`braceml check`)

`svelte-check` doesn't run preprocessors, so it reports one parse error per file with a
`<template lang="braceml">` block, and templates get no type errors (playground bug 4,
brace-cms). Proposal: `braceml check`, which compiles each `.svelte` file's BraceML block to
a mirror directory, runs `svelte-check` on the mirror and maps each diagnostic back through
the existing source maps. Every new construct above needs source map coverage for this to
point at the right place.

### 4.2 Expressions in the language server. Done in VS Code

Expressions in templates get no completion or hover. Once 4.1 exists, the language server
can ask the Svelte language tools about the compiled file and map positions back.

Done in the VS Code extension rather than the server: in `.svelte` and `.vue` files it
compiles the editor's text into the `braceml check` copy, asks the Svelte or Vue extension
about the same place and maps the answer back (`braceml.forwardExpressions`, off by default since other extensions index the copy too). Other editors
don't get it. Moving it into the server would mean bundling the Svelte and Vue language
services into `@braceml/language-server`; that isn't planned until someone needs it outside
VS Code.

### 4.3 `{@attach}` in the react target. Done

React 19 ref callbacks have the same shape as an attachment (they get the element and may
return a cleanup), so `div {@attach fn}` could print `ref={fn}`. An element has one ref, so
several attachments, or an attachment with `bind:this`, would need a merged callback.

### 4.4 Duplicate completion items in forwarded expressions. Done

In a `.svelte` file, completion inside an expression listed each item twice (`count`,
`count`, `caches`, `caches`, …). The forwarded request asks every provider on the compiled
copy, and VS Code also asks the Svelte extension and others, such as svelte-autoimport, on
the original file. The two lists are merged without deduplication. Now
`editors/vscode/src/forward.ts` also asks for completions on the original file, at the same
time, and drops forwarded items with a label it already has. While that request runs, the
BraceML middleware answers it with an empty list, so it doesn't forward again. The code is
the same for Vue.

### 4.5 A language name before a text: `html'''`, `js'''`, `md'''`. Done

Done as proposed, in spec section 3.2, with the fixture `text-language`. Text nodes carry
`lang`. Besides the attribute case below, `html'x'` without a space used to be an `<html>`
element with a text; it is now a text, and `html 'x'` is still the element.

A name written right before the opening quotes, with no space, says what the text contains,
and editors highlight it as that language:

```braceml
pre > code js'''
  const total = items.length;
  '''
.help md'''
  Press **Save** to keep your changes.
  '''
```

It works on every quote form (`js'a = 1'`, `html"""` …), but is mostly useful on multi-line
text. The compiler drops the name, so the output is unchanged. Only `html`, `js` and `md` are
recognized; any other name stays what it is today.

Today `p js'a = 1'` parses as a boolean attribute `js` followed by the text, so this changes
the meaning of an attribute named `html`, `js` or `md` written directly against its text.
None of them is an HTML attribute, and the formatter prints `p js 'a = 1'`, which keeps
its meaning (an attribute, then text), so only unformatted templates are affected. A
component prop with one of these names must be written with a space or a value.

Backticks (``js`…` ``) were left out at first, because in a .jsx or .tsx file the template
is a ``braceml`…` `` tagged template, which ends at the first backtick. Section 22 adds them,
with `` \` `` or `'''` in React files.

This is a syntax change: update docs/language.md and docs/llms.txt, add a fixture, then the
parser; the grammar embeds `text.html.basic`, `source.js` and `text.html.markdown`, keeping
`{…}` interpolation on top. A `{…}` balanced on one line is still an expression inside the
text, so JS such as `if (x) { run() }` on one line needs a different form; the docs should
say so next to `js'''`.

Highlighting every text as JS without a name isn't planned: prose would be read as code, so
`it's` opens a JS string to the end of the line, `https://` starts a comment, `/` can start
a regex, and words such as `if`, `for`, `new` and `this` get keyword colors mid-sentence.

## 5. Silent miscompiles. Done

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

## 6. Migrating a project: `braceml migrate`. Done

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

In React, a tree that holds something else stays JSX as a whole, because a template can't hold
JSX as a child.

Vue and Angular are done too, in `@braceml/convert/vue` and `@braceml/convert/angular`, with the same
round trip. Vue reads `.vue` templates with `vue/compiler-sfc`. A Vue `each … else` is not produced, since the
Vue target prints a long `v-if` for it, so the round trip would reject it. Angular writes
`x.component.braceml` next to `x.component.html` and leaves the `.html` for `braceml build` to rewrite; only
`*.component.html` is read, as `build` only compiles `*.component.braceml`. Neither has been tried on a real
app yet; the corpus of fixtures is the test.

Order: Svelte first (one parser, the main target), then Vue and Angular, then React.
`htmlToBraceml` stays the html path; the framework converters go in `@braceml/convert`
behind subpath exports (`@braceml/convert/svelte`, …) so a plain HTML user doesn't install
compilers.

## 7. Language server navigation. Done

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

Done as proposed, in `packages/language-server/src/navigation.ts`, `features.ts` and
`actions.ts`. Expressions are strings in the AST, so references are found with a light scan
of the expression text: string literals and comments are skipped, and `a.row` isn't `row`. A
name declared again in an inner block (an `each` item, a snippet parameter, an `await` value,
another `@const` or snippet) hides the outer one there. A component goes to the file its
import names, trying the usual extensions, or to the import itself for a package; in a
`.braceml` file it goes to `Name.braceml` in the file's directory or one above it, up to the
package root, which is where the server renderer looks by default. Symbols also list `@const`
names. The quick fixes hang off the diagnostics the parser already reports: an unknown
element in `{…}` offers to quote it or to make it an attribute, and to use the group
shorthand; a void element with text offers to move the text onto its own line.

## 8. Other editors. Done (GitHub linguist comes later)

Only VS Code has a grammar. A tree-sitter grammar (`tree-sitter-braceml`) would give
highlighting and folding in Neovim, Helix and Zed, and the language server already works
with any LSP client. Document the setup for each in the README. GitHub highlighting through
linguist needs real usage in public repositories first, so it comes later.

## 9. Roadmaps for the other targets. Done: sections 12–15

Sections 1–4 cover Svelte only. Do the same review for Vue 3, Angular 17+, React 19 and the
server renderer: compile one snippet per framework feature, list what fails, and propose
syntax or an error for each. Known candidates: Vue `v-slot` on the default slot, `v-memo`,
`<Teleport>` and `<KeepAlive>`; Angular `@defer` and `@empty`; React `Suspense` with
`await`. Each target then gets its own section here.

Done against `@braceml/*` at this release, Vue 3.5.46, Angular 22.3, React 19.3 and the html
target's render functions. Each snippet was compiled with the target, and the output was
checked with the framework's own compiler (`@vue/compiler-sfc` `compileTemplate`,
`@angular/compiler` `parseTemplate`, esbuild for JSX) or, for the server renderer, rendered
with data. Where the output compiled but might not behave as in Svelte, it was rendered too
(`vue/server-renderer`, `react-dom/server`). Of the known candidates, `v-slot` on the default
slot, `v-memo`, `<Teleport>`, `<KeepAlive>` and `@empty` already work, and `@defer` and `await`
in React get their own items below. The other items are new.

## 10. Class values: clsx semantics in every target. Done

Done as proposed, with two findings. The svelte target printed `class="tab {e}"` next to
selector classes, a string, so objects and arrays didn't apply there either, and Svelte prints
a bare `false` as the class `false`. It now prints `class={[e]}` on an element, with the
selector classes first in the array; a component keeps `class={e}`, its own prop. Angular
22's `[class]` turns each array entry into a class with `String()`, so `false` becomes the
class `false`, a nested array is joined with commas, and an entry with a space is dropped; a
bare `false` throws in development. That is documented in `docs/angular.md`, with no error:
whether a value is falsy is only known at run time. The fixtures are `class-values` and
`class-values-components`.

The proposal was:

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

## 11. Prettier plugin: embedded templates and class sorting. Done

### 11.1 Embedded templates

Done, with two findings. `prettier-plugin-svelte` and `prettier-plugin-astro` don't leave the
block alone: their parsers read it as markup and fail on the BraceML, so wrapping the parser's
`preprocess` isn't enough. The plugin formats the templates, empties them before the original
parser runs, and wraps the `svelte-ast` and `astro` printers to print the formatted BraceML
back. prettier-plugin-astro 1.x represents elements as JSX nodes, which the printer checks for.
Prettier's Vue printer doesn't indent the block either way, so the plugin indents it, as
`braceml fmt` does. The Tailwind plugin's parsers and printers are async functions; the plugin
resolves them while parsing.

`@braceml/prettier-plugin` formats `.braceml` files only. `braceml fmt` and the language server
also format the templates in `.svelte`, `.vue`, `.astro`, `.jsx` and `.tsx` files, but a
project that formats on save with Prettier leaves those templates alone. Tested with Prettier
3.9:

| file | what happens today | what's needed |
|---|---|---|
| `.vue` | Prettier's Vue printer finds the `braceml` language from `lang="braceml"` and formats the block, but the output isn't indented under `<template>`: the printer joins lines with `literalline`, which drops the surrounding indentation | print with `hardline` (or pass `baseIndent`), and add a test |
| `.svelte` | `prettier-plugin-svelte` decides; it only embeds `lang="pug"`, so the block is most likely left as it is (to check) | wrap its parser |
| `.astro` | `prettier-plugin-astro` decides (to check) | wrap its parser |
| `.jsx`, `.tsx` | Prettier embeds only `css`, `graphql`, `html` and `markdown` template literals; `` braceml`…` `` is kept verbatim and there's no hook for plugins | wrap `babel`, `babel-ts` and `typescript` |

Wrapping a parser means what `prettier-plugin-tailwindcss` does: export a parser with the same
name (`svelte`, `astro`, `babel`, `typescript`, `babel-ts`), built from the original one, whose
`preprocess` runs `formatTemplates(text, kind, …)` before the original parser runs. Prettier
keeps template-literal text and unknown blocks verbatim, so the formatted BraceML survives.

- `prettier-plugin-svelte` and `prettier-plugin-astro` become optional peer dependencies; the
  plugin wraps them only when they're installed.
- Prettier uses the last plugin that defines a parser name, so `@braceml/prettier-plugin` must
  be listed after the Svelte and Astro plugins. The Tailwind plugin wraps the same parsers;
  chain them (import the Tailwind plugin's parser as the original when it's installed) instead
  of asking users to choose. Document the order in the plugin's README.
- Limit: the templates are formatted before Prettier reprints the file. When Prettier changes
  the indentation around a `` braceml` `` literal, the template keeps its old indentation
  until the next run. If that shows up in practice, wrap the printer as well and format the
  templates in the printed output.
- Tests: one per file kind in `tests/`, including a file with two templates, and the
  Tailwind plugin listed before ours.

### 11.2 Sorting Tailwind classes

Done as proposed. The sorter is created with `preserveDuplicates`, so sorting only reorders,
and the formatter ignores a sorter result that has different classes. `braceml fmt
--sort-classes` takes `--tailwind-stylesheet` and `--tailwind-config`
instead of reading the Prettier config.

`prettier-plugin-tailwindcss` sorts classes in HTML, Svelte, Vue, JSX and others, but it
can't see inside BraceML, so `.p-4.flex` and `class="p-4 flex"` stay unsorted. Since 0.7 it
exports a sorter (`createSorter` from `prettier-plugin-tailwindcss/sorter`) that loads the
project's Tailwind config or stylesheet, v3 or v4, and sorts class lists. The BraceML plugin
can use it:

- **When.** Only when `prettier-plugin-tailwindcss` is installed and the Tailwind plugin is
  in the Prettier config, so projects without Tailwind see no change. Prettier 3 allows an
  async `parse`, which is where `await createSorter({ filepath, … })` goes; the
  `tailwindStylesheet` and `tailwindConfig` options are passed through.
- **What is sorted.**
  - Selector classes: `.p-4.flex` becomes `.flex.p-4`.
  - A string attribute: `class="p-4 flex"`, with selector classes and the attribute sorted
    together as one list only if the formatter already merges them (otherwise each on its own).
  - String literals inside `class={…}`: `class={['p-4 flex', on && 'bg-red-500']}`,
    `class={{ 'p-4 flex': x }}` and `class={cn('p-4 flex', …)}`, like the Tailwind plugin's
    `tailwindFunctions` option. This needs a light scan for quoted strings in the
    expression, not a JavaScript parser; a literal containing `{` (a template expression)
    is left alone.
  - Not sorted: `class:name={…}` directives, whose order doesn't matter, and quoted text.
- **Where it runs.** In `format()` as an optional `sortClasses(lists)` callback in
  `FormatOptions`, so `braceml fmt --sort-classes` and the language server can use it later
  and core doesn't depend on Tailwind. `format()` checks that the AST is unchanged after
  formatting; with sorting on, that check has to compare classes as sets.
- **Embedded templates.** Comes for free once 11.1 runs `formatTemplates` with the same
  options.

## 12. Vue

What works as it is: `v-slot` on a component for its default slot (passed through) and
`snippet children(item)` (`<template #default="{ item }">`), `v-memo`, `v-show`, `v-once`,
modifiers on `@click` and `v-model`, dynamic arguments (`:[name]`), `ref`, and the built-in
components `Teleport`, `KeepAlive`, `Transition`, `TransitionGroup` and `Suspense` with a
`fallback` snippet, which Vue's compiler resolves as built-ins.

### 12.1 `each … else` over a Map, a Set or an object. Done

`each xs as x { } else { }` prints the `else` branch with `v-if="!xs?.length"`. `v-for` also
loops over iterables, objects and numbers, which have no `length`, so the `else` branch is
shown next to the items: rendered with `vue/server-renderer`, a `Set` of two items prints both
and "none". `each obj as value, key`, which `docs/vue.md` documents, has the same bug.

Proposal: a Vue template can't import a helper, so print the test inline:
`v-if="!(xs?.length ?? xs?.size ?? Object.keys(xs ?? {}).length)"`. It's long, but it only
appears with an `else` branch. Fixture: `vue-each-else-iterables`, rendered, not only
compiled.

Done as proposed, with a number test added (`each 5 as n`). The test now reads through `Object(xs)`,
because `xs?.size` didn't type-check with `vue-tsc` on an array; the render test is in
`packages/vue/test/vue.test.ts` rather than a fixture, since fixtures are only compiled.

### 12.2 Interpolation inside `v-pre`. Done

`p v-pre '{{ raw }}'` prints `<p v-pre>{{ { raw } }}</p>`: the text is BraceML text, so
`{ raw }` is an expression, and Vue then shows the printed `{{ … }}` as it is. Report an
error for `{…}` in the text of a `v-pre` element, with the hint to write `&#123;` and `&#125;`
(BraceML has no `\{` escape).

### 12.3 Kept as errors

`await` (use `<Suspense>`), `@const` (use `computed`), `@debug`, `{@attach}`, `use:` and
`transition:` stay errors with their hints; they have no template equivalent.

## 13. Angular

What works as it is: `else` on `each` becomes `@empty`, an `each` without a key tracks
`$index`, the index becomes `let i = $index`, `if x | async; as y`, structural directives
(`*ngIf`, `*ngTemplateOutlet`), `ng-container`, `ng-content select`, template references
written after a space (`input #box`), `[(ngModel)]`, pipes in text and attributes, `i18n`,
`[style.width.px]`, animation triggers (`[@fade]`), and `@const` as `@let`.

### 13.1 `@defer`. Done

There is no way to write `@defer` today: an `@` in text is escaped as `&#64;`, and `defer`
is an unknown element. Proposal: a block that only the angular target prints, with Angular's
triggers passed through as they are written, the way `if` passes `as` through:

```braceml
defer on viewport; prefetch on idle {
  app-chart
} placeholder minimum 500ms {
  p 'Chart'
} loading after 100ms; minimum 1s {
  app-spinner
} error {
  p 'Could not load the chart'
}
```

prints `@defer (on viewport; prefetch on idle) { … } @placeholder (minimum 500ms) { … }
@loading (after 100ms; minimum 1s) { … } @error { … }`. `placeholder`, `loading` and `error`
are only read after the `}` of a `defer` block, as `else` is after `if`. `defer` can't clash
with an element: custom elements need a hyphen and components are upper-case.

| angular | svelte, vue, react, astro, html | fmt | LS | grammar |
|---|---|---|---|---|
| prints `@defer` and its branches | error: Angular only | header slices; test | completion and hover for the four keywords | keywords, like `if` / `else` |

AST: `{ type: 'Defer'; trigger: string | null; children; placeholder; loading; error }`, each
branch with its own parameters. Spec section in `docs/language.md`, fixture `angular-defer`.

### 13.2 `key`. Done

`key x { }` is an error. Angular has no `key`, but a one-item `@for` recreates its content when
the item changes: `@for ($key of [x]; track $key) { … }`. Print that instead of the error, and
say in `docs/angular.md` that it's a loop over one item.

### 13.3 Kept as errors

`await` (the hint suggests `@if (promise | async; as value)`, which has no pending or error
branch), spreads, `{@attach}`, `use:`, `transition:`, `svelte:` elements and upper-case
components (the hint gives the selector form) stay errors.

## 14. React

What works as it is: `await` through `Await`, `Suspense` and context providers as components,
`form action={fn}`, several roots in a keyed `each` (`<Fragment key>`), `key` as a keyed
`Fragment`, `@const` and snippets, `@html` as `dangerouslySetInnerHTML`, `style="…"` as an
object, `style:` directives, `for`, `tabindex`, `readonly` and SVG attributes in camelCase,
`bind:this` as `ref`, `title` and `meta` (which React 19 hoists), and `@debug`.

### 14.1 `each` over a Map or a Set. Done

`each` prints `xs.map(…)`, so a `Set` or a `Map` throws "xs.map is not a function". With an
`else` branch it's worse: `xs.length > 0` is false for a `Set`, so the items are dropped and
only the `else` branch renders (checked with `react-dom/server`). Svelte, Vue and the server
renderer all loop over iterables.

Proposal: a `list` export of a few lines in `@braceml/react`, auto-imported like `cx`, that
returns an array as it is and anything else through `Array.from`. `each` prints
`list(xs).map(…)` when the collection isn't an array literal, and `else` reads the length of
the same array (`(($l) => $l.length > 0 ? $l.map(…) : (…))(list(xs))`), which also stops the
collection from being evaluated twice. Every react fixture with an `each` regenerates; review
that diff.

Done more simply: `each` prints `Array.from(xs, (x) => …)`, which the target already printed
for array-likes, and `else` tests `Array.from(xs).length > 0`, so no helper is needed. An array
literal keeps `.map`. The astro target shares this printer and had the same bug.

### 14.2 `await` with a promise created in the template. Done

It counts the renders of `Await` from outside, five in a row with a new promise, and warns once.
A promise that rightly changes that often is warned about too. The `use()` form is the
`suspense` option of the React compiler and Vite plugin.

`await load() { }` passes a new promise to `Await` on every render, so it starts again each
time; `docs/react.md` says to create the promise outside the render. That's easy to miss.
Proposal: in development, `Await` warns when it gets a different promise on several renders in
a row, naming `useMemo`. A `use()`-and-`Suspense` form for frameworks that cache promises
(React Server Components, route loaders) can come later as an option; it has the same
requirement.

### 14.3 `svelte:element`. Done

`svelte:element this={tag}` is an error. JSX can render a dynamic tag through a capitalized
variable, so print `<$Tag …>` with `const $Tag = tag;` in the function the template is already
wrapped in when it has `@const` or snippets, or `createElement(tag, props, …children)`
otherwise. Fixture: `react-dynamic-element`.

### 14.4 Kept as errors

`bind:` (use `value` and `onChange`), `on:` with modifiers, `use:` (use a ref) and
`transition:` stay errors with their hints.

## 15. The server renderer

What works as it is: `await` blocks and `await` in attributes, `@html`, escaping in text and
attributes, boolean and `null` attributes, spreads, `class` values and directives, `style:`,
`each` over arrays, array-likes, `Map` and `Set`, `else`, `@const`, `switch`, snippets, and
template literals in text. Event handlers, `bind:`, `use:` and `{@attach}` are errors that
explain why.

### 15.1 `svelte:element`. Done

`svelte:element this={tag}` is an error, although the tag is only a string here. Print it
from the data, as the other targets do. The name is checked at render time against
`/^[a-z][a-z0-9-]*$/i`, and a void element gets no closing tag. Fixture:
`html-dynamic-element`, rendered.

### 15.2 `script` and `style` text. Done

`script '''…'''` and `style '''…'''` read `{` as an expression, so `if (a) { run() }` calls
`run` at render time and `p { color: red }` fails to compile. `docs/server.md` says to link a
file instead. HTML reads the content of these two elements as raw text, so BraceML could too:
in every target, text inside `script` and `style` has no interpolation. This is a language
change (spec first), and it changes what existing templates mean when they rely on
interpolation there, which is unlikely but possible; the svelte target would print the text
with `{` escaped.

### 15.3 Names that aren't in the data. Done

A `strict` option, off unless turned on. It checks names while a page renders, not when a view
is compiled, so a branch that isn't taken isn't checked. A module from `--module` can't use it.

`p '{missing}'` prints `<p></p>`, so a typo in a name goes unnoticed. Proposal: a `strict`
option for `compileHtmlFunction` and `createRenderer` that throws on a name that is neither in
the data nor in the globals, on by default in development.

### 15.4 `@debug`. Done

`@debug x` prints nothing on the server. Svelte's server output logs the values, so print
`console.log({ x })` here too.

## 16. Previews

In Compose, `@Preview` renders one composable with sample arguments in the editor, without
running the app. In BraceML, seeing a component means running the app and navigating to a
page that uses it. The html target already renders a template from data
(`compileHtmlFile`), so a preview needs no new compiler, only a way to run it.

### 16.1 `braceml preview`. Done

The server is `packages/cli/src/preview.ts`. The tests are in `tests/preview.test.ts` rather than
two fixtures, because fixtures hold compiled output and a preview is rendered with data.

```
braceml preview src/Card.braceml [--data card.json] [--components <dir>] [--css <file>]
```

Renders the file with the html target, serves it on a local port and reloads the page when the
file, its data, a component it uses or the CSS changes. Without `--data`, it reads a sibling
`Card.preview.json` when there is one. The JSON is an object of props, or an array of objects,
which renders the template once per entry, one under another, as Compose shows several
`@Preview` functions side by side. `--css` links the project's stylesheet, so Tailwind
classes show (the Tailwind build is the user's own `--watch`).

What the server renderer rejects today has to work in a preview, because a `.svelte`, `.vue` or
`.tsx` template has event handlers and bindings. A `preview` compile option drops them
instead: event attributes, `bind:`, `use:`, `{@attach}`, `transition:` and `animate:` are
left out, `bind:value={v}` prints `value` from the data, and an upper-case tag that has no
file prints a dashed box with its name and its children. Embedded templates
(`<template lang="braceml">` in `.svelte`, `.vue` and `.astro`, `braceml` tagged templates)
are previewed by name: `braceml preview src/App.vue`.

Touches: cli, html (the `preview` option). Fixtures: `preview-drops-handlers`,
`preview-missing-component`, rendered with sample data.

### 16.2 A preview panel in VS Code. Done

The panel is `editors/vscode/src/preview.ts`. It was tested with a stand-in for the VS Code API;
trying it in an Extension Development Host is still to do.

A "BraceML: Open Preview" command shows the same page beside the editor for the active file,
updated as you type, with the data file found as in 16.1. The extension runs the preview
server from 16.1 instead of rendering itself. A preview of a Svelte, Vue or React component
shows its markup, not its behavior; the panel says so in a line at the top.

### 16.3 Sample data in the template. Done

Built as a special tag with a JavaScript object, not as a block of its own:

```
@preview { title: 'Laptop', price: 999 }
```

Every target drops it, and `braceml preview` uses it when there is no data file. It is described
in the language reference, 4.10.

## 17. Declared props and their types. Done, without the check of names

A misspelled name inside a template isn't reported. Globals are only known when a page renders,
and telling which names an expression reads needs a JavaScript parser, which BraceML doesn't
have. Hover and definition work on the component's tag. The `strict` option (15.3) reports such a
name when the page renders.

A composable states what it takes: `fun Card(title: String, subtitle: String = "")`. A
component file for the html target, such as `views/Card.braceml`, reads whatever attributes
arrive: a misspelled name prints nothing (15.3), there is no place for a default, a caller
can't be checked, and the language server can't complete `Card`'s attributes.

```
@props title, subtitle = '', items = [], ...rest
article {
  h2 '{title}'
  if subtitle {
    p '{subtitle}'
  }
}
```

`@props` runs to the end of the line, like the other special tags, and has to be the first
node in the file. It is a destructuring pattern without the braces: defaults are expressions,
and `...rest` collects the other attributes (for `div {...rest}`). `children` is always
available and is not listed.

- **html and server:** the render function destructures its data with the pattern. A name in
  the template that is neither a prop, a global nor a local becomes a compile error, which is
  15.3 done statically for component files. A caller that passes an attribute the component
  doesn't declare is an error too, unless the component has `...rest`. A file without
  `@props` keeps today's behavior.
- **svelte, react, vue, angular, astro:** an error that names the framework's own place for
  props (`$props()` in `<script>`, the function's parameters, `defineProps`, `input()`,
  `Astro.props`). These targets already declare props, and two declarations would disagree.
- **LS:** completes attributes on `Card` from `Card.braceml`'s `@props`, shows the defaults in
  the hover, and goes to the declaration. **fmt** keeps the line as written. **grammar**
  highlights `@props` like `@const`.
- **16:** `braceml preview` uses the defaults for props missing from the sample data.

A name may have a type after `as`: `@props title as string, subtitle? as string, items as Item[] = []`.
It is `as`, not `title: string`, because `name: local` already renames. The list goes on to the next line
after a comma or while a bracket is open. A typed prop with no `?` and no default is required, and an
untyped one is `any`. The renderer drops the types, so what a view prints doesn't change, and the other
targets still reject `@props`. `braceml check` types server views: it compiles each `.braceml` view to
TypeScript in a copy of the project (`compileHtmlCheck` in `@braceml/html`) and runs the project's `tsc`,
which checks the expressions against the declared types, each default against its type, and each call
of a component against its `@props` (an attribute of the wrong type, a missing required prop, an
undeclared attribute). `--components <dir>` says where the components are. `braceml preview` makes up
values from the types, the language server shows the type in the completion, and the TextMate and
tree-sitter grammars highlight it. Not done: typing the whole pattern (`@props { a, b }: Props`), generic
views, checking the data that code passes to a view, and the check of a spread.

The tests are in `tests/props.test.ts` rather than fixtures, because a server view is rendered with data,
as in 16.1: an unknown name, an undeclared attribute, defaults, `...rest`, `@props` in another target, the
types, and the TypeScript of `compileHtmlCheck` run through `tsc`; `tests/check.test.ts` has the
`braceml check` runs. The tree-sitter grammar has its own corpus test for `@props`.

## 18. Inline markup in text

A sentence with one `strong` in it takes four lines, as the cookbook shows:

```
p {
  'No closing tags, and '
  strong 'text is always quoted'
  '.'
}
```

That is fine for app UI and slow for prose: docs, blog posts, marketing pages and CMS
content, where links, `em`, `code` and `kbd` sit in the middle of sentences. Two forms
already compile in every target, and neither is documented as the answer:

- Children on one line: `p { 'No closing tags, and ' strong 'text is always quoted' '.' }`.
  The parser accepts it and the targets print the same output as the four lines above.
- Raw HTML in the text (section 3): `p 'See <a href="/docs">the docs</a>.'`. Nothing checks
  the tags, `class` stays `class` in the react target (React warns), and a component can't
  be used this way.

Three ways to do better:

### 18.1 Markdown in `md` text (agreed). Inline is done; blocks are not

The `md` prefix (section 3.2) already says that a text is Markdown, but only to editors. It
would also compile it: inline Markdown becomes element nodes in the parser, so every target
prints them with no change to the printers.

```
p md'No closing tags, and **text is always quoted**.'
p md'Read the [getting started guide](/docs/start) or run `braceml init`.'
p md'Signed in as **{user.name}**. [Your profile](/u/{user.id})'
li md'Press <kbd>Ctrl</kbd> + <kbd>S</kbd> to *save*.'
```

```html
<p>No closing tags, and <strong>text is always quoted</strong>.</p>
<p>Read the <a href="/docs/start">getting started guide</a> or run <code>braceml init</code>.</p>
<p>Signed in as <strong>{user.name}</strong>. <a href="/u/{user.id}">Your profile</a></p>
<li>Press <kbd>Ctrl</kbd> + <kbd>S</kbd> to <em>save</em>.</li>
```

- **Inline, in every quote form:** `**strong**`, `*em*` and `_em_`, `` `code` ``,
  `[text](url)` and `[text](url "title")`, `~~del~~`, and `\` escapes for the markers. HTML
  tags and entities pass through as in other text, which covers `kbd`, `mark` and `sub`.
- **Blocks, only in `md'''`:** blank lines separate paragraphs (`p`), and `#` headings,
  `-` / `1.` lists, `>` quotes and fenced code blocks become their elements, so a whole
  article can live in one text. Phase 2: inline first, blocks after it has been used.
- `{expr}` stays an expression, also in a link URL. Inside a code span, braces are
  literal, as Markdown readers expect: `` md'Write `{x}` in text' `` prints `{x}`
  escaped in each target.
- A class or an event handler on an inline element is out of scope. Style Markdown output
  from its parent (Tailwind's `prose`), and use 18.3 for anything else.
- The parser for this subset is small enough to write in core, so no dependency is added.
  Full CommonMark (reference links, nested lists, tables) is not the goal; a `md'''` text that
  needs it is an `@html` of rendered Markdown.
- **Changed:** a `md` text that contains `*`, `_`, `` ` `` or `[` today prints them literally.
  After this they are Markdown, which is what the prefix claims. Note it in the changelog.

Touches: parser (a TextNode with `lang: 'md'` becomes nodes), docs, llms.txt. **fmt** keeps the
text as written. **LS** and **grammar** already highlight it as Markdown. Fixtures:
`md-inline`, `md-inline-expressions`, `md-code-span-braces`, `md-escapes`, then `md-blocks`.

Blocks are done another way: not in core's parser, but by `@braceml/markdown`, which reads
multi-line `md` texts with markdown-it (see comparison.md, C5a). Fixtures: `md-full-*`.

### 18.2 Inline elements: `#[…]`, as in Pug

Any BraceML element inside a text, with its full head:

```
p 'No closing tags, and #[strong 'text is always quoted'].'
p 'Read the #[a.link href=/docs/start 'getting started guide'] first.'
p 'Hello #[Badge tone=info '{user.role}'], welcome back.'
```

It can do everything an element can (classes, events, components, `{expr}`), and it is
one rule for every target. The costs: a second syntax inside strings, quotes nested in
quotes, and `#[` taking a meaning in text that was plain characters until now. It reads worse
than Markdown for the common cases (bold, links, code).

### 18.3 Documenting one-line children. Done

No language change: document `p { 'a ' strong 'b' '.' }` in the cookbook and llms.txt, and
make the formatter keep a block of only texts and one-line elements on one line, where today it
would split it into one node per line. It covers what 18.1 can't (a class, a component, an
event in the middle of a sentence) and costs only the formatter rule.

### Decision

Agreed: 18.1 and 18.3 together. Markdown is what people already write for prose, it is the shortest
form for bold, links and code, and the `md` prefix already exists and is highlighted. 18.3
handles the rest with syntax that is already there. 18.2 is the most powerful, but a second
element syntax inside strings is a lot of language for the cases Markdown doesn't cover.

## 19. Selector classes with Tailwind. Done

`.card.flex.gap-2` is BraceML's shortest form for classes, and the docs tell Tailwind users
not to use it (cookbook, "Tailwind"), because Tailwind's scanner doesn't read selector classes.
So in a Tailwind project, which is most new projects, the shorthand goes unused.

First check what Tailwind 4's scanner gets from a `.braceml` file and a
`<template lang="braceml">` block today; it splits source on characters that can't be in a
class, and may already find some of them. For the rest, the build writes the classes it found:

- The Vite plugins and `braceml build` collect every selector class and every literal string
  in `class=` while compiling, and write them to one generated file (`.braceml/classes.txt`)
  that the user's CSS names with `@source "../.braceml/classes.txt";`.
- `braceml classes src` writes the same file without building, for setups that compile
  `.svelte` files with the Svelte preprocessor.

A class with a dot (`w-1.5`) still needs `class=`, as rule 2.1 says. Touches: cli, the Vite
plugins (react, vue, svelte, astro), docs. Tests: a Tailwind 4 build of a fixture that uses only
selector classes, checked for each class in the CSS.

## 20. Source maps from the CLI. Done

`braceml build --source-map`, for the angular target, the only one `build` compiles.

The Svelte preprocessor and the React Vite plugin return source maps; `braceml build` writes
none. For Angular this matters most, because the `x.component.html` that the app loads is the
CLI's output, and an Angular template error points at a file nobody edits.

`braceml build --source-map` writes `x.component.html.map` next to each output and adds no
comment to the HTML (Angular would print it). `braceml check` already maps errors back; this is
for the Angular dev server and browser tools, and for html-target files served as is. Touches:
cli, docs. Test: a mapped position in a built file.

## 21. Source maps inside an element. Done

The shared printer already did this for the svelte, vue and angular targets. What was missing was
the react and astro printers, which mapped lines only, and the react plugin's columns after an
escaped backtick.

Maps are accurate to the line and the start of the element (language.md, "Source maps"), so an
error in `onclick={() => save(item.id)}` points at `button`, not at `item`. Map every attribute
value and every `{expr}` in text to its column. `sourceCursor` in the printer already finds the
source offset of the text it copies, so the start is to hand. `braceml check` errors and stack traces then point at the expression. Touches: core
printer, the react printer, `sourcemap.ts`. Tests: the mapped column of an attribute
expression and of an expression in the middle of a text, for each target that returns maps.

## 22. Backtick text (agreed). Done

`` `…` `` becomes a third quote form for text, next to `'…'` and `"…"`. It needs no escape for
either of the other quotes, so `` p `Don't say "no"` `` works as it is, and one backtick
also opens a multi-line text, as in JavaScript, instead of a triple quote:

```
p `Don't say "no"`
pre > code js`
  const x = 1
  if (x) run()
  `
```

- On one line it is text like `'…'`: `{expr}` is an expression, `` \` `` is a backtick and
  `\\` a backslash. Quotes inside a balanced `{…}` are JavaScript's, as in section 5.2.
- A backtick at the end of a line opens a multi-line text, with the rules of `'''` (language.md
  3.1): the text starts on the next line, the closing backtick goes on its own line, and its
  indentation is removed from every line. There is no triple-backtick form.
- `${x}` in backtick text is an error that suggests `{x}`. Without it, a habit from JavaScript
  prints a `$` and then the value.
- A language name works before it: ``js`…` ``, ``md`…` ``, ``html`…` `` (section 4.5).
- It works wherever a text can go: as a node, as an element's body and after `>`. Attribute
  values stay `'…'` and `"…"`.
- In a .jsx or .tsx file the template is a `` braceml`…` `` tagged template, so a backtick is
  written `` \` `` there, or the text uses `'''` instead. The React Vite plugin already turns `` \` `` back into a backtick
  (`vite.ts`), so this needs no change, only a note in react.md. The runtime `braceml` tag
  must do the same; check it.

Today ``p `hi` `` parses as an attribute named `` `hi` ``, which no browser accepts, so no
working template changes meaning.

Touches: core parser (the text parser and every check for where a text can start), fmt (keeps
the backticks as written; moves a multi-line text as it moves `'''`), LS, grammar, the Prettier
plugin's embedded templates (a backtick inside `` braceml`…` `` must stay escaped), docs
(language.md 3 and 3.1, react.md, llms.txt). Tests: a fixture with one-line, multi-line,
escaped and language-named backtick text in every target; the `${x}` error; a React component
whose template has `` \` ``.

## 23. An empty spread `{...}` (bug). Done

A children block whose first line is a bare `...`, as a placeholder in an example, compiles to
an element with no children and no error:

```
ul {
  ...
}
```

The head check for the Svelte form `{...props}` (`parser.ts`, `/^\{\s*\.\.\./`) matches, reads
the whole braced block as the spread and strips the `...`, which leaves an empty expression.
Children after the `...` are worse: `ul {` / `...` / `li 'a'` / `}` becomes a spread of the
expression `li 'a'`, which fails later in the target's compiler or not at all.
The bare form `...` already reports "Expected an expression after '...'"; the braced form
should report the same. A `{...}` with nothing after the dots then fails with that message at
the `...`.

Touches: core parser. The check should also match only when the `...` is on the same line as the `{` (spaces, no
newline between them). A block whose first line is `...` is then a children block, and the
`...` in it reports the error above.

Tests: `ul {` / `...` / `}`, the same with `li 'a'` after the dots, and `Card {...}` are
errors, and
`Card {...props}`, `Card { ...props }` still parse as spreads.

## 24. SvelteKit 2 and 3

SvelteKit 3 (October 2026) needs Node 22.17, TypeScript 6, Svelte 5.57.1, Vite 8 and
vite-plugin-svelte 7. It removes `svelte.config.js`: the config moves into the `sveltekit()`
plugin in `vite.config`, and options SvelteKit doesn't know are passed to vite-plugin-svelte.
`$lib` becomes `#lib`, a `package.json` subpath import that needs the file extension.
BraceML runs as a Svelte preprocessor, so templates don't change between the two versions.
What changes is the project setup, `braceml check` and the upgrade itself. Both versions are
supported for as long as SvelteKit 2 gets fixes.

Today `braceml check` finds a project with no `svelte.config.js` and the generated tsconfig of
SvelteKit 3 (`check.ts`), but nothing runs against a real SvelteKit 3 project: the only
example, `examples/sveltekit`, uses Kit 2, vite-plugin-svelte 5 and Vite 6.

### 24.1 A SvelteKit 3 example in CI. Done

The example was written by hand, not with `sv migrate`, which 24.4 still has to try on BraceML
files. The deliberate type error is in `tests/check-kit3.test.ts`, which adds it to a copy of the
example, so that `braceml check` on the example itself passes.

Add `examples/sveltekit-3`, a copy of `examples/sveltekit` upgraded with
`sv migrate sveltekit-3`, with `braceml()` in the `sveltekit()` options. CI builds it and runs
`braceml check` on it, on Node 22 only (the matrix also has 20, which Kit 3 doesn't support).
One page imports a component through `#lib`, and one has a deliberate type error in a
template, checked the same way as in the Kit 2 example.

Done when: both examples build and `braceml check` passes on both in CI.

### 24.2 The config in `vite.config`. Done

`preprocess` is passed through: the dev server, the build and `svelte-check` all run `braceml()`.

Check that `sveltekit({ preprocess: [braceml(), vitePreprocess()] })` runs the preprocessor in
dev, in the build, and for `svelte-check`, which reads the plugin options instead of
`svelte.config.js`. If `preprocess` isn't passed through, find where it goes and record it
here before writing the docs.

Then show both setups side by side, Kit 2 and Kit 3: `docs/svelte.md` (section 2 and the
troubleshooting note that says "Check `svelte.config.js`"), the JSDoc example in
`packages/svelte/src/index.ts`, the `@braceml/svelte` README and `docs/llms.txt` (then
`pnpm agents:update`). The error in `packages/cli/src/index.ts` that names only
`svelte.config.js` mentions `vite.config` too.

### 24.3 `braceml check` on SvelteKit 3. Done

No fix was needed. `#lib` and `./$types` resolve in the copy. `svelte-check` there still runs
`braceml()` from the copied `vite.config`, which does nothing to files that are already plain Svelte.

Things to check on the example from 24.1, each with a test in the CLI's tests if it needs a
fix:

- `#lib/x.js` imports from the copy in `.braceml-check/` resolve to the copy, not to the
  project's own `src/lib`, which still holds the BraceML source. The copy has its own
  `package.json`, so it should work, but it is untested.
- `svelte-kit sync` still exists in Kit 3 and writes the types where `check.ts` looks for them.
- `svelte-check` in the copy doesn't run `braceml()` again from the copied `vite.config`: the
  copy is plain Svelte already.

### 24.4 Upgrading a BraceML project from Kit 2 to Kit 3. Done

Tried with `sv` 1.7.1: it neither skips nor reads the BraceML files. It stops at the first one and
leaves the project half upgraded. With the blocks hidden in comments it finishes, and `braceml
check` reports the `$page`, `$navigating` and `base` left in the templates. `docs/svelte.md` has the
steps and the script that hides the blocks.

`sv migrate sveltekit-3` rewrites code inside `.svelte` files, for example `$page.url` from
`$app/stores` into `page.url`. It parses each file with `svelte/compiler`, which can't read a
`<template lang="braceml">` block, so in a BraceML project it probably fails on those files or
skips them. Find out which, on a copy of `examples/sveltekit` before 24.1 replaces it.

If it skips them, `docs/svelte.md` gets a section on upgrading: what the migration changes in
templates, and how to find the places it missed (`braceml check` reports `$page` once
`$app/stores` is gone). A `braceml` step that does those rewrites itself is not planned until
the trial migrations in 24.5 show that it is needed.

### 24.5 Trial migrations

Not done: each app takes hours of building and diffing, and every bug it finds is a fix of its own, so
they are best done one at a time. Immich's end-to-end tests ran in December 2026 (below).

Three open-source SvelteKit apps, migrated to BraceML in a private fork to find bugs. Every bug
found becomes a fixture in `spec/fixtures/`. Each one is migrated on SvelteKit 2, then upgraded
to SvelteKit 3, the order real users will follow. This needs section 6 for Svelte first:
`braceml convert` reads plain HTML only. Check that each app is on Svelte 5 runes before
starting.

| app | licence | what it tests |
|---|---|---|
| svelte.dev (`sveltejs/svelte.dev`) | MIT | Medium size, current idioms (runes, snippets, `@render`). Its pages are prerendered, so the build before and after can be diffed. |
| Hugging Face chat-ui | Apache-2.0 | An app: forms with `use:enhance`, load functions, streaming, Markdown through `@html`, Tailwind. |
| Immich web (`web/` in `immich-app/immich`) | AGPL-3.0 | Hundreds of components and Playwright tests: the reliability of `braceml migrate` and the speed of `braceml check` on a large project. The fork stays private. |

Done when, per app: the build passes, the app's own tests pass, `braceml check` reports
nothing the original didn't, and for svelte.dev the prerendered HTML is the same as before,
whitespace aside.

### 24.5 Immich end-to-end results (December 2026)

Immich's Playwright suites for the web (`pnpm test:web` and `pnpm test:web:maintenance` in `e2e/`, 4 and 10 tests) ran against a
server built from the original commit (`00a031f`), once with the original web bundle and once with the migrated one
(`0d48c3c`): 4 of 4 and 10 of 10 passed on both. The server image was built once (32 minutes, of which the Rust part is a
third), with the web stage of `server/Dockerfile` replaced by a copy of the bundle built on the host, since the Docker build's
`pnpm install --frozen-lockfile` can't read the tarballs the trial installs BraceML from. The migrated run is the same image
with a different last layer (80 seconds). `e2e/test-assets` (a submodule of several GB) was not checked out; the web specs
upload nothing, so an empty `albums` folder satisfied the check in `utils.ts`. A first run of the migrated web failed 6 tests
with a 404 because it started before the server was healthy; the rerun on a fresh stack passed. The server-side specs
(`src/specs/server`, which need those assets) were not run: they don't touch the web.

## 25. React trial migrations

Two large React apps to build and test the React part of section 6 on, each migrated in a
private fork. Both apps use Vite, which the React
plugin needs. The versions and file counts are as of December 2026; the counts are `.tsx`
files without tests and stories. The converter is built and both apps were tried (25.4); what they
needed is in 25.1 and the fixes of 25.4.

### 25.1 Before the converter. Done

`braceml check` works in React projects (`tsc` on compiled copies), `braceml check --unused` reports
unused names counting what templates use, and `braceml copy-jsx` writes the compiled copies that
extractors can read. The project's own `tsc` and ESLint still can't see inside a template, so their
unused-name checks have to be off for those files (react.md). The problems as they were:

Three problems could stop a real project from using BraceML however accurate the conversion is:

- **Unused names.** `tsc` with `noUnusedLocals` and ESLint read the source, so they can't see
  the names a template uses and may report an import as unused (`docs/react.md`).
- **Type checking.** Template expressions aren't type-checked (`docs/react.md`), and
  `braceml check` has no React support, so a clean `tsc` run after migrating proves much less
  than before.
- **Translations.** Message extractors also read the source, where a template is only a string,
  so they miss every message in it, with no warning. Tested with `i18next-cli` 1.97.0 and
  `@formatjs/cli` 6.23.3 on a component in JSX and in BraceML: from BraceML each found only the
  message declared outside the template. With its default settings `i18next-cli extract` then
  **deleted the existing translations** of the missed keys from the locale files. Both found
  the same messages as in the JSX, and the translations stayed, when run on the output of
  `transformBraceML` (`@braceml/react/vite`), so extracting from compiled copies, as
  `braceml check` does for type-checking, would solve it.

### 25.2 The apps

| app | licence | size and stack | what it tests |
|---|---|---|---|
| Actual Budget (`actualbudget/actual`) | MIT | 1,063 files in `desktop-client` and `component-library`; React 19, Vite 8, Vitest, Playwright, i18next | Current versions, and BraceML's output going through the React Compiler. Do it first. |
| Saleor Dashboard (`saleor/saleor-dashboard`) | BSD-3-Clause | 1,626 files in `src`; React 18, Vite 7, Jest, Vitest, Playwright, react-intl | Scale, React 18, and many forms, tables and dialogs. |

Check before starting: that Actual's Playwright tests run without a separate backend, and
whether Saleor's end-to-end tests need a local Saleor server. Actual's saved screenshots may
not match on Windows, so take new ones before migrating.

### 25.3 Per app

1. Before migrating, record the type check, the tests, the build, the extracted messages and
   screenshots.
2. Convert a JSX tree only when it compiles back to equivalent JSX (the round trip of section
   6); leave any other tree and report why.
3. Run everything again and compare.
4. Report the share of JSX trees converted and the most common reasons for leaving one. Every
   bug found becomes a fixture in `spec/fixtures/`.

Done when, per app: the type check, the tests and the build pass as before, and the extracted
messages are the same.

### 25.4 Results (December 2026)

Tried on local clones, not forks: Actual v26.12.0 and Saleor Dashboard 3.23.47, on Windows with Node 24.

| | Actual Budget | Saleor Dashboard |
|---|---|---|
| JSX trees converted | 1766 of 1840 (96%), first try 1520 (83%); inside trees that stay JSX, 262 more pieces | 2798 of 2903 (96%), first try 2607 (90%); 320 more pieces |
| JSX elements still JSX | 600 of 10,904 (6%) | 840 of 16,470 (5%) |
| Type check | passes (see below) | passes (see below) |
| Tests, as before | 861 and 1875 (1 skipped) | 7204 (8 skipped), 47 snapshots |
| Build | passes | passes |
| Extracted messages | 3078 of 3079 the same, from `braceml copy-jsx`; the other is the same key with different whitespace (a `Trans` child that is an expression) | the same 5112, from `braceml copy-jsx` |
| Screenshots | Playwright suite: 204 passed, 12 skipped, none failed; 5 flaky ones passed on a retry, and all 5 are flaky on the original code too (below) | its own end-to-end suite against a local Saleor 3.23 in Docker: 16 passed, 1 failed, 10 skipped, the same 27 results on the original (`16d1cee`) and on the migrated code (`07271df`); the failure is the same on both (below) |
| `braceml check --unused` | 5 errors, all there before | 3 errors: 2 there before, 1 `React` import left unused |

Both meet "done when", with one change made in the clones: Saleor's Jest 27 needs the path
`<rootDir>/node_modules/@braceml/react/dist/jest.js`, as it ignores `exports` (react.md).

- **`each` and `braceml check`.** `each` first compiled to `Array.from(x ?? [], fn)`, from which TypeScript infers
  `unknown` for an `any` and rejects a union of arrays that `.map` accepts: 7 errors in the two apps, none in the
  project's own `tsc` run, which doesn't read templates. In React it is now `[...(x ?? [])].map(fn)`, which has no
  such error and still loops over iterables. Only an array-like that isn't iterable has to be `each { length: n }`.
- **Flaky Playwright tests.** `by date range` failed in two runs: it screenshots the filter popover after `blur()`,
  and which of the two date inputs shows the focus ring varies from run to run. The original build gave it as
  flaky in a rerun, and 8 reruns on the migrated build gave 3 flaky and 5 passes.
- **Saleor's own end-to-end suite.** `pnpm e2e` of Saleor Dashboard 3.23.47 (27 tests, a disposable Saleor 3.23 in Docker) was run
  on the original (`16d1cee`) and on the migrated code (`07271df`): 16 passed, 1 failed and 10 skipped on both. The failure is
  `Filtering the product picker by attribute keeps the voucher editor`, which waits for a `Color` option; the open attribute list shows
  none, on both builds, so it is not the migration. The 10 skipped are the feedback tests, which need PostHog settings. Three things on Windows
  with Node 26 had nothing to do with BraceML: the harness starts `pnpm` without a shell, Playwright's `trace: on` made every test
  time out (the run used `--trace off`), and a database restore took over 10 minutes until Postgres ran with `fsync=off`, the
  slow Docker disk being the cause. The first of these was patched in the clone (`shell: true`), for both runs.

Shipped after the first trial: `ReactElement<any, any>` as the type of the `braceml` tag (before it,
`ReactNode` gave 43 type errors in Actual and 129 in Saleor), `@braceml/react/jest` (a transform that
hands the compiled code to the project's own, such as `@swc/jest`), and, in `braceml migrate`, type
arguments, `@ts-expect-error` kept in a value, lint comments (`eslint-disable`, `oxlint-disable` and the like)
no longer keeping a tree as JSX, template literals as quoted text, and the JSX inside trees that stay JSX.

Fixed along the way, each with a test: `class` and `style` after a spread; a branch that is `''`; JSX with
a quote in an attribute; lost comments and `@ts-expect-error`; type arguments on a tag; a text that became
two React children, which renumbered the messages of react-i18next's `Trans`; `require` of
`@braceml/react`; `braceml check` in a monorepo and with `node_modules` paths; an `if` branch that is
one expression, which printed a Fragment and broke Radix's `asChild` in Saleor's tests; and `each`, which
`braceml check` could not type.

Why the 74 and 105 other trees stayed JSX, the first Actual and the second Saleor:

| reason | Actual | Saleor |
|---|---|---|
| `@ts-expect-error` or `@ts-ignore` with nothing to attach to | 10 | 8 |
| `.map` whose callback has statements other than `const` | 24 | 19 |
| A comment the template would lose | 9 | 5 |
| A helper called with a function, such as `renderCollection(…)` | 3 | 49 |
| A render prop with statements other than `const` | 4 | 8 |
| A quote in JSX in an attribute | 8 | 0 |
| Tags such as `animated.div`, `<style>` text, `//` comments inside expressions, and more | 16 | 16 |

A render prop is `snippet children(…)` in BraceML and the `const` lines are `@const`, which is
how most of the earlier 237 render props and 92 `.map` trees now convert.

Decided: `each` spreads; the trees with a lint comment convert (53 in Actual); and a converted piece has no
minimum size, although a quarter of them are one element that now takes three lines.

## 26. Keeping the audit's bugs from coming back

`docs/audit.md` found about forty bugs, and [audit-plan.md](audit-plan.md) fixed them. They came from five
causes: JavaScript scanning written five times, target printers that drifted apart, a server renderer that
trusted plain objects, error recovery and template regexes copied between packages, and CI that skipped
platforms and tests. The fixes close the bugs; this section is what stops the causes from producing new ones.

Checked against the repo on 2026-12-14, some of the first ideas were already in place, so they are not here:
`tests/targets.ts` already runs the real Svelte, Vue, Angular, Astro and esbuild compilers on every fixture;
`editors/tree-sitter-braceml/test/fixtures.mjs` already parses every fixture; `windows-latest` and Node 24 are in
`ci.yml`; the VS Code preview-host test already fails in CI instead of skipping; `tests/html-robustness.test.ts`
already covers `__proto__`, `valueOf` and `hasOwnProperty`. Each item below says what is still missing.

Order: 26.1 and 26.2 first (they need no dependency and would have found the most), then 26.3, 26.4 and 26.5.
26.6 to 26.10 are small and can go in any release. None of this changes the language or an API, so each is a
test, a CI change or a rule in AGENTS.md, and needs no changeset.

### 26.1 Truncation test for the parser and the language server. Done

The audit's first finding, an unclosed `/*` or `/-` crashing diagnostics, was a parser that threw while someone
was typing. Nothing in the tests cuts a template off in the middle.

A test takes every fixture in `spec/fixtures/`, cuts it at every offset (or every few, for the large ones) and
checks that:

- `parse(source, { errors: [] })` returns or throws only a `BraceMLError`;
- the language server's diagnostics for the same text never throw, and every range they return is inside the text;
- `format` of an input that parses with no errors is idempotent, and `shape()` (the formatter's own check that the
  AST is unchanged) passes.

No dependency: a loop over offsets, and a seeded random cut for the large files. This is what `fast-check` was
meant for (D3), without adding it. If a case needs shrinking later, that is the time to ask again.

Done when: the test passes on every fixture, and it fails when `parseBlockComment` is moved back outside
`recoverable()` (try it once, then revert).

Done in `packages/language-server/test/truncation.test.ts` (it needs `vscode-languageserver-textdocument`, which the root doesn't
have). The parse check is stricter than first written: with an `errors` list `parse` must return, because "throws only a
`BraceMLError`" also passed with `parseBlockComment` outside `recoverable()`. Every fixture is under a kilobyte, so each is cut at every offset.

### 26.2 One corpus of awkward JavaScript for every scanner. Done

The scanner is shared now (WP13), but the consumers still call it differently: the parser, `format`,
`classes`, `interpolation`, the React `interpolate`, and the language server's `navigation.ts` and `context.ts`.
Each of them has its own tests, written when its bug was found, and a new consumer would start from nothing.

Add `tests/js-corpus.ts`, a list of expressions, each with the position of every string, comment and bracket
it holds: an apostrophe in a `//` comment, a `}` in a string, a nested `` `${`}`}` ``, a regex that holds a quote,
a stray `)` and `]`, a line comment that ends the expression, CRLF. One test per consumer runs the whole list.
A fix for a new case then adds one line to the corpus and every consumer is tested at once.

Done when: each consumer named above runs the corpus. The cases of audit P0.2, P0.3, P0.5 and P1 (navigation)
are in it.

Done in `tests/js-corpus.ts` (the cases) and `tests/js-corpus.test.ts` (the consumers: `walkCode`, `skipBalanced`, the parser, `format`,
`classNames`, `splitInterpolation`, the React `interpolate`, and the language server's `matchingClose` and `contextAt`). It found
two copies of the scanning in `context.ts`, which read neither a regex literal nor a template literal inside a `${…}` hole; they now use
`skipBalanced` and `walkCode`.

### 26.3 The same data through every target. Done

`tests/targets.ts` checks that each target's output is accepted by its compiler. That finds syntax errors, but
not output that compiles and means something else. The Vue `each … else` over a `Set` (12.1) and the React
version (14.1) both compiled, and both were found by rendering them.

Render the fixtures that have data and compare. A fixture may hold `data.json`, and the test renders it with the
html target, `vue/server-renderer`, `react-dom/server` and Svelte's server output, parses each result with
parse5 (already a dependency of `@braceml/convert`) and compares the trees, whitespace and framework markers
aside. Angular and Astro are left out unless a server render turns out to be simple. Start with the fixtures
for `each`, `else`, `if`, `class` and `style` values, and spreads, where the targets differ most.

Differences that are on purpose go in a short list in the test, with the reason (for example `class` after a
spread in React, which is listed as open in `audit-plan.md`). Done when: at least ten fixtures have data, a deliberate change to
the Vue `each` printer makes the test fail, and the list of known differences is empty or explained.

Done in `tests/same-data.test.ts`, with 12 fixtures that have a `data.json` (a list of data objects, each rendered in turn; the new
ones are `render-if`, `render-attrs` and `render-each-else`). Pages are parsed with jsdom, not parse5, which the root can't import; comments
are dropped and whitespace collapsed, and classes are sorted, `class=""` is the same as no class and a style is `name:value`. Only Svelte, Vue and React are
rendered; Angular and Astro are left out, as planned. Changing the Vue `each` printer to `.slice(1)` makes three tests fail. The two
known differences are in the test: Vue merges a `class` from a `v-bind` object with the element's own, and React's spread takes `className`.
No bug was found.

### 26.4 A table of what each target supports, tested. Done

The audit found constructs that one target printed wrongly and another rejected: `class:is-active`,
`style:x|important`, `await`, `@const`. `docs/language.md` has prose for some of them and the roadmap has the
rest.

Write the table once, as a file in `tests/`, with a row per construct and a cell per target: `ok`, or `error`
with the message. A test compiles one snippet per cell. A cell may not be a third thing: a construct that
compiles is `ok` and is checked in 26.3, and one that doesn't gives a BraceML error, not a message from the
framework's own compiler. `docs/language.md` takes its table from the file (a script, as `agents:update` does),
so the docs and the code say the same.

Done when: every construct in section 4 of the language reference has a row, and a target that gets a new
error or stops reporting one fails the test until the row changes.

Done in `tests/support.ts` (37 rows, seven columns: `html` is `compileHtml`, `render` is `compileHtmlFunction`), `tests/support.test.ts`, and
`pnpm support:update`, which writes the table into section 5.7 of `docs/language.md`. The test also checks that every `4.n` heading of the
language reference has a row. Every error cell was a BraceML error already, so no message needed fixing. The first table was taken from what the
targets print and read through; each error is one the docs already describe.

### 26.5 Security tests and a threat model for the server renderer. Done

`tests/html-robustness.test.ts` covers prototype names. What the audit found beyond it was a path (symlink out
of the views folder), names given by an attacker (`{constructor}`), and the Express locals decision (D1).

- Extend the tests with a view folder that holds a symlink to outside, a `..` in a component name, an
  attribute name read from data (`{...o}` with `__proto__`), and a component that reads a global it was
  not given (D1 documents that it can).
- Add a "What the renderer trusts" section to `docs/server.md`: templates are trusted code (they run as
  JavaScript); data is not; every `{expr}` is escaped, `@html` is raw; component and view names are
  resolved inside the views folder after `realpathSync`; no URL scheme check (D2). A reader can then tell
  a bug from a decision.
- A rule for the code, in AGENTS.md: names from data are looked up with `Object.hasOwn`, never `in` or a
  plain `[]` on an object a user can fill.

Done when: each audit finding in P0.12 has a test that fails without its fix, and the section is in
`docs/server.md`.

Done: `tests/html-security.test.ts`, the section in `docs/server.md` and the rule in AGENTS.md. Most of P0.12 already had tests
(`tests/html-render.test.ts`, `html-robustness.test.ts`, `html-renderer.test.ts`, the Express test); the new file adds the spread's attribute names, inherited
keys, `renderFile` and links, component names with path pieces, what a component can read, and the D1 and D2 decisions. Removing the own-property check
or the attribute-name check of a spread in `render.ts` each makes one test fail.

### 26.6 The same fixtures with CRLF. Done

Most Windows bugs of the audit were CRLF or paths: the React Vite plugin's offsets, the `check` mirror, the
VS Code drive letter, `rmSync`. Windows CI finds the paths; for CRLF it only helps where a test happens to use it.

In `tests/fixtures.test.ts`, compile each `input.braceml` a second time with `\n` replaced by `\r\n` and compare
the result with the same `expected.<target>` file after the same replacement of line ends in the output. A
fixture that has a multi-line text, or a text that ends a line on purpose, may differ, and the test lists
those in one place. Source map columns are compared the same way in `tests/sourcemap.test.ts`.

Done when: every fixture runs in both forms, in Linux CI too, so a CRLF bug doesn't wait for the Windows job.

Done in `tests/fixtures.test.ts` (each expected output and each error, with CRLF input) and `tests/sourcemap.test.ts` (the column tests of
svelte, vue, angular, react and astro). Every fixture gives the same output and the same error with CRLF, so the list of differences,
`crlfDifferences`, is empty. No bug was found.

### 26.7 A skipped test in CI is a failure. Done

`describe.skipIf(!existsSync(bin))` in `packages/language-server/test/server.test.ts` (two places) skips
silently when the build is missing. The preview-host test already uses `!process.env.CI`. Do the same in those
two: in CI a missing build is an error. `tests/check-kit3.test.ts` skips only on a Node older than 22.17, which
Kit 3 doesn't support, and stays as it is.

Also keep `packages/*/test` and `scripts` in the root `tsconfig.json` `include` (WP24); `pnpm typecheck` in CI
covers it, so no new check is needed.

Done when: removing `pnpm build` from a local CI run fails those tests instead of skipping them.

Done: both use `!existsSync(bin) && !process.env.CI`. With the build hidden, `CI=1 pnpm vitest run packages/language-server/test/server.test.ts`
fails 3 tests, and without `CI` it skips them. The `include` of the root `tsconfig.json` already has `packages/*/test` and `scripts`. The only other skip,
`describe.skipIf(process.platform !== 'win32')` in `tests/vscode-forward.test.ts`, is for Windows paths, which can't run elsewhere, and stays.

### 26.8 One owner for each kind of scanning (a rule in AGENTS.md). Done

The first cause of the audit was the same job written five times. WP13 and WP15 made one scanner for JavaScript
and one for `<template lang="braceml">` blocks. AGENTS.md gets two lines so the next contributor, human or
AI, uses them:

- JavaScript in an expression (strings, comments, brackets, regexes) is read with `walkCode` and `skipBalanced`
  from `@braceml/core`; no new quote loop, no `indexOf('}')`.
- A `<template lang="braceml">` block, or a `braceml` tagged template, is found with `findTemplates`; no regex on
  `</template>` in a package.

Then a test that greps `packages/*/src` outside core for a regex that looks for `<template` and `lang=`, and
fails on a match. It is a few lines, with a list of allowed files, each with a reason.

Done when: the two rules are in AGENTS.md (and `pnpm agents:update` has copied what it should) and the grep test
passes on today's code.

Done: the rules are in AGENTS.md, above the part that `pnpm agents:update` writes, so it copies nothing. `tests/scanning-rules.test.ts` allows six files, each
with its reason: three that only test whether a file already has a block (`convert` twice, the Prettier plugin) and three that
skip a file with no `<template` before they call `findTemplates`. It also fails when an allowed file stops matching.

### 26.9 TextMate grammar against the fixtures. Done

Tree-sitter already parses every fixture (`test/fixtures.mjs`). The TextMate grammar has only the hand-written
cases of `tests/grammar.test.ts`, and the audit found it broken for `p 'Use { to open'`, backtick blocks and
`\`` in a JSX injection, none of which a fixture-wide check would have missed.

For each fixture, tokenize `input.braceml` with `vscode-textmate` and check three things that can be checked
without a reference: no line ends inside a string scope that started on an earlier line unless the text is
multi-line; the scope stack is empty at the end of the file; and every line that starts an element at column 0
starts with the same scope. A fixture that breaks one is a grammar bug or a fixture that needs a note.

Done when: the test runs over every fixture and the known exceptions, if any, are listed with a reason.

Done in `tests/grammar-fixtures.test.ts`, with no exceptions. The grammar hands JavaScript to VS Code's own grammar, and the stub in
`tests/grammar.test.ts` reads only `null`, so a `}` in a string of an `@preview` value looked like the end of it: the check needs a stand-in that reads
strings and comments, which the new test has. Without it the `preview-block` fixture showed the grammar still inside an expression at the end of the file.
The checks find no grammar bug. Removing the end-of-line stop from the grammar's seven `|$` rules makes five tests fail. The third check uses the parser to
find the elements that start a line, then compares the scope of their first token for each kind (tag, component, class, id).

### 26.10 How an audit is run. Done

The audit's weak spots were its method, not only its code. Part of it ran on smaller models, and the plan found
that some claims did not hold: Angular's `attr.aria-label="{{ }}"` is valid, the React `interpolate()` and html
`@const` problems did not reproduce, the `.gitignore` files were not needed, and the Windows `check.test.ts`
failures did not happen here. Checking them took longer than some of the fixes.

For the next one, in a short "Running an audit" section of `docs/audit-plan.md` (or AGENTS.md):

- A finding has a minimal reproducing template or call and the output it gets. No snippet, no finding.
- A claim about a target is checked with that target's own compiler before it is written down, as section 9 does and as the
  Angular case shows.
- A finding that doesn't reproduce stays in the report as "not reproduced", with its snippet, and becomes a
  regression test, as the plan did. It is the cheapest test there is.
- The report keeps the commit it was run against, and the plan says which findings were re-run.
- Claims about a machine (Windows failures, flaky tests) say which machine and how often.

Done when: the section exists and the next audit's report follows it.

The section is "Running an audit" in `docs/audit-plan.md`. The second half of "done when" waits for the next audit.

### 27 An ESLint processor for BraceML blocks. Done 2026-12-19

`eslint-plugin-svelte` can't read `<template lang="braceml">` (section 24.5, chat-ui trial: `svelte/valid-compile` in 138
files and 1381 unused-variable reports). `@braceml/svelte/eslint` lints the compiled copy (`compileSvelteFile`) and maps the messages back with the
segments of the compile, as `braceml check` does. A syntax error is the rule `braceml/syntax`; fixes are dropped. Tested
with the processor's functions in `packages/svelte/test/eslint.test.ts`; no run with the real `eslint-plugin-svelte` yet.

### 28 Bugs from the Vue and Angular trials. Not started

Found while porting Vikunja (Vue, 255 SFCs) with the local build 0.7.0. The full log, with the repro of each, is
`BUGS-vue-angular.md` in the re-runes trials folder (`D:\work\re-runes-trials`). Each fix gets a fixture.

- **28.1 `braceml migrate` of the published CLI reads Svelte projects only (bug).** `@braceml/cli@0.7.0` stops with "No
  Svelte project … found", so the Vue and Angular migrators, which the local build has, are not published, and
  `docs/vue.md` and `docs/language.md` promise what the published CLI does not do. Known for React since the NextChat
  trial. Fix: publish a release that has them. Repro: `pnpm dlx @braceml/cli@0.7.0 migrate src --dry-run` in a Vue project.
- **28.2 `migrate` joins a multi-line arrow-function body onto one line (bug).** An `@click` handler of two statements on
  separate lines with no `;` (`LinkSharing.vue`) became `() => { linkIdToDelete = s.id showDeleteModal = true }`, and
  `vite build` failed with "Missing semicolon" and no file name. The round-trip check compares templates "ignoring layout
  whitespace", so it cannot see that a newline was a statement separator. Fix: keep the newlines inside expressions, or add `;`
  where a newline separated statements, and make the check parse the expression. Also: the Vue build error names no `.vue`
  file; see whether `braceml check` can.
- **28.3 28 of 255 SFCs fail the round-trip check (to investigate).** "The BraceML does not compile back to the same
  template": each may be a limit of the Vue target or a converter bug, and none has been looked at. The list is in
  `vikunja-braceml-local-dry.log` in the trials folder. The other skips there are limits: 26 multi-line expressions with
  a string or a comment, 15 `<slot>` fallbacks or unsupported slots, 4 `<component :is>`, 4 snippets not directly under a
  component, 3 `v-else` after a non-`v-if`, 2 `<transition>`, and slot names such as `page-link` that cannot be snippet
  names. 157 files converted and 98 left as they were.
- **28.4 `braceml check` leaves `.braceml-check/` where test runners find it (minor).** `vitest run src/stores` without
  `--dir ./src` also ran `.braceml-check/src/stores/*.test.ts` and reported 7 failing files. The folder has its own
  `.gitignore`, but runners and linters still read it. Fix: `check` cleans up after itself, or the docs say how to exclude
  the folder in `vitest.config`.

### 29 What `migrate` still leaves, and which model fixes it. Done 2026-12-19 (385 files left as they were, now 165; see "After 29" below)

Measured on 2026-12-18 with the local build (0.8.1, commit `fbd817e`): `braceml migrate --dry-run` on the twelve trial
packages. The React ones were run from their commit before the migration, because a file that was converted in part
counts as "BraceML already" in a second run. The logs are in `dry-2026-12-18` in the trials' logs folder
(`D:\work\braceml-trials\logs`), with `classify.cjs`, which sorts the React leftovers by the shape of the code.

| Framework | Trials | Left as they were |
|---|---|---|
| React | Actual, Saleor, NextChat | 184 trees, in about 2,600 converted files |
| Angular | Super Productivity, Zitadel | 108 of 454 templates |
| Vue | Vikunja | 70 of 239 files with a template |
| Svelte | Immich, chat-ui, svelte.dev | 23 of about 612 files |

That is 385 in all. A file names only its first refusal, so a fixed file may show a second one. The "fixes" columns
below are estimates from reading the leftovers and the converter: nothing is implemented. Since 28.3 was written, the
28 round-trip failures of Vikunja are gone, and so is Svelte's `{const x = $derived(…)}` (Immich: 53 left, now 9).

Each step names the model and the effort that does it, and runs on an agent with those. The steps run one after
another. Each fix starts with a fixture or a test that fails.

#### 29.1 Converter only (about 185)

No syntax changes.

| Step | Case | Left | Fixes | Implement | Review |
|---|---|---|---|---|---|
| 1 | The report groups the leftovers by reason, with counts (`packages/cli/src/migrate.ts`) | 0 | 0 | Sonnet, low | none |
| 2 | An expression over several lines with a string or a comment (Vue, Angular) | 88 | ~85 | Sonnet, high | Opus, medium |
| 3 | An unknown lower-case element: Angular selectors with no dash, a Vue component written in lower case | 25 | 25 | Sonnet, medium | none |
| 4 | Angular `@if ({…}; as x)`, `let last = $last`, `{metric}` | 13 | 13 | Sonnet, medium | none |
| 5 | React `animated.div`; a quote in the text of JSX in an attribute | 21 | 21 | Sonnet, medium | none |
| 6 | A React `.map` that returns a condition, or has an `if (…) return null` guard | 19 | 19 | Sonnet, high | Opus, medium |
| 7 | React comments, and strings over several lines | 21 | ~13 | Sonnet, medium | none |
| 8 | Vue `v-else-if` order, `v-for` with `v-if`; small Svelte and React cases | 19 | ~10 | Sonnet, medium | none |

- Step 1 is first, so that every later check is one command.
- Step 2 (done): the plan was to keep the lines in `attr={…}` and in `if` and `each` heads. It joins them everywhere
  instead, when `walkCode` shows that no line break is inside a string or a template literal and there is no `//`
  comment (`oneLine` in `packages/convert/src/shared.ts`): the joined expression is the same JavaScript, and the round
  trip is exact. The cost is long lines, for example a `style={{…}}` of 200 characters, which the formatter can
  break. A `//` comment, a block comment over lines and a line break between statements stay refused. The Opus review
  found that a line ending in `count++` was joined with the next statement and the check did not see it (28.2 again);
  fixed with a test.
- Step 3: `--allow-unknown-tags` for `migrate` and `build` (B7 in `BUGS-vue-angular.md`), or the selectors read from the
  project's components. In Vue, the name the component is imported by.
- Step 4: `if ({ a: b }); as x {` and `@const last = $last` compile today, so only the converter changes.
- Step 5: `const AnimatedDiv = animated.div` at module level; the quote as `&quot;` or `&apos;`.
- Step 6 (done, but 3 trees instead of the 19 estimated): `each` with an `if` inside. The key on each branch and the "0
  renders" change make a wrong conversion easy to miss, hence the review. It found two real problems, both shown by
  rendering: the key was read for items that render nothing (`if (!x) return null; … key={x.id}` threw for a null
  item), and `each … { if … }` prints a Fragment around the element, which a component that reads its children
  (MUI `Select`, `Tabs`) sees instead of the element. So the key must be safe to read first, and the `.map` converts
  only inside a lower-case element. In the trials that left 3 trees freed (Actual 2, Saleor 1) of 13: the other 10
  sit in a component. A looser rule, for components known not to read their children, would free about 10 more.
- Step 4 (done): the Angular `@if` object literal, `let last = $last` (as an `@const`), also `$first`, `$even`, `$odd`
  and `$count`.
- Step 7 (done): React comments in more places, and a line break inside the `${…}` of a template literal. 20 trees
  freed. Left: `<style>` with expression children, and NextChat `chat.tsx:1785`.
- Step 8 (done): Vue comment between `v-if` branches, `v-for` with `v-if`, Angular `track` of the index alias, an empty
  `class=""`, `<svelte:options>` (Vue, Angular, Svelte); on the React side a `<Fragment key="a">` with a string key
  and a component named `_Chat` (bound to `const Chat = _Chat;`). An empty fragment and a list item without a key stay
  JSX on purpose: `null` is not the same element as `<></>`, and a made-up key changes the code. Actual's
  `AccountAutocomplete` converts its Fragment but stops on the next refusal (a keyed Fragment with one child in a
  `.map`).

#### 29.2 Language or target additions (about 65)

Each needs agreement before it starts. Steps 9 and 11 change the syntax, or the output of templates people already
have, so Opus plans them first.

| Step | Case | Fixes | Plan | Implement | Review |
|---|---|---|---|---|---|
| 9 | Vue slots: fallback content (8), slot props with other names (14), slot names with a dash (5), conditional or nested slot templates (6) | 33 | Opus, high | Sonnet, high | Opus, high |
| 10 | `// @ts-expect-error` kept by the React target, above the next node of the compiled copy | 18 | Opus, medium | Sonnet, high | Opus, medium |
| 11 | A block prints children written on one line with no space between them, as an element does | 9 | Opus, high | Sonnet, high | Opus, high |
| 12 | Vue `component is={x}` passed through | 4 | none | Sonnet, medium | none |

Step 9 (done, converter only, no syntax change): an Opus plan rejected `name: alias` because it collides with
TypeScript parameter types (`snippet row(item: Item)` already works), and a kebab name cannot become camelCase
(Vue does not camelize slot names). Instead a slot that `snippet` and `@render` can't write is passed through as
Vue's own `slot` and `template #x="…"` elements, which the Vue target prints as written. Vikunja went from 40 to 74
files converted (46 to 12 left; 77 and 9 with `--allow-unknown-tags`), none lost, 34 freed against the 33
estimated. The review found that a slot template with `v-if` and a comment between the branches (or `key`, or
`v-for`) printed a `<template v-if>` around the slot template, which Vue refuses to compile, and the round-trip
check called it the same: those are refused now, and `sameVueMarkup` sees the wrapper. Open, from that review and
older than it: the snippet path prints the text inside `<template #x>` on its own line, so
`<Comp><template #x>a <b>b</b> c</template></Comp>` loses the spaces at the edges of the text, and `sameVueMarkup`
trims the fragment edges, so it does not see it (see 29.4).

Step 10 (done): the React target keeps a `// @ts-expect-error` or `@ts-ignore` written in a `tag(` … `)` group, on its
own line above the attribute after it, with each attribute of that element on a line of its own and a text child on
the line below. `migrate` converts a tree with such a directive when it covers the same code in the compiled copy
(`directiveTargets` in `react-same.ts` compares what starts on the covered line), and refuses it otherwise. 12 of the 18
trees convert (Actual 10 to 4, Saleor 8 to 2). The Opus review found two ways a directive covered more code in the
copy than in the original, both silent for `@ts-ignore`: a child printed on the covered line, and a template literal
over lines joined onto it. Both are fixed and tested with real `tsc`.

Step 11 (done): a block body whose children mix text with other nodes prints on one line, in every markup target, as
an element's children do. Core `MarkupContext.printBody`, used by the Svelte, Vue, Angular and html-render block
printers; the Svelte converter reads a mixed block body like an element's children; the Vue converter refuses only
the template root. chat-ui 6 to 3 left, repl 2 to 1, Vikunja 7 to 5 (6 of the estimated 9 freed); Immich's 3 spacing
files stay refused (two elements with no space and no text, a different case). This changes the output of templates
people already have: the whole body, nested elements included, loses the space that line breaks gave it. By each
framework's own compiler 505 Svelte, 168 of 169 Vue and 345 of 346 Angular migrated templates keep their page; two
change (Vikunja `LinkSharing.vue`, a space before `&nbsp;`; Super Productivity `onboarding-hint`, a space around `·`).
The Opus review also found that Vue and Angular lost the edge spaces of a nested block body and the round-trip check
called it the same: `sameVueMarkup` and `sameAngularMarkup` now keep a block body's edge spaces in a line with text,
and the converters write them. A no-break space is no longer taken for whitespace in the three checks.

Step 12 (done): `<component :is="x">` becomes `component is={x}`; the Vue target already knew `component`.

#### 29.3 What stays (about 135)

- **React logic inside the tree, about 111.** Calls with JSX in their arguments (52), `.map` with a `switch` or other
  statements (26), render props with side effects (12) and others (21). A tagged template can't hold another backtick
  template, so a callback that returns markup can't be in one. The JSX inside is converted already; the tree around
  it stays JSX and works. About 38 of the 52 calls could be converted by moving the callback to a `const` above the
  `return`. Not planned: it invents names and moves code away from its use. If wanted: Opus, high, for the plan and
  Sonnet, high, for the work.
- **The same attribute twice in Angular, 9.** An error in the source. Fix it by hand, then migrate.
- **Svelte, 12.** `{const}` without `$derived` is computed once and `@const` is not (4), `<enhanced:img>` is read by
  another tool before BraceML runs (4), and text in `pre` and `textarea` would lose its whitespace (4).
- **About 3 expressions over several lines** with a `//` comment or a template literal over lines in a place that is
  one line.

#### 29.4 Open, found on the way

- Vue snippet path: `<Comp><template #x>a <b>b</b> c</template></Comp>` loses the spaces at the edges of the text,
  and `sameVueMarkup` does not see it (it trims the fragment edges). Older than 29.
- The same gap for the edges of an element's children in Vue and Angular: `<span> · </span>` becomes `span '·'`, while
  both frameworks keep a space there.
- Svelte drops the space at the end of a block body (`{#if i<n}, {/if}` prints `,`), unlike html, Vue and React. Listed
  as a known difference in `same-data.test.ts`.
- A keyed Fragment with one child in a `.map` stays JSX (`each` prints no Fragment around one node).
- The step 6 rule could be looser for components known not to read their children (about 10 more trees).

#### After 29 (2026-12-19, dry runs of the same twelve packages)

| Framework | Before | After | What is left |
|---|---|---|---|
| React (Actual web 72, Saleor 105, NextChat 5, Actual lib 2) | 184 | 128 | calls with JSX in arguments, `.map` with statements, render props (29.3), 6 `@ts-expect-error` trees, `<style>` with expressions (4), JSX inside a string (6), `.map` without a key (4) |
| Angular (Super Productivity, Zitadel) | 108 | 15 | 11 duplicate attributes in the source, `qrcode`, a few others |
| Vue (Vikunja) | 70 | 5 | 3 unknown elements (`draggable`, `reminders`), 2 multi-line statements |
| Svelte (Immich, chat-ui, svelte.dev app, repl, site-kit) | 23 | 17 | Immich spacing (3), `pre` (4), `<enhanced:img>` (3), lower-case components, `{const}` |
| All | 385 | 165 | |

No dry run shows "does not compile back". The 165 are mostly 29.3: the React ones are code the template can't hold.
The plan estimated 250 freed (185 + 65); 220 are. Step 6 freed 3 of the 19 estimated (a safe rule), step 11 freed 6 of
9, step 9 34 of 33, step 10 12 of 18.

Done when: the dry runs show what 29.3 lists, or each difference has a reason here. Met on 2026-12-19.

### 30 What an AI agent sees when it gets BraceML wrong. Done 2026-12-19

Measured on 2026-12-19 with the local build (0.8.1, commit `82d7aa8`): 37 templates written with the habits of Pug,
Svelte, JSX and Angular, compiled with `braceml <file> -t svelte`. The cases are guesses at likely mistakes, not counts
from a model (step 8 measures that). 20 gave an error, 9 are valid BraceML, 1 passes through (`className={cls}`), and 7
compiled without a message into the wrong output:

| Written | Output |
|---|---|
| `p Hello world` | `<p Hello world></p>` |
| `p 'Hi ${name}'` | `<p>Hi ${name}</p>` |
| `a(href="/", title="x") 'Home'` | `<a href="/" , title="x">` |
| `.w-1.5 'x'` | `class="w-1 5"` |
| `p '{body \| truncate(10)}'` | passed on as a bitwise OR |
| `each item in items { }` | `{#each item in items}` |
| `a href=/ title=My page 'x'` | `title="My" page` |

The editor has two things the CLI lacks, and an agent uses the CLI: the warnings (`lint` in
`packages/language-server/src/diagnostics.ts`, which has the `.w-1.5` one) and every error of a file (the `errors`
option of `parse`; the CLI prints the first). Several errors also name the wrong fix: `img {src}` says to quote it,
`input (` says "Unknown element 'type'", and an apostrophe gives a different error for each word (`'It's fine'` is
"Unterminated string" at the last quote, because `s` is an element; `'Don't'` is "Unknown element 't'").

Each step names the model and the effort that does it, and runs on an agent with those. The steps run one after
another. Each fix starts with a test that fails. Every step adds its CHANGELOG line and changeset.

| Step | What | Implement | Review |
|---|---|---|---|
| 1 | `lint` and `diagnose` in `@braceml/core`, with four new warnings; the CLI and the Vite plugins print them | Sonnet, high | Opus, medium |
| 2 | Every error of a file in one run | Sonnet, medium | none |
| 3 | Four inputs that are never right become errors | Sonnet, high | Opus, medium |
| 4 | Hints that name the right fix (messages only) | Sonnet, medium | none |
| 5 | llms.txt: apostrophes and double-quoted text | Haiku, low | none |
| 6 | `braceml lint`: syntax only, `--json`, stdin | Sonnet, medium | Opus, low |
| 7 | `agents --target`, the reference in every package, a hint for `CLAUDE.md` | Sonnet, medium (7.2: Haiku, low) | none |
| 8 | An optional eval: a model writes templates with llms.txt only (`pnpm eval:agent`, costs API tokens) | Sonnet, high | none |

- Step 1: `lint(ast, source, { target })` moves from the language server to `packages/core/src/lint.ts`. A new
  `diagnose(source, { print, target, allowUnknownTags, filename })` in core parses with `errors`, calls `print(ast)` to
  get the printer's error, then lints; the language server's `diagnose` (diagnostics.ts:46) becomes a call to it and
  keeps only its switch from target to printer. Both are new public API of core. New warnings:
  - a valueless attribute that starts with an upper-case letter on a lower-case element (`p Hello world`): "Text must
    be quoted";
  - a valueless attribute right after an unquoted value, unless it is an HTML boolean attribute (`title=My page`);
  - a single `|` before a name in a `{…}` expression, found with `walkCode`, not on the angular target: "A filter is
    written `body -> truncate(10)`";
  - `className` or `htmlFor` on a lower-case element, on every target but react.

  Not warned: `'${x}'` in quoted text, because `'${price}'` is a price with a dollar sign (llms.txt covers the habit),
  and lower-case bare words (`p hello world`), which can't be told from `input disabled required` or Angular's
  `button mat-button`. Printed, with file, line, column and code frame, by `braceml <file>`, `build` and `check` on
  stderr (the exit code stays 0) and by the svelte, vue, react and astro plugins (`this.warn` where the plugin has it,
  `console.warn` in Svelte's preprocessor). Done when: each warning has a test with the nearest valid input beside it;
  `spec/fixtures`, `examples/` and the migrated trials in `D:\work\braceml-trials` give no warning, or each one is a
  real mistake listed here; the language server's tests pass unchanged. The review looks for false positives and at the
  API.
- Step 2: `compile`, `build` and `fmt` in `packages/cli/src/index.ts` print every error `diagnose` returns, each with
  its frame, 20 at most and then "N more". A plugin still throws the first error (Vite's overlay shows one) with the
  others added as `line:col message` lines. The printer stops at its first error, so those still come one at a time.
  Test: a file with `p {a}` and `img {src}` prints both.
- Step 3: these compile or mislead today, so the release is a minor one (0.9.0) with a Changed entry:
  - a text closed by `'` or `"` with a letter or digit right after the quote (`'It's fine'`), in `parseText`
    (parser.ts:700): "A ' inside '…' text ends it. Write \' or use a backtick or double-quoted text";
  - an `each` head with no `as` that reads `name in x` or `name of x`: "Write `each items as item`";
  - an attribute name that is a comma, or starts or ends with one, in a group: "Attributes are separated by spaces";
  - `tag (` with a space, where the name is a lone `(` at the end of the line: "No space before '('".

  Done when: a test per case in `tests/parser.test.ts`, no fixture output changes, and the migrated trials compile as
  before. The review looks for valid input that is now an error.
- Step 4: no input changes between valid and invalid. The language server's code actions (`actions.ts`) match some
  messages, so a message they match keeps its start.

  | Input | Today | Add |
  |---|---|---|
  | `<div>` at the start of a node | Unexpected character '<' | no angle-bracket tags: `div.a 'hi'`; `braceml convert` for HTML |
  | `<!-- … -->`, `{/* … */}` | Unexpected character | a comment is `/* … */` or `//` |
  | `{#if x}`, `{:else}`, `{/if}`, `{@render f()}` | Unexpected '{'. Text … must be quoted | the BraceML form of that keyword: `if x { }`, `@render f()` |
  | `for`, `foreach`, `elif`, `elseif`, `render` as a tag | Unknown element …, quote it | `each items as item`, `else if`, `@render` |
  | `img {src}` (a void element) | Unknown element 'src' | the message of `checkAttributeShorthand`, which returns early here (parser.ts:1296) |
  | `p 'Total: ' + total` | Unexpected character '+' | `'Total: {total}'` |
  | `p= name` | Unexpected character '=' in element head | `p '{name}'` |
  | `input ' Name'` | `<input>` is a void element … (printer.ts:213, html render.ts:816, react print.ts:900) | text after it goes on its own line |

  `{children}` keeps its hint: on React `'{children}'` is the right fix. Done when: a test per row.
- Step 5, after step 3 so that the message and the reference agree: rule 4 of `docs/llms.txt` says that double-quoted
  text works (`p "It's here"`), and "Common mistakes" gets "An apostrophe in '…' text (`p 'It's'`). Write `p "It's"`, a
  backtick text or `\'`." The same in docs/language.md, which names double-quoted text only in passing (line 732).
  Then `pnpm agents:update`.
- Step 6: `braceml lint [files or folders]` runs `diagnose` and no type checker, so it needs no project. The target
  comes from the file (`.svelte`, `.vue`, `.astro`, `.jsx` and `.tsx` through `findTemplates`; `x.component.braceml` is
  angular; any other `.braceml` as the language server reads it), and `-t` overrides it. `-` reads stdin, also for
  `braceml - -t svelte`. `--json` prints `[{ file, line, column, endLine, endColumn, severity, message }]` and nothing
  else. Exit code 1 on an error, 0 on warnings alone, 1 with `--fail-on-warnings`. llms.txt gets the line that makes
  it useful: "After writing a template, run `braceml lint <file>`." Tests in `tests/cli.test.ts`. The review looks at
  the JSON shape and the exit codes, which scripts will depend on.
- Step 7:
  - 7.1 `braceml agents --target <name>`, repeatable: the rules, the table and the common mistakes stay, and of the
    `## In a …` and `## On a server` sections only the named ones. Without the flag the targets come from the
    project's `package.json` (`@braceml/svelte` is svelte; `@braceml/html`, `express` and `eleventy` are the server);
    none found means all, as today. A test fails when a `## ` heading of llms.txt is neither shared nor mapped to a
    target.
  - 7.2 `llms.txt` in the `files` of every published package, copied at build as the CLI's is, and one line in each
    package README. Mechanical: Haiku, low.
  - 7.3 `braceml agents` prints one line when a `CLAUDE.md` exists without `@AGENTS.md`. It does not edit that file.
- Step 8, optional (agreed): `scripts/eval-agent.ts`, with its 30 tasks for each of the six targets in
  `scripts/eval-agent-tasks.json` ("a login form", "a table with sorting"). It is not part of `pnpm test` or CI. It
  calls the Anthropic API, so it needs `ANTHROPIC_API_KEY` and **costs API tokens**: the target's part of the reference
  is about 2,000 tokens of input for each call, a full run is 180 calls (about 400,000 tokens in and 40,000 out;
  prompt caching of the reference lowers the cost), and the report ends with the tokens used. For each task the model gets the reference of that target (`filterReference`) and the task,
  nothing else, and answers with the template alone; the answer is written to `<out>/answers/`, goes through the built
  `braceml lint --json -t <target>`, and the report counts each message with quoted names replaced by `X`.

  ```
  pnpm --filter @braceml/cli build          # the eval runs the built CLI
  pnpm eval:agent --dry-run                 # prints the prompts, calls nothing, needs no key
  pnpm eval:agent --limit 3 --target svelte # a cheap first run: 3 tasks
  pnpm eval:agent                           # everything; options: --model <id> (default claude-sonnet-5-5),
                                            # --target <name> (repeatable), --limit <n> per target,
                                            # --concurrency <n> (default 4), --out <dir> (default .braceml/eval)
  ```

  `report.md` and `report.json` in `--out` have the pass rate of each target (no error), the 20 most frequent messages
  with the number of times and answers and one example answer each, and the tokens used; `report.json` also has every
  answer and message. It replaces the guesses above with counts, says which hint to write next, and is run again after a
  change to llms.txt. The pure parts (`buildPrompt`, `normaliseMessage`, `summarise`) and the whole pipeline with a fake
  model are tested in `tests/eval-agent.test.ts`, with no network.

To decide before the first step: whether step 3 may make those four inputs errors; the list of warnings in step 1; the
name `lint` (the other choice is `check --syntax`); step 8 is wanted, as an optional script.

### Still open from the audit

The items of the earlier audits are done (see [audit-plan.md](audit-plan.md)). What is open is listed in
[audit-2026-12-18-plan.md](audit-2026-12-18-plan.md): the trials of section 25 (24.5), the Saleor screenshots, and the
fixes of the third audit.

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
7. 7 and 4.2 (done).
8. 10, 4.4 and 4.5 (done).
9. 11.1, then 11.2 (done).
10. The bugs first: 12.1 and 14.1 (`each` over iterables, done), then 15.1, 14.3, 13.2 and 15.4,
    which are small. 13.1 (`@defer`), 12.2, 15.2 and 15.3 change the language or an API, so
    they need agreement first. 14.2 is a warning only.
11. 6 (migrating a project) next, before 16 and 17: it is the biggest barrier to adoption,
    while previews and props help people who already use BraceML.
12. 18.3 and 19, which change no syntax; then 18.1 inline (agreed), and
    18.1 blocks after it has been used.
13. 8, with tree-sitter first: outside VS Code every example is plain text today.
14. 16.1, then 16.2. 17 with 15.3, after the syntax is agreed; then 16.3, if the data files
    leave a need for it.
15. 20, then 21.
16. 22, which is small and agreed; it can go into any minor release.
17. 23 (done).
18. 24.1–24.3 together (done), so that a release could say it supports SvelteKit 3.
    24.4 after them. 24.5 after 6 for Svelte, one app at a time, svelte.dev first.
19. 25.1 before the React converter of section 6; then 25.2, one app at a time, Actual Budget
    first.
20. 26.1 and 26.2, then 26.3 to 26.5; 26.6 to 26.10 in any release. They change no language or API. (done, except that the next audit has to follow 26.10)
21. The third audit's fixes, then the trials: audit-2026-12-18-plan.md, in the order of its Order section.
22. 28.2 first (it breaks a build and the check cannot see it), then 28.1 with the next release, 28.3 (look at each
    of the 28 files), and 28.4 in any release.
23. 29.1 in the order of its steps: step 1 makes every later check one command, and step 2 is the largest group. Then
    29.2, one step at a time, each after it is agreed.
24. 30 in the order of its steps, after its four decisions: step 1 first (2 and 6 use its `diagnose`), 3 before 5,
    and 8 only if it is agreed.
