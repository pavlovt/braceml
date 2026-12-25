# The BraceML language

BraceML is a brace-based template language. You write elements the way you write SCSS
rules: `{ }` wraps an element's children. It compiles to plain HTML, Svelte 5, React,
Angular, Vue and Astro.

This page teaches the language first and then gives the full reference. For framework
setup, see the [Svelte](svelte.md), [React](react.md), [Angular](angular.md),
[Vue](vue.md) and [Astro](astro.md) guides. To render pages on a server with Express, NestJS, Hono or Eleventy,
see the [server guide](server.md).

**Version:** 0.1 (draft)

- [Quick start](#quick-start)
- [Concepts](#concepts)
- [Cookbook](#cookbook)
- [Common mistakes](#common-mistakes)
- [Tools](#tools)
- [Related projects](#related-projects)
- [Reference](#reference)

## Quick start

Install the command-line compiler, or run it with `npx`, and create `page.braceml`:

```svelte braceml
main.page {
  h1 'Hello'
  p 'Templates without closing tags.'
  a.button href="/docs" 'Read more'
}
```

Compile it:

```sh
npx @braceml/cli page.braceml
```

```html
<main class="page">
  <h1>Hello</h1>
  <p>Templates without closing tags.</p>
  <a class="button" href="/docs">Read more</a>
</main>
```

To use BraceML in an app, follow the [Svelte](svelte.md), [React](react.md),
[Angular](angular.md), [Vue](vue.md) or [Astro](astro.md) guide. For server-rendered pages, follow the
[server guide](server.md).

## Concepts

### Elements

An element is a CSS-style selector, then attributes, then a body:

```svelte braceml
input#email.field type=email required
button.primary type=submit 'Save'
```

The tag defaults to `div`, so `.row` is `<div class="row">`. A tag that starts with an
upper-case letter is a component.

### Four kinds of body

An element has one body at most:

```svelte braceml
div { p 'Children go in braces' }    // any number of children
label 'One text child'               // quoted text
li > a href=/ 'One element child'    // a chain
input type=text                      // no body
```

Chains can nest, which is useful for wrappers: `ul > li > a href=/ 'Home'`.

### Text is always quoted

Quotes are how BraceML tells text from elements, so it never has to guess. Expressions in
text go inside the quotes:

```svelte braceml
p 'Hello {user.name}'
```

Text is printed as written, so it can hold entities and inline markup:

```svelte braceml
p 'Hello <strong>{name}</strong>,&nbsp;welcome.'
```

### Braces mean one thing

A `{` opens an expression only right after `=` or `...`. Anywhere else it opens children.
The two Svelte forms `{...props}` and `{@attach fn}` are the exceptions, because a children
block can't start with `...` or `@attach`. Inside `tag(` … `)`, where a `{` can't open
children, `{src}` is Svelte's shorthand for `src={src}`.

```svelte braceml
button onclick={save} { 'Save' }
//             ^ expression  ^ children
```

### Newlines end a head

Whitespace doesn't matter between nodes, and indentation has no meaning. The one exception
is a newline in an element head, which ends the head. To spread attributes over several
lines, put parentheses straight after the selector, with no space:

```svelte braceml
input.field(
  type=email
  placeholder="Enter email"
  required
)
```

### Blocks

Control flow uses keywords followed by braces:

```svelte braceml
if loading {
  Spinner
} else if error {
  p.error '{error.message}'
} else {
  each users as user (user.id) {
    UserCard user={user}
  } else {
    p 'No users'
  }
}
```

The expressions are JavaScript. Plain `compileHtml` has no expressions, so blocks work in
the `svelte`, `react`, `angular` and `vue` targets and in the html target's render functions
(section 5.1).

## Cookbook

### Links in a list

```svelte braceml
nav > ul {
  each links as link (link.href) {
    li > a href={link.href} class:active={link.href === path} '{link.label}'
  }
}
```

### A form field

```svelte braceml
label.field {
  span 'Email'
  input type=email name=email required
}
```

### Text next to an element

Text on the same line as an element is that element's body, so give sibling text its own
line:

```svelte braceml
label {
  input type=checkbox
  ' Remember me'
}
```

The output has exactly the spaces inside the quotes. When the children of an element, or of
a block such as `if` or `each`, mix text with other nodes, every target prints them on one
line (the block's own tags stay on their own lines), so this sentence gets no space before
the period:

```svelte braceml
p {
  'No closing tags, and '
  strong 'text is always quoted'
  '.'
}
```

```html
<p>No closing tags, and <strong>text is always quoted</strong>.</p>
```

The same children fit on one line, which suits a sentence with a few elements in it. The
formatter keeps a block that you wrote on one line, when it holds only texts and elements
that print on one line and fits within 100 characters:

```svelte braceml
p { 'No closing tags, and ' strong 'text is always quoted' '.' }
```

A block body works the same way. This prints `Signed in as <strong>Ann</strong>.` on one
line, with no space before the period:

```svelte braceml
if signedIn {
  'Signed in as '
  strong '{user}'
  '.'
}
```

```svelte
{#if signedIn}
  Signed in as <strong>{user}</strong>.
{/if}
```

The whole body goes on that one line, nested elements and blocks included, as it does inside such an
element. So `if a { 'x' div { b '1' i '2' } }` prints `x<div><b>1</b><i>2</i></div>`: the `div`, which
has only elements in it, no longer gets the space that line breaks gave it in Svelte and the html target
(Vue and Angular already dropped it). A body with no text keeps one node per line. A file written
before this, with a text right against an element in a block body, may print one space less.

### Tailwind

Tailwind scans source files for class names, and it reads only the last class of a selector
chain such as `.card.flex.gap-2`. List the classes your templates use in a file that Tailwind
is told to read:

```sh
npx @braceml/cli classes src --watch
```

```css
@import 'tailwindcss';
@source "../.braceml/classes.txt";
```

`braceml classes [dir]` writes every selector class, `class` value, string and object key in
`class={…}` and `class:x` name in the `.braceml` files and in the templates in `.svelte`, `.vue`, `.astro` and
`.jsx`/`.tsx` files under `dir` to `.braceml/classes.txt` (`-o` changes the file), and only
when the list changes. The React, Vue and Astro Vite plugins do the same when you pass
`braceml({ classes: true })`: they write the list when a build starts and when a template
changes (`classes: 'path'` writes it elsewhere). In a Svelte project, run the command. Add
`.braceml/` to `.gitignore`. A selector class can't contain a dot,
so write `class="w-1.5"` for those:

```svelte braceml
.card class="w-1.5 rounded-lg md:flex" 'Hello'
```

### Reusable markup

```svelte braceml
snippet row(user) {
  td '{user.name}'
  td '{user.email}'
}

table > tbody {
  each users as user (user.id) {
    tr { @render row(user) }
  }
}
```

### Loading states

```svelte braceml
await load() {
  p 'Loading…'
} then data {
  p '{data.title}'
} catch err {
  p.error '{err.message}'
}
```

### Vue and Angular templates

The `angular` and `vue` targets (sections 5.4 and 5.5) translate blocks, text and
attributes for you, and pass their own framework's attribute syntax through. The `html`
target leaves both kinds alone, so it works for Vue and Angular templates too:

```svelte braceml
button @click="save()" :disabled="busy" 'Vue'
button (click)="save()" [disabled]="busy" 'Angular'
```

## Common mistakes

| You wrote             | Problem                                  | Write this                 |
|-----------------------|------------------------------------------|----------------------------|
| `p {name}`            | `{` opens children, so `name` is a tag.  | `p '{name}'`               |
| `Card {title}`        | Compiles to `Card` with a `<title>` child. | `Card title={title}` or `Card({title})` |
| `p 'a' { }`           | Two bodies.                              | A children block with two text nodes |
| `.w-1.5`              | Compiles to classes `w-1` and `5`.       | `class="w-1.5"`            |
| `input (`             | The `(` is read as an attribute name.    | `input(`                   |
| `input ' Name'`       | Void elements can't have a body.         | Put the text on its own line |

## Tools

In Markdown, write a code block as ```` ```svelte braceml ````. GitHub only reads the first word
and has no BraceML grammar, so it uses its Svelte colors. The VS Code extension uses the
BraceML grammar for this block, and for plain ```` ```braceml ```` blocks.

| Tool | What it does |
|------|--------------|
| [`@braceml/cli`](../packages/cli) | Compile, format and convert from the command line |
| [`@braceml/convert`](../packages/convert) | `htmlToBraceml(html)` |
| [`@braceml/prettier-plugin`](../packages/prettier-plugin) | Format BraceML with Prettier, in `.braceml` files and in templates in other files, with Tailwind class sorting |
| [`@braceml/html`](../packages/html) | `compileHtml(source)`, and render functions with `compileHtmlFunction` and `compileHtmlModule`, and `compileHtmlFile` from `@braceml/html/node` for components in files |
| [`@braceml/svelte`](../packages/svelte) | `compileSvelte(source)` and a preprocessor |
| [`@braceml/react`](../packages/react) | `braceml` tag, `Await`, `compileReact(source)` and a Vite plugin |
| [`@braceml/core`](../packages/core) | `parse(source)`, the AST and `BraceMLError` |
| [`@braceml/language-server`](../packages/language-server) | Diagnostics, completion and hover |
| [VS Code extension](../editors/vscode) | Highlighting, snippets and the language server |

Every compiler takes `filename`, `indent` and `allowUnknownTags` options.

### Formatting

```sh
npx @braceml/cli fmt src/App.svelte src/page.braceml
npx @braceml/cli fmt --check src/App.tsx
```

`fmt` rewrites files in place, and `--check` lists unformatted files and exits with an
error, which suits CI. It works on `.braceml` files and on the templates in `.svelte`,
`.jsx` and `.tsx` files. In VS Code, use Format Document.

If the project has Prettier, `fmt` reads its configuration for each file, as the Prettier plugin does:
`useTabs` and `tabWidth` set the indentation, and `printWidth` the width. Without Prettier, or for a
setting it doesn't have, the indentation is two spaces and the width 100.

The formatter only changes layout. It fixes indentation, puts each child on its own line,
keeps one blank line where you left one, keeps a block of texts and one-line elements on one line when you wrote it on one line, and moves a head wider than 100 characters to
`tag(` ... `)`. Attributes, text, expressions and comments stay exactly as written. A `//`
comment between `}` and `else` moves to the start of the block after it.

### Converting HTML

```sh
npx @braceml/cli convert page.html -o page.braceml
```

The converter uses selectors, chains and short bodies where it can. Text mixed with inline
tags stays one string, which keeps its spacing. Add `--class-attribute` for Tailwind.

It reads plain HTML. Svelte or JSX syntax in the input stays as text, and an element that
BraceML doesn't know needs the `allowUnknownTags` option to compile. To convert a Svelte,
Vue, Angular or React project, use `braceml migrate`.

### Migrating a Svelte project

```sh
npx braceml migrate src --dry-run   # print a diff of each converted file, write nothing
npx braceml migrate src             # convert every .svelte file under src, in place
```

`migrate` parses each `.svelte` file with Svelte's own compiler and replaces its markup with
a `<template lang="braceml">` block. `<script>` and `<style>` stay as they are. A file is
written only when the BraceML compiles back to the markup it came from, ignoring layout
whitespace, attribute order and the `[…]` that the target puts around a `class` value. Any
other file is left alone and listed with the reason, so the migration never makes a project
worse. It stops on a working tree with uncommitted changes (use `--dry-run` to look anyway),
so the result is one change to review.

It doesn't edit your configuration. When it has converted files it prints what to add: install
`@braceml/svelte`, put `braceml()` in `preprocess` before `vitePreprocess()`, replace a
`svelte-check` script with `braceml check` (`svelte-check` can't read a BraceML block), add
`@braceml/prettier-plugin` to Prettier's plugins when the project uses Prettier, and run
`braceml agents`.

A comment before the `<script>` (such as `<!-- @component -->`) or after the last `<style>` stays
where it is.

Not converted yet: text in `pre` and `textarea`, `<enhanced:img>`, a
`<script>` between the markup and `each` without `as`. A `<svelte:options>` above or below the markup stays in the file
as it is, next to the `<template>` block; one between the markup is left, and so is the file. A lower-case member component such as
`<tool.icon />` (valid Svelte 5) is left as it is. Bind it to an upper-case name in the block around it,
`{@const Icon = tool.icon}`, and use `<Icon />`. Files under `__tests__` folders are skipped.

Also not converted: two elements, or an element and a block, written with no space and no text between them
(`<span>a</span><span>b</span>`), and a text right against an element at the top of the markup, outside any element or
block. BraceML prints them on separate lines, which Svelte reads as a space. Put a space or a line break between them,
or both in an element, and migrate again. This applies only outside a line that mixes text: `<p>Hi <b>a</b><i>b</i></p>`
converts, because BraceML prints that element's children on one line, with no space between the two elements.

Also not converted: `{let …}` declarations in markup, which Svelte allows but BraceML can't write (`@const`
can't be reassigned), so declare the value in `<script>` instead. A `{const x = …}` without `$derived` or
`$state` is computed once, which BraceML can't write either: write `{const x = $derived(…)}`, which follows its
inputs, and migrate again. `{const x = $derived(…)}` itself converts to `@const x = $derived(…)`.

### Migrating a Vue project

`braceml migrate` also converts the `<template>` of every `.vue` file, in the same way, with
Vue's own compiler (`vue/compiler-sfc`) to read it. `v-if`, `v-else-if` and `v-else` become `if`
blocks and `v-for` becomes `each`, with its `:key` as the key. A `v-for` on the same element as `v-if`, `v-else-if` or
`v-else` becomes an `each` inside the `if`, which is what Vue 3 does (it reads the condition first). A comment between
two branches moves to the start of the next branch, where Vue puts it too. `<template #row="{ item }">` in a
component becomes `snippet row(item)` and `<slot name="row" v-bind="{ item }" />` becomes
`@render row(item)`. `@click="go"` becomes `onclick={go}`, `v-model="x"` becomes
`bind:value={x}`, and other attributes (`v-show`, `@click.once`, `v-model:title`, `#slot`) stay as
Vue writes them. It prints that you need `@braceml/vue/vite` in `vite.config`, before `vue()`.

A slot that `snippet` and `@render` can't write stays in Vue's own syntax, which the Vue target prints as it is: a
`<slot>` with fallback content or with props other than a `v-bind="{ a, b }"` object, a slot template whose props
aren't `{ a, b }` (`#item="{ element: bucket }"`, `#trigger="props"`), a slot name with a dash or a dynamic one, a slot
template with a `v-if` (with no comment between the branches, and no `v-for` or `key` on it), or one in a lower-case component such as `i18n-t`. It becomes `slot name="previous"
disabled={p <= 1} { … }` or `template #page-link="{ page }" { … }`.

`<component :is="x">` becomes `component is={x}` (a static `is="div"` stays as it is), with its other attributes, `v-bind`,
`v-if`, `v-for`, children and slot templates, and the Vue target prints it back as `<component :is="x">`.

A file stays as it is, and is listed, when it uses text in `pre` or `textarea`, a literal `{` or `}`
in text, a text right next to an element or a block with no space between them (`{{ t }}<br>`) at the top of the template, or `<transition>`, `<teleport>` or `<suspense>` (BraceML wants them as `Transition`, `Teleport` and `Suspense`; rename them first). The text case is a limit of the language: the top of the template prints one node per line, which Vue reads as a space, and only an element, a block body or a slot prints children that mix text with other nodes on one line. Put a space or a line break between the two, or both in an element, and migrate again. A Vue `each … else` isn't
produced, because the Vue target prints a long `v-if` for it.

An expression written over several lines (an object in `:style`, a ternary in `{{ … }}`, a `v-if` or `v-for`) is joined into one
line, with each run of whitespace outside a string as one space; a string may hold `//` or spaces. The file stays as it
is when a line break is inside a string or a template literal, the expression has a `//` comment or a `/* */` comment over lines, or a line break separates two
statements in a handler. Put the template literal or the comment on one line, or write `;` between the statements, and migrate again.

### Migrating an Angular project

In an Angular project (one with `angular.json`), `braceml migrate` converts each `x.component.html`
to a new `x.component.braceml` next to it, with Angular's own template parser to read it. The
`.html` file stays as it is: `braceml build src -t angular` rewrites it from the BraceML, as
[the Angular guide](angular.md) describes. `@if`, `@for`, `@switch`, `@defer` and `@let` blocks become
`if`, `each`, `switch`, `defer` and `@const`, with the header written as Angular has it
(`defer on viewport; prefetch on idle {`). Attributes (`[x]`, `(click)`, `[(ngModel)]`, `*ngIf`,
`#ref`) pass through, and `{{ e }}` becomes `{e}`. A `let last = $last` (or `$first`, `$even`, `$odd`, `$count`)
in a `@for` header becomes an `@const last = $last` line first in the loop, which Angular reads as `@let`. A condition that starts
with an object literal, `@if ({ a: x | async }; as v)`, is written with that literal in parentheses, which a template can't
start without. `track i` with `let i = $index` is `track $index`, which Angular reads the same, so it is converted; an empty
`class=""` sets no class and is left out.

Only files named `*.component.html` are converted, because that is what `braceml build` compiles;
an Angular 20 project that names its templates `app.html` has nothing converted. A file stays as
it is, and is listed, when it uses an upper-case tag, several `@case` blocks that share one body, an ICU message, a brace in text, or
an unclosed `{{`. A component that already has a `.component.braceml` file is skipped.

An expression over several lines (`{{ … }}`, a `@if (…)` or `@for (…)` header, an interpolation in an attribute, `@let`) is joined
into one line, with each run of whitespace outside a string as one space; a string may hold `//` or spaces. The file stays as
it is when a line break is inside a string or a template literal, or the expression has a `//` comment or a `/* */` comment over lines.

A lower-case element with no dash is unknown to BraceML, so a file that uses one is left, with `Unknown element '…'`. In an
Angular project, `migrate`, `build` and `check` read the `selector: '…'` of every `@Component` under the project and accept
those names (`<collapsible>`, `<heatmap>`). An element from a library (`<qrcode>`, `<markdown>`) and a Vue component written in
lower case (`<reminders>`) need `--allow-unknown-tags`, which `migrate` prints a line about when it leaves files for this reason.
It also turns the parser's check off for the compile-back, so a typo such as `p {name}` isn't caught in the converted file.

### Previews

```sh
npx braceml preview src/Card.braceml                      # reads src/Card.preview.json, or @preview
npx braceml preview src/Card.braceml --data phones.json --css dist/app.css
npx braceml preview src/App.vue                           # the templates in a component file
```

`preview` renders a template with the html target and sample data, serves it on this machine and
reloads the page when the file, its data, a component it uses or the stylesheet changes. The data
is a JSON object of values the template reads by name, or an array of them, which renders the
template once per entry. Without a data file, the template's [`@preview`](#410-sample-data) blocks
are the data. `Name.braceml` is looked up next to the file, or in each `--components`
directory. `--css` puts a stylesheet in the page; with Tailwind, run its own `--watch` build and
name the output. `--port` fixes the port.

What the data lacks is made up. The preview reads the template for the names it uses, and gives each a value that
looks real: `each users as user` with `user.name` and `user.email` gets three users with names and addresses,
`if status === 'open'` gets `'open'`, `disabled={busy}` gets a boolean, `{ count }` a number, and a name the
template calls, such as `format(x)`, a function that returns its first text or number. A `const NAME = 'text'` or
`$state(0)` in the script of a component file gives its value. A note at the corner of the page lists the made-up
names; a click hides it. A name the preview still has no value for, such as one read through a computed key, is a
placeholder that prints its own name, has three items and gives placeholders for what is read from it. To edit the
values, `braceml preview X --write-data` writes them to `X.preview.json`, and in VS Code **BraceML: Edit Preview
Data** does and opens it. Whatever the data file or `@preview` gives is shown as it is; only the other names are made up. `braceml preview` runs the template being previewed and its `@preview` data as JavaScript, so don't preview a file from a repository you don't trust.

A preview shows markup, not behavior. Event handlers, `bind:`, `use:`, `{@attach}`, transitions
and animations are left out; `bind:value` and `bind:checked` print the value from the data; an
upper-case tag with no `.braceml` file is drawn as a dashed box with its name and children; and
`@render` of a snippet nobody passed prints nothing. A template can still fail on a value the made-up
data doesn't fit, such as a method it calls on a number; the page shows the error. The template's JavaScript runs on your machine, so preview only code you trust.

In VS Code, **BraceML: Open Preview** shows the same page beside the editor and renders unsaved text.
From code, `compileHtmlFunction(source, { preview: true })` renders the same way.

### Source maps

The Svelte preprocessor and the React, Vue and Astro Vite plugins return source maps, so
compiler errors, stack traces and breakpoints point at your template. A position inside an
expression, in an attribute or in a text, maps to its own column. Elsewhere, such as in a tag
name, maps are accurate to the line and the start of the element or attribute. The CLI writes
maps only for `braceml build --source-map`.

## Related projects

These projects write their templates in BraceML:

- [BraceML playground](https://pavlovt.github.io/braceml/): the live playground, the HTML
  converter and this guide, built with SvelteKit.
- [brace-store](https://github.com/pavlovt/brace-store): a SvelteKit storefront built
  twice, in BraceML and in HTML, so you can compare them.
- [brace-cms](https://github.com/pavlovt/brace-cms): a small headless CMS with a SvelteKit
  admin, a Hono API and SQLite.
- [Kvesto](https://github.com/pavlovt/kvesto): an open source survey library whose Svelte
  editor and dashboard are written in BraceML.

## Reference

A BraceML template is parsed once into a framework-neutral AST. **Targets** then print
the AST:

| Target   | Package           | Status    |
|----------|-------------------|-----------|
| `html`   | `@braceml/html`   | available |
| `svelte` | `@braceml/svelte` | available |
| `react`  | `@braceml/react`  | available |
| `angular`| `@braceml/angular`| available |
| `vue`    | `@braceml/vue`    | available |
| `astro`  | `@braceml/astro`  | available |

### 1. Lexical rules

- Source is UTF-8. Line endings are `\n` or `\r\n`.
- Whitespace and newlines between nodes are insignificant.
- **Inside an element head a newline ends the head**, unless the attributes are wrapped in
  parentheses (section 2.3).
- Indentation has no meaning.

#### 1.1 Comments

| Form          | Output                                                       |
|---------------|--------------------------------------------------------------|
| `// text`     | Removed. It is a source-only comment.                        |
| `/* text */`  | `<!-- text -->` in HTML and Svelte, `{/* text */}` in React. |
| `/-` node     | Removes the node after it, with its children, `else` branches and multi-line head. |

`/-` comments out a whole node without finding its closing `}`:

```svelte braceml
ul {
  li 'Home'
  /-if beta {
    li 'Beta'
  } else {
    li 'Stable'
  }
}
```

### 2. Elements

```
element  = head [ body ]
head     = selector [ attributes ]
body     = children | text | chain
children = "{" node* "}"
text     = string
chain    = ">" element
```

#### 2.1 Selector

| Source                 | Meaning                                              |
|------------------------|------------------------------------------------------|
| `div`                  | `<div>`                                              |
| `.row`                 | `<div class="row">` (the tag defaults to `div`)      |
| `#main`                | `<div id="main">`                                    |
| `input#email.a.b`      | `<input id="email" class="a b">`                     |
| `svelte:head`          | Tag names may contain `:` and `-`.                   |
| `Card`, `UserList`     | A name starting with an upper-case letter is a component. |
| `Tabs.Root.wide`       | A member component, `<Tabs.Root class="wide">`.      |

Lower-case tag names must be known HTML, SVG or MathML elements, or custom elements
(names containing `-`). An unknown tag is an error. This catches the most common
mistake, `p {name}`, which would otherwise be a `<p>` with a `<name>` child. The
parser option `allowUnknownTags` turns the check off.

A class name in the selector may contain any character except whitespace and
`. # { } ' " ( ) = >`. Classes such as `md:flex`, `w-1/2` and `hover:bg-red-500` parse
correctly. A class that contains a dot (`w-1.5`) must go in a `class` attribute.

After a component name, a `.` followed by an upper-case letter continues the name, as in
`Tabs.Root` or `Select.Item`, which libraries such as Bits UI use. A class on a component
that starts with an upper-case letter must go in a `class` attribute. The svelte, react and
vue targets print member components as written, and html render functions call
`Tabs.Root` from the data. Angular uses selectors, so it reports them as for any component.
A lower-case member such as `x.icon` is read as an HTML tag name, not a member, so write `@const Icon = x.icon` and then `Icon`.

A component can take TypeScript type arguments, written right after its name, with no space, and
before any `#`, `.` or `(`: `List<User> items={users}`, `Table.Root<Row<{ id: number }>>.wide`.
Only the react target takes them, in a `.tsx` file; the others report an error.

#### 2.2 Attributes

Attributes follow the selector and are separated by whitespace.

| Source                  | Kind                                               |
|-------------------------|----------------------------------------------------|
| `type=email`            | Unquoted value. It may not contain whitespace or `{ } ' " ( ) >`. |
| `placeholder="Enter email"` | Quoted value. Both `"` and `'` work.           |
| `href="/u/{user.id}"`   | Quoted value with interpolation (target-specific). |
| `disabled`              | Boolean attribute.                                 |
| `onclick={save}`        | Expression. The braces are balanced and JS strings are respected. |
| `...props`, `...{a}`, `{...props}` | Spread. The Svelte form `{...props}` is accepted because a children block can never start with `...`. The bare form takes a member chain with calls and indexes: `...form.fields.title.as('text')`. |
| `{@attach tooltip(text)}` | Attachment (Svelte 5.29). An element may have several. Svelte and react targets; react prints a `ref`. |
| `img({src} {alt})`      | Shorthand for `src={src}`, only inside `tag(` … `)`. The name must be an identifier. |
| `bind:value={x}`, `class:active={on}`, `use:tooltip` | Directives are passed to the target. |
| `@click="go"`, `:title="t"`, `[value]="v"`, `(click)="go()"` | Framework attributes (Vue/Angular) are passed through unchanged. |

The rule that removes ambiguity: **`{` opens an expression only directly after `=`
(or after `...`). Anywhere else in a head, `{` opens the children block**, unless it is
followed by `...` (a spread) or `@attach` (an attachment).

```svelte braceml
canvas(
  width=320
  {@attach draw}
  {@attach resize(opts)}
)
```

The class attribute is merged with the selector classes, so `.a class="b"` becomes
`class="a b"`. An empty `class=""` is dropped on an element and kept on a component, which receives `class: ''`.

`class={…}` takes what [clsx](https://github.com/lukeed/clsx) takes, in every target: a
string, an array, or an object whose keys are classes when their values are truthy, nested to
any depth. Falsy values are dropped. The value merges with the selector classes and the
`class:` directives:

```braceml
button.btn class={[size, { active: on }, busy && 'busy']} class:wide={full} 'Save'
```

In the svelte target, a `class:` directive whose name Svelte can't read (one with a `/`, a quote or `=`, such as `class:w-1/2={x}`) is printed in the `class={[…]}` array, as `{ 'w-1/2': x }`.

To merge Tailwind classes with [tailwind-merge](https://github.com/dcastil/tailwind-merge),
call it in the expression: `class={cn('p-4', props.class)}`. Selector classes are joined
outside the call, so `.p-4 class={cn('p-2')}` keeps both; put every class inside `cn` when
you use it. Angular has limits, listed in [5.4](#54-angular). On a component, `class` is a
prop, and the component decides what it accepts.

A `<` in an attribute name (`p a<b 'x'`) is an error at the `<`, in every target; a comparison goes in
`{…}`: `x={a<b}`.

Each attribute name may appear only once on an element, as in XML. A repeated name is an
error at its second occurrence, in every target:

- `#id` counts as an `id` attribute, so `a#home id=start` is an error.
- Selector classes and one `class` attribute merge. A second `class` attribute is an error.
- Directives count by their full name: `class:on` twice is an error, `class:on` next to
`class:off` is not.
- `on:` and `use:` directives may repeat, because Svelte runs each one.
- `class:x` and `style:x` without a value read a variable called `x`, so the name must be one: `class:is-active` is an error, write `class:is-active={active}`. The `|important` modifier of `style:x` is only for the svelte target; the others report it as an error.
- Spreads and attachments are not counted.
- Names are compared exactly, so `onclick` and `onClick` are different attributes.

#### 2.3 Multi-line heads

Wrap attributes in parentheses to spread them over several lines. The `(` must
directly follow the selector, with no whitespace in between:

```svelte braceml
input.form-control(
  type=email
  placeholder="Enter email"
  bind:value={email}
)
```

`button (click)="go()"`, with a space before `(`, is an Angular attribute and not a
group. A lone `(` at the end of a line (`input (` with the attributes below) is an error, "No space before
'('": write `input(`. Attributes in a group are separated by spaces or line breaks; a comma (`a(href=/, title=x)`)
is an error, "Attributes are separated by spaces", also for an unquoted value that ends with a comma
(`a(href=/, title=x)`). A comma inside a value, `href=/a,b` or `href="/a,b"`, is part of it.

Comments inside a group, `//` or `/* */`, are dropped, and the formatter keeps each where it was. The react
target keeps one that starts with `@ts-expect-error` or `@ts-ignore` (on one line): it prints it on its own
line above the attribute after it, and prints each attribute of that element on a line of its own, so that
the comment covers that attribute; a text child of the element goes on the line below it. It is an error above `class`, `style`, `{@attach}` and `bind:this`,
which are printed somewhere else. `braceml check` runs `tsc` on that output, where the comment is real.

Inside a group, `{name}` is the shorthand for `name={name}`, as in Svelte. Outside a group
the `{` would open the children, so the shorthand is an error there that suggests the
group. The formatter keeps a group that holds a shorthand, on one line if it fits:

```svelte braceml
img({src} {alt} loading=lazy)
```

#### 2.4 Bodies

| Form                         | Meaning                       |
|------------------------------|-------------------------------|
| `div { ... }`                | Element with child nodes.     |
| `label 'Email'`              | A single text child.          |
| `li > a href=/ 'Home'`       | A single element child (chain). Chains may nest: `ul > li > a 'x'`. |
| `header > @render nav()`     | A single `@render` or `@html` child. |
| `input type=text`            | No body: void or empty element. |
| `div {}`                     | Explicit empty element (easy-html style). |

Elements and blocks nest up to 200 levels deep, in `{ }` bodies and `>` chains alike; a node at level 201 is an error. Where a template is compiled to plain JavaScript (`@braceml/html`, and Express, Hono and Eleventy through it), the brackets of one expression nest up to 500 levels. A template literal in an expression also nests up to 200 levels; inside quoted text, a deeper one is printed as literal text, not an error.

#### 2.5 Doctype

`doctype` at the start of a node takes the rest of the line. `doctype html` prints
`<!DOCTYPE html>`, and any other value is printed as written:

```svelte braceml
doctype html
html lang=en {
  head > title 'Home'
  body > main 'Hello'
}
```

A doctype belongs to a whole page, so it is supported by the html target only. In
SvelteKit, the doctype is in `app.html`.

### 3. Text

Text is always quoted: `'...'`, `"..."` or `` `...` ``. To use the same quote inside a string,
escape it (`'Don\'t'`), or switch quotes (`"Don't"`). `\\` is a backslash. An apostrophe inside
`'...'` text is an error, so write `p "It's here"`, `` p `It's here` `` or `p 'It\'s here'`.

A quote that ends the text with a letter or a digit right after it is an error, since it is almost
always an apostrophe: `p 'It's fine'` says "A ' inside '…' text ends it. Write \' or use a backtick or
double-quoted text". A quote followed by a space, a `}`, a `)`, a comment or the end of the line is the
end of the text, and the quotes inside `{…}` are as described below. A text that is right against the
element or block after it (`p { 'Hello'em 'x' }`, `p '{a}'b`) used to parse and is an error for the same
reason: put a space between a text and the element after it.

Text is emitted **as is**, so it may contain entities (`&nbsp;`) and inline markup. In the
`svelte`, `react`, `angular` and `vue` targets and in html render functions, `{expr}` inside
text is an expression. For a literal brace in those targets, write `&#123;` or `&#125;`.

Inside a `{…}` in text or in a quoted attribute value, quotes belong to the JavaScript, so
they don't end the string: `code '{a ? 'x' : ''}'` and `p class="a {on ? "b" : "c"}"` are
one string each. The braces must be balanced on that line. A `{` with no matching `}` on
its line is an ordinary character, so `p 'Use { to open'` still works in the html target.
The escapes work inside the braces as outside: `\'` in single-quoted text, `\"` in
double-quoted text, and `\\`.

In `script` and `style`, as in HTML, text is raw in every target: `{` and `}` are ordinary
characters, nothing is escaped as HTML, `md'…'` is not compiled and `${x}` in a backtick text is
left to JavaScript. The quotes and their escapes are as everywhere else, so write `\\` for one
backslash. The text can't contain the element's own closing tag (`</script`, `</style`), also when it is split over
several texts that print next to each other, even with a comment, `@const`, `@debug` or a `snippet` between them
(`script { '</scr' 'ipt>' }`); in a JavaScript string write `<\/script`. Before a block, `@render`, `@html` or a
component, and at the end of a block's body, a text can't end with the start of the closing tag (`<`, `</`, `</s`, …
`</scrip`), because the tag could be made across it: write the `<` and what follows it in one text. The end of a branch
of an `if` or a `switch`, of a `key` or of an `each`'s `else` is not checked when that block is the last thing in the
element (`script { if x { 'a = b <' } }`): the element's own closing tag follows it. The body of an `each`, `await`
or `defer`, and a snippet, can be followed by more text, so there it is. What else the template prints in the element
is checked too: a block comment, which is printed as `<!-- … -->`, and the id, the classes and the attribute values of an
element in it can't contain the closing tag either, and a `script` can't be inside a `script`, nor a `style` inside a
`style`. In a `script`, text that opens `<!--` and then `<script` without closing the comment with `-->` is an error:
a browser would read on past the `</script>`. `@render`, `@html` and a component print what another file or the data
says, and that is not checked: a component whose own file is a `script` with `@render children()` in it prints the
children it is given as script text, closing tag and all. Write the tag in lower case: `sCRIPT` is an
error, as a browser would read it as `script` and a target would not, while `Script` is a component, which can't have children inside a `script` (its closing tag would be read as the script's). To put a value from the data in, use `@html` as the only child, which prints it
without escaping, or pass it in an attribute such as `data-config={config}`.

```braceml
style '''
  .card { color: red }
'''
```

#### 3.1 Triple-quoted text

`'''…'''` and `"""…"""` need no escape for the quote character, so `p '''It's "here"'''`
works on one line. Across lines, they keep the text's own indentation:

```svelte braceml
pre > code '''
  const x = 1
  if (x)
    run()
  '''
```

- The text starts on the line after the opening quotes.
- The indentation of the closing quotes, which must be on their own line, is removed from
  every line, so the text above starts at `const`. A line indented less than the closing
  quotes is an error.
- Blank lines are kept. Backslash escapes work as in other strings.

The formatter moves the lines and the closing quotes one level deeper than the line the
string starts on, which doesn't change the text.

#### 3.1.1 Backtick text

`` `…` `` needs no escape for either of the other quotes, so `` p `Don't say "no"` `` works as it
is. On one line it is text like `'…'`: `{expr}` is an expression, `` \` `` is a backtick and `\\` a
backslash. Quotes inside a balanced `{…}` are JavaScript's.

A backtick at the end of a line opens a multi-line text, with the rules of `'''` (3.1) and one
backtick in place of three:

```svelte braceml
pre > code js`
  const x = 1
  if (x) run()
  `
```

- The text starts on the next line. The closing backtick is the first one alone on its line, and
  its indentation is removed from every line.
- There is no triple-backtick form.
- In an `md` text a line may start with a code fence or a code span, so only a backtick with nothing
  after it but a `}` or a comment closes the text: another backtick later on that line, as in
  `` `}` is a brace ``, makes it a code span and the text goes on.
- `${x}` is an error that suggests `{x}`: without it, a habit from JavaScript would print a `$`
  and then the value. Not in the code of an `md` text, where braces are literal (3.3).
- A language name works before it (3.2): ``js`…` ``, ``md`…` ``, ``html`…` ``. It works wherever a
  text can go: as a node, as an element's body and after `>`. Attribute values stay `'…'` and
  `"…"`.
- In a `.jsx` or `.tsx` file the template is itself a `braceml` tagged template, so write
  `` \` `` there, or use `'''`.

#### 3.2 A language name before a text

`html`, `js` or `md` written right before the opening quotes, with no space, says what the
text contains. Editors highlight the text as that language. The compiler drops the name,
except for `md`, which is also compiled (3.3). `html` and `js` change nothing in the output:

```svelte braceml
pre > code js'''
  const total = items.length;
  '''
.help md'''
  Press **Save** to keep your changes.
  '''
```

The `md` text above prints `Press <strong>Save</strong> to keep your changes.`

- It works on every quote form (`js'a = 1'`, `html"""`, …) and wherever a text can go: as a
  node, as an element's body and after `>`. It is mostly useful on multi-line text.
- Only these three names are read this way. With a space, the name is what it was before:
  `p js 'a'` is a `p` with a boolean attribute `js` and a text, and `html 'x'` is an `<html>`
  element. Without a space, `p js'a'` and `html'x'` are texts, so an attribute or a prop
  named `html`, `js` or `md` right before a text needs a space or a value.
- `{…}` balanced on one line is still an expression inside the text, in the targets that read
  expressions (section 3). JS such as `if (x) { run() }` on one line prints the value of
  `run()` there. Put the braces on separate lines, or write `&#123;` and `&#125;`.
- It works on backtick text too (3.1.1), where it is most useful: ``js`…` ``.

#### 3.3 Markdown in `md` text

A text with the `md` prefix is read as inline Markdown, and each marker becomes an element in
every target:

```svelte braceml
p md'No closing tags, and **text is always quoted**.'
p md'Read the [getting started guide](/docs/start) or run `braceml init`.'
p md'Signed in as **{user.name}**. [Your profile](/u/{user.id})'
```

```html
<p>No closing tags, and <strong>text is always quoted</strong>.</p>
<p>Read the <a href="/docs/start">getting started guide</a> or run <code>braceml init</code>.</p>
<p>Signed in as <strong>{user.name}</strong>. <a href="/u/{user.id}">Your profile</a></p>
```

- Inline Markdown: `**strong**`, `*em*` and `_em_`, `` `code` ``, `[text](url)` and
  `[text](url "title")`, `~~del~~`, and `\` before a marker to write it as it is. HTML tags and
  entities pass through as in other text, so `<kbd>Ctrl</kbd>` works.
- A marker with no partner stays as text, `_` inside a word (`snake_case`) is not emphasis,
  and `*` followed by a space is not either.
- `{expr}` stays an expression, also in a link URL, and a `*` inside it is JavaScript's. Inside
  a code span the braces are literal: `` md'Write `{x}`' `` prints `{x}` (as `&#123;x&#125;`),
  and `<` and `&` are escaped there.
- It works in every quote form, including `md'''` and ``md` ``. Blocks (headings, lists,
  paragraphs) and reference links are not read: those need `@braceml/markdown` (3.4).
- A class or an event handler on an inline element is out of scope. Style the output from its
  parent, for example with Tailwind's `prose`, or write the children on one line (section 3).
- The formatter and the editors keep the text as written.

#### 3.4 Full Markdown with `@braceml/markdown`

The `@braceml/markdown` package reads `md` texts with [markdown-it](https://github.com/markdown-it/markdown-it):
all of CommonMark, with tables and `~~del~~`. Pass its converter as the `markdown` option of a
compiler, a preprocessor or a Vite plugin, or run the CLI with `--markdown`:

```js
import { braceml } from '@braceml/svelte';
import { markdown } from '@braceml/markdown';

export default { preprocess: [braceml({ markdown: markdown() })] };
```

````braceml
article.prose md'''
  # Hello {user.name}

  Read the [guide](/docs) before you **start**.

  ```js
  const x = { a: 1 };
  ```
  '''
````

The Markdown is converted when the template is compiled, so the output is ordinary markup and no
Markdown code runs later.

- A multi-line text (`md'''`, `md"""` or ``md` `` at the end of a line) becomes blocks. A text on one
  line becomes inline elements, with no paragraph around it. The indentation of the closing
  delimiter is removed first, so Markdown's own indentation counts from there.
- `{expr}` is an expression, also in a link URL and a table cell. It must close on the line it
  starts on. In code spans and code blocks the braces are literal.
- Raw HTML passes through. Components can't be used inside the Markdown: end the text, write the
  component, and start another text.
- `markdown()` takes markdown-it's options (`html` is on by default) and `setup(md)` for plugins:
  `markdown({ linkify: true, setup: (md) => md.use(footnote) })`.
- Without the option, `md` texts are inline Markdown only (3.3), so a text with blocks prints its
  `#` and `-` as they are.
- It converts the text only. Markdown that arrives as data, such as content from a database, is
  rendered by your own code and printed with `@html`.

Whitespace inside `pre` and `textarea` is content, so the html and svelte targets print
their whole subtree on one line, adding no whitespace. The react target prints
multi-line text inside them as a string, because JSX would drop the line breaks. Text that
contains entities stays JSX text, with each line break written as a string; text with tags
stays JSX text as it is.

#### 3.5 Filters

```braceml
h2 '{title -> upper}'                    // upper(title)
p '{post.date -> date("short")}'         // date(post.date, "short")
p '{body -> strip -> truncate(120)}'     // truncate(strip(body), 120)
a href={slug -> url} 'Read more'         // url(slug)
```

`x -> f` is a call, `f(x)`, and `x -> f(a, b)` is `f(x, a, b)`: the value is the first argument.
The compiler writes the call, so every target gets ordinary JavaScript, and a filter is any
function the template can read: one declared or imported by the component, a method in Angular,
or a value in the data or the `globals` of a server.

- Filters work in `{…}` in text and in quoted attribute values, and in `attr={…}`. Elsewhere, such
  as in `if`, `each` or `@const`, write the call.
- `->` is read outside strings, comments and brackets only, and applies to everything before it:
  `{a || b -> upper}` is `upper(a || b)`. In `x-->0` it is `x--` and `>`.
- After `->` comes a name, such as `upper` or `format.date`, or a call of one. Anything else is
  an error.
- A regular expression literal is recognised outside brackets too, so a `->` inside `/…/` is not a
  filter: `{/->/.source -> upper}` is `upper(/->/.source)`.
- In the angular target, `|` stays Angular's pipe.

### 4. Control flow

A keyword starts a block only at the start of a node and only when it is followed by
whitespace. A block's header expression runs up to the first `{` that is not nested
in `()`, `[]` or a string.

#### 4.1 if

```svelte braceml
if loading {
  Spinner
} else if error {
  p.error '{error.message}'
} else {
  Results items={items}
}
```

#### 4.2 each

The header uses Svelte's syntax: `collection as pattern[, index] [(key)]`. A pattern can be
a name, an array pattern (`[id, name]`) or an object pattern (`{ id, name }`). A `{` right
after `as` starts the pattern, which runs to its matching `}`, and the children block is the
next `{`. `each item in items` and `each item of items` are errors, "Write `each items as item`".

Without `as`, the block loops over the collection without naming the item:
`each items, i { }`. The collection may be an array-like object, like in Svelte, and a `{`
right after `each` starts it when the header goes on after its `}`:

```svelte braceml
each { length: 3 }, i {
  Skeleton row={i}
}
```

```svelte braceml
each users as user, i (user.id) {
  li '{i + 1}. {user.name}'
} else {
  li 'No users'
}
```

The `else` branch renders when the collection is empty.

#### 4.3 await

```svelte braceml
await promise {
  p 'Loading…'
} then value {
  p '{value}'
} catch err {
  p.error '{err.message}'
}
```

The short forms are also accepted: `await promise then value { ... }` and
`await promise catch err { ... }`.

#### 4.4 key

Recreates its children when the value changes.

```svelte braceml
key value {
  Fancy
}
```

#### 4.5 snippet

Declares reusable markup. A snippet that is a child of a component is passed to it.

```svelte braceml
snippet row(user) {
  td '{user.name}'
}
```

A snippet can be generic, as in Svelte: `snippet row<T>(item: T) { }`. A type constraint
can't contain `{`, because it would open the body; name the type instead.

#### 4.6 Special tags

A special tag starts with `@` and runs to the end of the line, or to the `}` that closes
the block it is in. A `//` comment after it is a comment, as after an element. `@props` (4.9) and
`@preview` (4.10) can go on over lines.

| Source                 | Svelte output            | React output                |
|------------------------|--------------------------|-----------------------------|
| `@render row(user)`    | `{@render row(user)}`    | `{row(user)}`               |
| `@html post.body`      | `{@html post.body}`      | `dangerouslySetInnerHTML`   |
| `@const total = a + b` | `{@const total = a + b}` | `const total = a + b;`      |
| `@const t = $derived(a)` | `{const t = $derived(a)}` | error (see below)         |
| `@debug user`          | `{@debug user}`          | `{console.log({ user })}`   |

On the svelte target, `@const` whose initialiser starts with `$derived(`, `$derived.by(`, `$state(` or
`$state.raw(` prints Svelte 5.56's declaration tag `{const t = $derived(a)}`, because Svelte rejects `{@const}`
with a rune. It needs Svelte 5.56 or later. `$state.snapshot` is not one of these runes. A rune that does not
start the initialiser stays `{@const}`. The other targets report a rune in `@const` as an error and say to write
`@const name = value` without it. A plain `{const x = e}` in Svelte is computed once and doesn't follow its
inputs, so it is not what `@const` means.

#### 4.7 switch

Renders the first `case` with a value equal (`===`) to the subject, or `default`:

```svelte braceml
switch status {
  case 'loading' {
    Spinner
  }
  case 'error', 'offline' {
    p.error 'Try again'
  }
  default {
    p 'Done'
  }
}
```

- A `case` takes one or more values, separated by commas. `default` is optional and must
  be the last case.
- The svelte and react targets print an `if` chain (`{#if}` and `? :`), so the subject is
  evaluated once per case. Use a plain name or a `@const` when it has side effects.
- SVG has a `<switch>` element. `switch` followed by an expression is the block; `switch {`
  and `switch(` … `)` are the element.

#### 4.8 defer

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

Angular's `@defer`, which the angular target alone supports; the others report an error. What
follows `defer`, `placeholder` and `loading` is passed to Angular as written, and `error` takes
nothing. The three branches are optional, appear at most once each and are branches only after the
`}` of a `defer` block; `braceml fmt` writes them in the order above.

#### 4.9 Declared props

```braceml
@props title, subtitle = '', class: className = '', ...rest
article {...rest} class={className} {
  h2 '{title}'
  if subtitle {
    p '{subtitle}'
  }
  @render children?.()
}
```

A component file for the html target and server rendering, such as `views/Card.braceml`, can state
what it takes. `@props` must be the first node in the file. It runs to the end of the line, and goes on
to the next line while a bracket is open or when a line ends with a comma (a comment after the comma
doesn't count), so a long list can be written over lines:

```braceml
@props title as string,
       subtitle? as string,
       items as Item[] = [],
       class: className as string = '',
       ...rest as Record<string, unknown>
```

Each item reads `name[?] [: local] [as Type] [= default]`:

- `name`: an attribute, read by that name;
- `name = value`: with an expression used when the attribute isn't passed, which can use the names
  before it (a `=` with nothing after it is an error);
- `name: local`, optionally with a default: read by another name, needed for reserved words such as
  `class`, and for names with a hyphen, written `'data-id': id`;
- `name as Type`: a TypeScript type, which follows the local name when there is one (`class: className
  as string`; a plain `title: string` is a rename to a variable called `string`). `as` is the marker
  only after a name, so a prop can still be called `as`. A type may be any TypeScript type, including
  `import('../types').Item[]`, and is written as it is: it ends at a top-level comma, at a `=` that
  isn't part of `=>`, or at the end of the item;
- `name?`: the attribute is optional. A prop with a default is optional too, and `?` with a default is
  an error;
- `...rest`, last: an object of the other attributes, for `div {...rest}`. `...rest as Type` types it.

`children` is always available and isn't listed. Nested patterns aren't supported.

A line after a trailing comma always joins the list: in `@props title,` followed by a line `hr`, `hr` is a
prop, not an element.

A typed prop with no `?` and no default is required: a caller that leaves it out is an error that
`braceml check` reports ([server.md](server.md#checking-views)). A prop with no type is `any`, and is
not checked. The renderer drops the types, so the output is the same as without them. A default stays
JavaScript, as before: `items = [] as Item[]` is rejected when the view is rendered, like TypeScript in
any other expression of a server view; `braceml check` checks that the default fits the type.

A caller that passes a component an attribute, a selector class or id, or a snippet that it doesn't
declare is a compile error, unless it has `...rest`. A spread isn't checked, and neither is the data
passed to a view from code. Declared names are read from the attributes or the data only, not from
globals; other names are read as without `@props`, so a misspelled one still prints nothing.

`braceml preview` uses the defaults for props missing from the sample data, and for a typed prop with no
default makes up a value of its type when it can read the type (`string`, `number`, `boolean`, literals,
unions, arrays, object types). In the other targets,
`@props` is an error: declare props with `$props()`, the function's parameters, `defineProps`,
`input()` or `Astro.props`. The language server completes a component's attributes from its
`@props`, with each prop's type, shows the line when hovering the tag and goes to it from there.

#### 4.10 Sample data

```braceml
@preview { title: 'Laptop', price: 999 }
@preview [
  { title: 'Phone', price: 499 },
  { title: 'A very long product name that has to wrap', price: 0 },
]
h2 '{title}'
p '{price} €'
```

`@preview` holds sample data for [`braceml preview`](#previews), next to the markup that reads it.

- It takes a JavaScript object, or an array of objects. It starts on the line of `@preview` and goes
  on over the following lines while a bracket is open.
- It is allowed at the top level of a template only, after `@props` when there is one, and any number
  of times. The preview renders the template once for each object.
- Every target drops it: nothing of it is in the output. It is not type-checked.
- A data file wins: with `--data`, or a `Name.preview.json` next to the file, `@preview` is not read.
  Names that neither gives are made up, as [Previews](#previews) describes.
- Like the template's other JavaScript, it runs on your machine when you preview.

### 5. Targets

#### 5.1 html

This target is plain HTML, compatible with easy-html. It is meant for static pages
and for frameworks that use attribute syntax, such as Vue and Angular.

- Control-flow blocks, special tags and `{expr}` attribute values are errors.
- Void elements are printed without a closing tag (`<input type="email">`).
- An element whose children mix text with other nodes, a block body that does, and
  everything inside `pre` and `textarea`, is printed on one line, nested elements included,
  so the output has only the whitespace the text contains. The svelte target does the same.

##### Render functions

`compileHtmlFunction(source)` compiles a template to a function that takes data and
returns HTML. `compileHtmlModule(source)`, or `braceml page.braceml --module -o page.js`,
returns the same function as an ES module with a default export. The module needs no
BraceML package at run time.

```js
import { compileHtmlFunction } from '@braceml/html';

const render = compileHtmlFunction(`ul { each users as user { li '{user.name}' } }`);
render({ users: [{ name: 'Ada' }] });
// <ul>\n  <li>Ada</li>\n</ul>\n
```

- **Names.** A template uses its data by plain names (`users`, not `data.users`), so the
  same template compiles for every target. A name the data doesn't have, such as `Math`
  or `JSON`, refers to the JavaScript global of that name.
- **Escaping.** `{expr}` output in text and attributes is HTML-escaped. `null` and
  `undefined` print nothing. Text outside the braces is printed as written, as in the
  static target. `@html` is not escaped.
- **Attributes.** `attr={x}` prints `attr` when `x` is `true`, nothing when it is `false`,
  `null` or `undefined`, and `attr="x"` otherwise. `class` accepts strings, arrays and
  objects, and merges with selector classes and `class:` directives. `style:` directives
  are added to `style`. A spread prints each property the same way, and as in Svelte, an
  attribute replaces one with the same name before it. `class:` and `style:` directives are added to whichever `class` and `style` win. It skips functions, `on*` event
  handlers and keys that aren't attribute names.
- **Blocks.** `if`, `each` (also over iterables and array-likes) with `else`, `key`,
  `snippet`, `@render`, `@const` and `@debug` work as in Svelte. `key` only renders its
  children. `@render` takes a call, such as `@render row(item)`; its result isn't escaped.
- **await.** A template that uses `await` compiles to an `async` function. An `await` block
  waits for its value and renders `then` or `catch`; the pending branch isn't rendered.
  Without a `catch` branch, the rejection is thrown.
- **Components.** An upper-case tag calls a function with that name from the data, with
  its attributes as props and its children as a `children` snippet. Snippets among its
  children are passed as props of the same name. The function returns HTML, so another
  render function works as a component:

  ```js
  const Card = compileHtmlFunction(`section.card { h2 '{title}' @render children?.() }`);
  const page = compileHtmlFunction(`Card title="Hi" { p 'Body' }`);
  page({ Card }); // <section class="card"> with the h2 and the p inside
  ```

  A sync template can't render an async component passed in the data; it reports an
  error instead. Components can also come from files (below).
- **Errors.** Expressions are checked when the template is compiled, and an invalid one is
  reported at its node. Expressions must be JavaScript; TypeScript syntax is an error.
  Event handler expressions (`onclick={fn}`), `bind:`, `use:`, transitions, `{@attach}` and
  `svelte:` elements can't be rendered to HTML and are errors.
- **Globals.** `render(data, globals)` takes a second object of names that the template
  and every component it uses can read. A component's attributes and a page's data
  override a global with the same name. Without globals, a component sees only its
  attributes.
- **Trust.** Expressions run as JavaScript, so render only templates you trust.
- **Servers.** `createRenderer` from `@braceml/html/node`, `@braceml/express` (also for
  NestJS) and `@braceml/eleventy` render views from a directory, with caching. See the
  [server guide](server.md).

##### Components from files

`compileHtmlFile(path, { components })` from `@braceml/html/node` compiles a file and
resolves each upper-case tag it uses to a `.braceml` file: `Layout` is the first
`<dir>/Layout.braceml` found in `components` (a directory or a list of them, searched in
order). `compileHtmlFileModule` returns the same as a module, and so does
`braceml page.braceml --module --components <dir>` (repeat `--components` for several
directories).

```svelte braceml
// components/Layout.braceml
html lang=en {
  head > title '{title}'
  body {
    @render children()
    @render footer?.()
  }
}
```

```svelte braceml
// page.braceml
Layout title="Home" {
  h1 'Hello {name}'
  snippet footer() {
    p 'Made with BraceML'
  }
}
```

```js
import { compileHtmlFile } from '@braceml/html/node';

const render = compileHtmlFile('page.braceml', { components: 'components' });
render({ name: 'Ada' });
```

- A component file is a template like any other. Its attributes are its data, its children
  are the `children` snippet and snippets among its children are props, exactly as for a
  component passed in the data.
- Each file is compiled once into the same function or module as the page, so the module
  still needs nothing at run time. Components may use other components, and themselves.
- A name found on disk is never read from the data. A name that isn't found still is.
- If the page or any component it uses awaits, the whole render function is `async`.
- An error in a component is reported with that file's name and position.
- In the browser, or with sources that aren't files, pass `resolveComponent(name,
  importer)` to `compileHtmlFunction` or `compileHtmlModule`. It returns `{ source,
  filename }` for a name, or nothing to leave the name to the data.

##### Coming from Nunjucks or Pug

BraceML has one composition model for every target: components and snippets. The rest of
the syntax is mapped in [Coming from HTML, Nunjucks or Pug](coming-from.md).

| Nunjucks / Pug | BraceML (html target) |
|---|---|
| `{% include "nav.njk" %}` / `include nav.pug` | `Nav`, with `Nav.braceml` in `components` |
| `{% include %}` with variables in scope | `Nav items={items}`: a component sees only its attributes |
| `{% extends "layout.njk" %}` + `{% block content %}` | `Layout { … }`, and `@render children()` in the layout |
| other named `{% block x %}` | `snippet x() { … }` among the children, `@render x?.()` in the layout |
| `{{ super() }}` / a block's default content | `if x { @render x() } else { … }` in the layout |
| `{% macro card(title) %}` / `mixin card(title)` | `snippet card(title) { … }`, or a `Card.braceml` file |
| `caller()` / `block` inside a mixin | the `children` snippet |
| `{% set x = … %}` / `- var x = …` | `@const x = …` |

#### 5.2 svelte

This target produces Svelte 5 markup.

- Blocks map to `{#if}`, `{#each}`, `{#await}`, `{#key}` and `{#snippet}`. `switch`
  becomes an `{#if}` chain.
- Components without children are self-closing (`<Spinner />`).
- `class={e}` on an element becomes `class={[e]}`, with the selector classes first in the
  array, because Svelte prints a bare `false` as the class `false`. On a component it stays
  `class={e}`.
- `@const x = $derived(…)` (or `$derived.by`, `$state`, `$state.raw`) prints the declaration tag
  `{const x = $derived(…)}` (Svelte 5.56 or later); other targets report the rune as an error.
- Inside `svg`, elements without children are self-closing too (`<path d="…" />`), as SVG
  is usually written. The content of `foreignObject` is HTML, so the HTML rule applies
  there again: `<div></div>`.
- In `.svelte` files, put the markup in `<template lang="braceml">` and use the
  preprocessor from `@braceml/svelte`. Type-check them with `braceml check`, which runs
  `svelte-check` on compiled copies (see the [Svelte guide](svelte.md#type-checking)).
  The block ends at the `</template>` where a node could start: one inside an
  expression, a comment or an `@html` string doesn't end it. A `</template>` in a text
  doesn't end it either, but the page then holds a stray `</template>` that Svelte and Vue
  reject, so write `&lt;/template>` in a text. A block inside an HTML comment, a `<script>` or
  a `<style>` is not compiled, and a block without `</template>` is an error when its
  opening tag begins a line; one in the middle of a line, such as `{'<template lang="braceml">'}`, is text.
  The markup around the blocks is not read, so a `<script>` or `<!--` in an expression or an
  attribute value, such as `{'<script>'}`, is taken for a script or a comment and hides the blocks after it.

#### 5.3 react

This target produces a JSX expression.

- In `.jsx` and `.tsx` files, put the markup in a `` braceml`…` `` tagged template and use
  the Vite plugin from `@braceml/react/vite`. A template has no `${}` holes.
- HTML attribute names become React names (`class` to `className`, `for` to `htmlFor`,
  `onclick` to `onClick`). A `style` string becomes an object. On a component, only
  `class` is renamed.
- Quoted values with `{expr}` become template literals.
- `class={e}` and `class:name` become `className={cx(…)}`, with `cx` from `@braceml/react`,
  which joins class values as clsx does. `style:name` merges into `style`. `bind:this` becomes
  `ref`. Other Svelte directives are errors, and so are names that aren't valid in JSX.
  Next to a spread, as in Svelte, the spread's `className` and `style` are the base the directives are added
  to, unless a `class` or `style` is written after the spread; that needs the spread to be a name or a member
  chain (`{...props}`, `{...a.b}`), and anything else is an error.
- `{@attach fn}` becomes `ref={fn}`. Several attachments, or attachments with `bind:this`,
  become one ref callback that runs each and cleans each up.
- `if` and `switch` become conditional expressions and `each` becomes
  `[...(collection ?? [])].map(…)`, so it loops over arrays and iterables such as a `Map` or a `Set`,
  and TypeScript types the items of a union of arrays. An array literal becomes `.map()` and an
  array-like object, `{ length: 3 }`, `Array.from(…)`. Astro prints `Array.from(collection, …)`.
  An `each` without a key is keyed by position.
- A generic snippet becomes `const row = <T,>(item: T) => …`, which needs a `.tsx` file.
- Type arguments on a component are printed as written: `List<User>` is `<List<User>>`.
- `key` becomes a keyed `Fragment`. `await` becomes the `Await` component from
  `@braceml/react`.
- `snippet` and `@const` become `const` declarations in the enclosing function. A snippet
  that is a direct child of a component becomes a prop of that component.
- `@render children()` becomes `{children}`, because children are a value in React.
- `@html` becomes `dangerouslySetInnerHTML` on its parent. It must be the only child of
  an HTML element.
- Whitespace at the ends of a text node is kept. Line breaks between nodes are not, as
  in JSX.

#### 5.4 angular

This target produces an Angular 17+ template. See the [Angular guide](angular.md).

- `if`, `each` and `switch` become `@if`, `@for` and `@switch`. `else` on an `each` becomes
  `@empty`. A `case` with several values makes the `switch` an `@if` chain.
- An `each` without a key tracks `$index`. `@for` can't destructure, so an array or object
  pattern is an error, and so is a collection written as an object (`{ length: 3 }`).
  Generic snippets are errors.
- `snippet row(user)` becomes `<ng-template #row let-user="user">`, and `@render row(u)` an
  `ngTemplateOutlet` with the context `{ user: u }`: arguments are matched to the
  snippet's parameters by name. `@render children()` becomes `<ng-content />`.
- `@const` becomes `@let` (Angular 18.1). `@html` becomes `[innerHTML]` on its parent and
  must be its only child.
- `'Hi {name}'` becomes `Hi {{ name }}`. A literal `{`, `}` or `@` in text is printed as an
  entity. An ICU message, a `{…}` that starts with a name, a comma and `plural`, `select`
  or `selectordinal`, is printed as it is.
- `x={e}` becomes `[x]="e"`, and `x="a {e}"` becomes `x="a {{ e }}"`. Names with a dash,
  and all names inside `svg`, are bound as `attr.x`. `class={e}`, `class:x` and `style:x`
  become `[class]`, `[class.x]` and `[style.x]`. `[class]` takes a string, an object, or an
  array of class names, but not every clsx value: a falsy array entry becomes a class
  (`"false"`), a nested array is joined with commas, an array entry with a space is dropped,
  and a bare `false` throws in development. Write `on ? 'b' : ''` or `{ b: on }` instead of
  `on && 'b'`.
- Angular's own `(event)`, `[prop]`, `[(model)]`, `*directive` and `#ref` pass through.
  `onclick={fn}` and `bind:` are errors that suggest them.
- `await`, `key`, `@debug`, spreads, `{@attach}`, `use:`, `transition:`, `svelte:` elements,
  `doctype` and upper-case tags are errors. Components are written by their selector.
- `braceml check` type-checks the templates with `ngc` and reports errors at the
  `.braceml` file.
- `braceml build <dir> -t angular` writes `x.component.html` next to each
  `x.component.braceml`. `--source-map` adds `x.component.html.map`.

#### 5.5 vue

This target produces a Vue 3 template. See the [Vue guide](vue.md).

- `if`, `else if` and `else` become `v-if`, `v-else-if` and `v-else`, and `each` becomes
  `v-for` with `:key`. The directive goes on the branch's element when there is exactly
  one, and on a `<template>` around the branch otherwise. `switch` becomes a `v-if` chain.
- `else` on an `each` becomes a following `v-if` that is true when the collection is empty:
  its `length`, its `size` (a `Map` or a `Set`), its keys (an object) or its value (a number). A collection written as an
  object (`{ length: 3 }`) becomes `Array.from(…)`, because `v-for` over an object loops over
  its values. Generic snippets are errors. `key` puts `:key` on its
  only element. `svelte:element this={tag}` becomes `<component :is="tag">`.
- A snippet that is a direct child of a component becomes `<template #name="{ a }">`.
  `@render children()` becomes `<slot />`, and `@render name(a)` becomes
  `<slot name="name" v-bind="{ a }" />`, so arguments must be names. Other snippets are
  errors. Vue's `component` element is a known tag, so `component :is="view"` works too.
- `@html` becomes `v-html` on its parent and must be its only child.
- `'Hi {name}'` becomes `Hi {{ name }}`.
- `x={e}` becomes `:x="e"`, `x="a {e}"` a template literal, `onclick={fn}` `@click="fn"`
  and `{...props}` `v-bind="props"`. `class`, `class:x`, `style` and `style:x` merge into
  `class`, `:class`, `style` and `:style`. With a spread, a `style` written after it and `style:` directives are
  printed after `v-bind`, so they win over the spread's, as in Svelte. Vue merges a spread's `class` with the element's.
  `bind:value`, `bind:checked` and `bind:group`
  become `v-model`, `bind:x` on a component `v-model:x`, and `bind:this` `ref`.
- Vue's own `@event`, `:prop`, `v-*` and `#slot` attributes pass through.
- `await`, `@const`, `@debug`, `{@attach}`, `use:`, `transition:`, other `svelte:`
  elements and `doctype` are errors.
- In `.vue` files, put the markup in `<template lang="braceml">` and use the Vite plugin
  from `@braceml/vue/vite`. The block is found as in `.svelte` files. `braceml check`
  type-checks them with `vue-tsc`.

#### 5.6 astro

This target produces the markup of an `.astro` component, the part after the frontmatter.
See the [Astro guide](astro.md).

- Blocks become expressions, as in the react target: `if` and `switch` a `? :` chain,
  `each` `Array.from(…)` without keys, `@const` and snippets `const`s in a function around the
  rest. `await` becomes an async function that Astro awaits; its pending branch isn't
  rendered. `key` and `@debug` are errors.
- Attribute names stay as written. `x="a {e}"` becomes a template literal, because Astro
  doesn't read `{…}` inside quotes. Selector classes, `class={e}` and `class:x` merge into
  `class:list`, and `style:x` into a `style` object. Astro keeps the first of two attributes with one name, so
  on an element a spread's `class` and `style` are taken out of it and the element's own is merged with them as in
  Svelte: a spread after `class=` replaces it, one before it doesn't, and `class:` and `style:` are added to the
  result. Merging reads the spread twice, so a spread next to a directive must be a name or a member chain (`{...props}`,
  `{...a.b}`), or it is an error. A component is printed as written.
- `@html raw` becomes `<Fragment set:html={raw} />` anywhere, or `set:html` on its parent
  when it is the only child. `doctype html` prints `<!DOCTYPE html>`.
- `@render children()` and `@render name()` become `<slot />` and `<slot name="name" />`,
  and `@render name(a)` `Astro.slots.render('name', [a])`. A snippet in a component becomes
  a slot: plain content in `<Fragment slot>`, or, with parameters, a function in
  `<template slot>`. A snippet elsewhere is a local function. Generic snippets are errors.
- `svelte:element this={tag}` becomes a dynamic tag.
- Astro's `client:*`, `server:*`, `set:*`, `is:*`, `define:vars`, `class:list`, `slot` and
  `transition:*` pass through. Event handlers on elements, `bind:`, `use:`, `{@attach}` and
  `ref` are errors, because the markup is never hydrated; on a component, an island, event
  props pass through.
- In `.astro` files, put the markup in `<template lang="braceml">` and add the integration
  from `@braceml/astro`. The block is found as in `.svelte` files, and a block in the
  frontmatter is not compiled either.


#### 5.7 What each target supports

`ok` compiles; `error` is a BraceML error that says what to write instead. `html` is `compileHtml`, a static page that reads no
data; `render` is a render function, such as `compileHtmlFunction` and the server renderers. The messages are in
`tests/support.ts`, which a test runs for every cell, and this table is written from it with `pnpm support:update`.

<!-- support:start -->
| Construct | Section | html | render | svelte | react | angular | vue | astro |
|---|---|:---:|:---:|:---:|:---:|:---:|:---:|:---:|
| `if, else if, else` | 4.1 | error | ok | ok | ok | ok | ok | ok |
| `each` | 4.2 | error | ok | ok | ok | ok | ok | ok |
| `each with index and key` | 4.2 | error | ok | ok | ok | ok | ok | ok |
| `each with else` | 4.2 | error | ok | ok | ok | ok | ok | ok |
| `each with an object pattern` | 4.2 | error | ok | ok | ok | error | ok | ok |
| `each with an array pattern` | 4.2 | error | ok | ok | ok | error | ok | ok |
| `each without as` | 4.2 | error | ok | ok | ok | ok | ok | ok |
| `each over an array-like` | 4.2 | error | ok | ok | ok | error | ok | ok |
| `await with then and catch` | 4.3 | error | ok | ok | ok | error | error | ok |
| `await then` | 4.3 | error | ok | ok | ok | error | error | ok |
| `key` | 4.4 | error | ok | ok | ok | ok | ok | error |
| `snippet` | 4.5 | error | ok | ok | ok | ok | error | ok |
| `snippet in a component` | 4.5 | error | ok | ok | ok | error | ok | ok |
| `generic snippet` | 4.5 | error | ok | ok | ok | error | error | error |
| `@render` | 4.6 | error | ok | ok | ok | error | ok | ok |
| `@html` | 4.6 | error | ok | ok | ok | ok | ok | ok |
| `@const` | 4.6 | error | ok | ok | ok | ok | error | ok |
| `@const with a rune` | 4.6 | error | error | ok | error | error | error | error |
| `@debug` | 4.6 | error | ok | ok | ok | error | error | error |
| `switch` | 4.7 | error | ok | ok | ok | ok | ok | ok |
| `defer` | 4.8 | error | error | error | error | ok | error | error |
| `@props` | 4.9 | error | ok | error | error | error | error | error |
| `@preview` | 4.10 | ok | ok | ok | ok | ok | ok | ok |
| `class: directive` | 2.2 | error | ok | ok | ok | ok | ok | ok |
| `style: directive` | 2.2 | error | ok | ok | ok | ok | ok | ok |
| `style: directive with |important` | 2.2 | error | ok | ok | error | error | error | error |
| `bind:value` | 2.2 | error | error | ok | error | error | ok | error |
| `onclick={fn}` | 2.2 | error | error | ok | ok | error | ok | error |
| `use: action` | 2.2 | ok | error | ok | error | error | error | error |
| `transition:` | 2.2 | ok | error | ok | error | error | error | ok |
| `{@attach fn}` | 2.2 | error | error | ok | ok | error | error | error |
| `a spread` | 2.2 | error | ok | ok | ok | error | ok | ok |
| `an attribute shorthand` | 2.2 | error | ok | ok | ok | ok | ok | ok |
| `a filter` | 3.5 | ok | ok | ok | ok | ok | ok | ok |
| `a component` | 2.1 | ok | ok | ok | ok | error | ok | ok |
| `a member component` | 2.1 | ok | ok | ok | ok | error | ok | ok |
| `svelte:element` | 2.1 | error | ok | ok | ok | error | ok | ok |
| `doctype` | 2.5 | ok | ok | error | error | error | error | ok |
<!-- support:end -->

### 6. Errors

Every error reports the line and column, and shows a code frame. Examples:
unclosed `{`, unexpected `}`, `else` without `if`, an unterminated string, and a
construct the selected target does not support.

Compilers stop at the first error. The language server reports every syntax error in a
template: after an error it skips the broken node, with its children when its line opens
a block, and goes on at the next line.

### 7. Conformance

`spec/fixtures/<case>/` contains `input.braceml` plus one `expected.<target>` file per
target that supports the case. Expected `react` files hold the output of `compileReact`.
Every target package must pass all fixtures that have an expected file for it. If a
fixture has an `error.<target>.txt` file, compiling it for that target must fail with an
error message that contains the file's text.
