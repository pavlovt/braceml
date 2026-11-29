# BraceML compared with other template languages

This page compares BraceML with the template languages it is most often measured against,
lists the features they have and BraceML lacks, and turns the ones that fit into a
roadmap. The Svelte-specific gaps are tracked separately in [roadmap.md](roadmap.md). This
page is about the language as a whole, the `html` target, rules borrowed from XML and new
framework targets.

Written against `@braceml/core` 0.4, plus the html render functions (C6) and components
from files (C7) that are in the next release. Statements about BraceML were checked by compiling with
the CLI; statements about other languages describe their documented behavior.

- [What BraceML is for](#what-braceml-is-for)
- [The languages compared](#the-languages-compared)
- [One template in each language](#one-template-in-each-language)
- [Feature matrix](#feature-matrix)
- [What BraceML already does better](#what-braceml-already-does-better)
- [Roadmap](#roadmap)
- [XML](#xml)
- [Angular and Vue targets](#angular-and-vue-targets)
- [Considered and not recommended](#considered-and-not-recommended)
- [Order](#order)

## What BraceML is for

Every proposal below is judged against these goals:

1. **An HTML replacement.** Anything you can write in HTML you can write in BraceML, and
`braceml convert` gets you there from existing HTML.
2. **One syntax for several frameworks.** The same template compiles to HTML, Svelte 5 and
React. Control flow and expressions belong to the target framework. BraceML doesn't add a
runtime or its own expression language.
3. **No guessing.** Text is quoted, `{` has one meaning, and indentation doesn't matter, so
a template can be pasted, reformatted or written by an LLM without changing its meaning.

Two consequences follow. A feature that only makes sense with BraceML's own runtime, such as
filters, sandboxing or template inheritance, has to earn its place in the `html` target
alone. A feature that every target can print, such as `switch`, fits naturally.

## The languages compared

| Language | Family | Runs | Why it is here |
|---|---|---|---|
| **Nunjucks** / Jinja2 / Twig | Tags inside HTML (`{% %}`, `{{ }}`) | Server or build, at runtime | The default static and server template engine in JS (Eleventy) and Python. Sets expectations for layouts, includes, macros and filters. |
| **Pug** | Indentation, selectors | Compiled to a JS function | BraceML's closest relative: `tag#id.class(attrs)`, no closing tags. Also used in Vue SFCs. |
| **Haml** / **Slim** | Indentation, selectors | Ruby | The origin of the selector style. Slim has `doctype`, inline `tag: child` and whitespace markers. |
| **Marko** | HTML with a concise mode | Compiled for server and browser | A selector-style concise syntax that compiles to a framework, with blocks as tags. |
| **templ** | Braces around children, Go code | Compiled to Go | The other brace-based HTML language. Typed components. |
| **Handlebars** / Mustache | Logic-less tags | Runtime | Partials and helpers, `~` whitespace control. |
| **Liquid** | Tags inside HTML | Runtime, sandboxed | Templates written by end users (Shopify, Jekyll). |
| **Blade** | Directives inside HTML | Compiled to PHP | Components with named slots, attribute merging, `@push` stacks. |
| **Angular** templates (17+) | HTML with `@if { }` blocks | Angular compiler | Brace-based control flow, very close to BraceML's blocks. A possible target. |
| **Vue** templates | HTML with `v-` attributes | Vue compiler | A possible target. Vue users already use Pug for shorter templates. |
| **Svelte**, **JSX** | HTML with `{#if}` / JS | Framework compilers | BraceML's current targets, for reference. |
| **KDL** | Brace-based documents | Data | A brace-based XML alternative. Relevant to the XML question. |

## One template in each language

A list of users with an empty state:

```svelte
ul {
  each users as user (user.id) {
    li '{user.name}'
  } else {
    li 'No users'
  }
}
```

Nunjucks:

```jinja
<ul>
  {% for user in users %}
    <li>{{ user.name }}</li>
  {% else %}
    <li>No users</li>
  {% endfor %}
</ul>
```

Pug:

```pug
ul
  each user in users
    li= user.name
  else
    li No users
```

Marko (concise mode):

```marko
ul
  for|user| of=input.users
    li -- ${user.name}
```

templ:

```templ
templ Users(users []User) {
  <ul>
    for _, u := range users {
      <li>{ u.Name }</li>
    }
  </ul>
}
```

Angular:

```html
<ul>
  @for (user of users; track user.id) {
    <li>{{ user.name }}</li>
  } @empty {
    <li>No users</li>
  }
</ul>
```

Vue:

```html
<ul>
  <li v-for="user in users" :key="user.id">{{ user.name }}</li>
  <li v-if="!users.length">No users</li>
</ul>
```

Blade:

```blade
<ul>
  @forelse ($users as $user)
    <li>{{ $user->name }}</li>
  @empty
    <li>No users</li>
  @endforelse
</ul>
```

Notes:

- Pug and BraceML are the only two without closing tags *and* without HTML tag syntax.
Pug pays for it with significant indentation and three ways to write text (`li text`,
`| text`, `li.` + block). BraceML has one: a quoted string.
- Angular's control flow is braces after a keyword, like BraceML. The `@for … @empty`
block is BraceML's `each … else` with different words. This is why an Angular target is
cheap (see [Angular and Vue targets](#angular-and-vue-targets)).
- templ shows that braces around children work without quoting text, but then text and
code are told apart by the Go parser. BraceML can't do that across three targets, which is
why text stays quoted.

## Feature matrix

✓ supported, ~ partly or with a workaround, ✗ missing, — not applicable.

### Document and output

| Feature | Nunjucks | Pug | Slim/Haml | Marko | Angular | Vue | BraceML |
|---|---|---|---|---|---|---|---|
| `doctype` | in HTML | `doctype html` | `doctype html` / `!!!` | in HTML | — | — | ✓ `doctype html` (html target) |
| Void elements without closing tag | in HTML | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| Self-closing empty elements (`<path/>`) | in HTML | `path/` | ✓ | ✓ | ✓ | ✓ | ~ inside `svg` in the svelte target (C10) |
| XML mode | ✓ (no HTML knowledge) | `doctype xml` | ✓ | ✗ | ✗ | ✗ | ✗ (out of scope, see [XML](#xml)) |
| Processing instructions, CDATA | in text | in text | in text | ✗ | ✗ | ✗ | ~ raw text |
| Whitespace control | `{%-` `-%}` | none (a known pain point) | `<` `>` markers / `'` | ✓ | `preserveWhitespaces` | condense | ✓ only the spaces inside quotes |
| Pretty or minified output | — | `pretty` option (deprecated) | option | — | — | — | indent only |
| Escaping of `{expr}` output | autoescape | `#{}` escaped, `!{}` raw | `=` / `==` | ✓ | ✓ | ✓ | by the target framework; escaped by html render functions |

### Text

| Feature | Nunjucks | Pug | Slim/Haml | Marko | Angular | Vue | BraceML |
|---|---|---|---|---|---|---|---|
| Text syntax | free text | after tag, `\|`, `.` block | after tag, `\|` | `--` | free text | free text | always quoted |
| Inline element inside text | HTML | `#[strong x]` | HTML | HTML | HTML | HTML | raw HTML in the string |
| Multi-line text | ✓ | `.` block | `\|` block | ✓ | ✓ | ✓ | ✓ `'''` strings, indentation removed |
| Raw / verbatim block | `{% raw %}` | `.` block | filters | ✓ | `ngNonBindable` | `v-pre` | text is printed as written |
| Embedded languages (Markdown) | filter tag | `:markdown-it` | `:markdown` | ✗ | ✗ | ✗ | ✗ (planned, C5a) |
| i18n markers | extensions | ✗ | ✗ | ✗ | `i18n` attribute | plugins | passthrough attributes |

### Control flow

| Feature | Nunjucks | Pug | Slim/Haml | Marko | Angular | Vue | BraceML |
|---|---|---|---|---|---|---|---|
| if / else if / else | ✓ | ✓ | Ruby | ✓ | ✓ | ✓ | ✓ |
| Loop with empty branch | `for … else` | `each … else` | ✗ | ✗ | `@empty` | ✗ | ✓ `each … else` |
| Loop over object entries | `for k, v in obj` | `each v, k in obj` | Ruby | `for of / in` | ✗ | `(v, k) in obj` | ~ `each Object.entries(o) as [k, v]` |
| Loop metadata (`first`, `last`, `count`) | `loop.*` | ✗ | Ruby | ✗ | `$first` `$last` `$count` … | ✗ | ~ index only |
| Numeric range | `range(n)` | ✗ | Ruby | `for from to` | ✗ | `v-for="n in 10"` | ~ `each { length: n }, i` (roadmap 2.2) |
| switch / case | ✗ (if chains) | `case` / `when` | Ruby | ✗ | `@switch` / `@case` | ✗ | ✓ `switch` / `case` |
| while | ✗ | `while` | Ruby | `while` | ✗ | ✗ | ✗ |
| Async | `asyncEach` | ✗ | ✗ | `await` tag | `@defer`, `async` pipe | `Suspense` | ✓ `await` |
| Local variable | `set` | `- var x` | Ruby | `const`, `let` | `@let` | ✗ | ✓ `@const` |
| Keyed re-render | — | — | — | ✗ | ✗ | `:key` | ✓ `key` |

### Composition

| Feature | Nunjucks | Pug | Slim/Haml | Marko | Angular | Vue | BraceML |
|---|---|---|---|---|---|---|---|
| Components | macros | mixins | partials | ✓ | ✓ | ✓ | ✓ (target framework; `.braceml` files or functions in the data for html render functions) |
| Reusable local markup | `macro` | `mixin` | — | `<define>` | `ng-template` | ✗ | ✓ `snippet` |
| Passing a body to it | `call` / `caller()` | `block` in mixin | `yield` | `renderBody` | `ng-content` | slots | ✓ snippets as children |
| Named slots | ✗ | ✗ | `content_for` | attribute tags `@header` | `select` | `#name` | ✓ snippets |
| Include a file | `include` | `include` | `render` | `<include>` | — | — | ✓ html: `Nav` resolves to `Nav.braceml` (C7) |
| Layouts / inheritance | `extends` + `block` | `extends` + `block` | layouts | ✗ | — | — | ✓ html: a `Layout` component with snippets (C7) |
| Attribute pass-through and merge | ✗ | `&attributes` | `*{}` splat | `...attrs` | ✗ | `$attrs` | ✓ spread, class merge |
| Conditional classes | in expressions | in expressions | hashes | ✓ | `[class.x]` | `:class` | ✓ `class:x`, object, array |
| Push to `<head>` from a child | ✗ | ✗ | `content_for` | ✗ | — | — | ✓ `svelte:head` (svelte only) |

### Expressions

| Feature | Nunjucks | Pug | Slim/Haml | Marko | Angular | Vue | BraceML |
|---|---|---|---|---|---|---|---|
| Expression language | own (Python-like) | JS | Ruby | JS | own (TS subset) | JS subset | JS of the target |
| Filters / pipes | `\| upper` | ✗ (JS) | ✗ | ✗ | `\| date` | ✗ (removed in Vue 3) | ✗ (JS calls) |
| Sandbox for untrusted templates | partial | ✗ | ✗ | ✗ | ✗ | ✗ | ✗ |
| Inline code statements | ✗ | `- code` | `- code` | `$ code` | ✗ | ✗ | ✗ (by design) |

### Tools

| Feature | Nunjucks | Pug | Marko | Angular | BraceML |
|---|---|---|---|---|---|
| Formatter | community | community | ✓ | ✓ (Prettier) | ✓ `braceml fmt`, Prettier plugin |
| HTML → language converter | — | html2pug | ✗ | — | ✓ `braceml convert` |
| Language server | ✗ | ✗ | ✓ | ✓ | ✓ (no expression intelligence yet) |
| Type-checking templates | ✗ | ✗ | ✓ | ✓ strict templates | ✓ Svelte, Vue and Angular, with `braceml check` |
| Source maps | ✗ | ✓ | ✓ | ✓ | ✓ |
| Runs without a build | ✓ | ✓ | ✗ | ✗ | ✓ html render functions (`compileHtmlFunction`) |

## What BraceML already does better

These are worth keeping in mind before borrowing anything:

- **No indentation rules.** Pug, Slim and Haml break when a block is pasted at the wrong
depth. BraceML's meaning doesn't change with indentation, and the formatter fixes it.
- **Text is unambiguous.** Pug decides whether `p foo` is text by position, and needs `|`
for text after an element. In BraceML every string is quoted, so there is one rule.
- **Typos are errors.** An unknown tag fails to compile, which catches `p {name}`. Pug
happily emits `<name>`.
- **One template, three frameworks.** Pug, Slim and Haml are tied to one runtime. Marko
and templ are tied to their own framework.
- **The tools exist.** A converter from HTML, a formatter, source maps, a language server
and `llms.txt` for assistants. Most of the indentation languages have only some of these,
and few have a converter.

## Roadmap

Each item lists what it changes per target and tool, as in [roadmap.md](roadmap.md).
Columns: **html**, **svelte**, **react** are the targets, **fmt** the formatter, **LS** the
language server, **grammar** the VS Code grammar, **conv** the HTML converter.

### Tier 1: small language additions for every target

#### C1. `doctype`. Done, in the next release

```braceml
doctype html
html lang=en {
  head {
    meta charset=utf-8
    title 'Home'
  }
  body > main 'Hello'
}
```

Today `!doctype html` is a parse error and `doctype` is an unknown tag, so a full HTML page
can't be written in BraceML. Pug and Slim both use `doctype html`. Rule: `doctype` at the
start of a node takes the rest of the line. `doctype html` prints `<!DOCTYPE html>`; any
other value is printed as `<!DOCTYPE value>`.

| html | svelte | react | fmt | LS | grammar | conv |
|---|---|---|---|---|---|---|
| prints it | error: use `app.html` | error | keeps the line | completion | keyword | reads `<!DOCTYPE>` |

#### C2. Whitespace between text and inline elements (playground bug 3). Done, in the next release

```svelte
p {
  'No closing tags, and '
  strong 'text is always quoted'
  '.'
}
```

Today each child goes on its own line, so the browser shows a space before the period. Pug
has the same problem and users work around it with `| ` lines. Haml added `<` and `>`
markers, which nobody remembers. Nunjucks added `{%-`.

Proposal: no new syntax. When a children block contains a text node, the printer writes
the whole block on one line, so the output has exactly the whitespace the strings contain.
This matches what the source says: the spaces are inside the quotes. React already behaves
this way.

| html | svelte | react | fmt | LS | grammar | conv |
|---|---|---|---|---|---|---|
| printer | printer (shared) | no change | no change | none | none | none |

Fixture outputs that mix text and elements change, so `pnpm fixtures:update` and a review
of each changed file are part of the work.

#### C3. Comment out a node: `/-`. Done, in the next release

```braceml
ul {
  li 'Home'
  /-li 'Old link'
  /-if beta {
    li 'Beta'
  }
}
```

From KDL. `/-` at the start of a node drops that whole node, including its children,
`else` branches and multi-line head. Today you must find the matching `}` and wrap the
range in `/* */`, which then shows up in the output as an HTML comment, or prefix every
line with `//`.

| html | svelte | react | fmt | LS | grammar | conv |
|---|---|---|---|---|---|---|
| parser drops it | same | same | keeps `/-` and formats the node | dims it | comment scope for the node | none |

The formatter needs the node in the AST (as a `comment` with the parsed node) so it can
format and keep it, while the printers skip it.

#### C4. `switch`. Done, in the next release

```braceml
switch status {
  case 'loading' { Spinner }
  case 'error', 'offline' { p.error 'Try again' }
  default { p 'Done' }
}
```

Pug, Angular, Blade and Liquid have it. Without it you write an `if` chain that repeats the
subject. Each `case` takes one or more comma-separated expressions, compared with `===`.

| html | svelte | react | fmt | LS | grammar | conv |
|---|---|---|---|---|---|---|
| error (as other blocks) | `{#if status === 'loading'}…{:else if …}` | chained `? :` | new block | keywords | keywords | none |

The subject is evaluated once per `case` in the Svelte output. That only matters for an
expression with side effects, and the spec should say so. A future Angular target prints
`@switch` directly.

#### C5. Indented multi-line strings. Done, in the next release

```braceml
pre > code '''
  const x = 1
  if (x) {
    run()
  }
  '''
```

Strings may already span lines, but their indentation is part of the text, so the
formatter can't re-indent a block that contains one, and `pre` content has to start at
column 1. Triple-quoted strings (as in Python, Swift and Kotlin) remove the indentation of
the closing `'''` from every line, and the newline after the opening quotes. Inside them,
`'` needs no escape.

| html | svelte | react | fmt | LS | grammar | conv |
|---|---|---|---|---|---|---|
| prints the dedented text | same | template literal (keeps newlines) | can re-indent | none | string scope | uses it for `pre` |

#### C5a. Markdown blocks

```braceml
article.prose > markdown '''
  # Hello {user.name}

  Read the [guide](/docs) before you **start**.

  ```js
  const x = { a: 1 }
  ```
  '''
```

Long prose is where BraceML is weakest: every sentence with a link or a bold word becomes
quoted strings and inline elements, which is also where playground bug 3 shows. Svelte has
mdsvex and React has MDX, each for one framework. The BraceML playground's guide,
brace-cms content and Kvesto's help text are all prose of this kind.

Rule: `markdown` at the start of a node takes one string, usually triple-quoted (C5),
because Markdown depends on indentation. The compiler converts the Markdown to HTML at
compile time, then reads that HTML into ordinary BraceML nodes with the parser
`@braceml/convert` already has. The result is printed like any other markup:

- Every target works, with no Markdown code at run time: Svelte gets markup and React gets
JSX. Escaping, the formatter and source maps behave as for other nodes.
- `{expr}` is an expression in prose only, never in code spans or fenced code blocks,
because the Markdown is parsed first and its code is known. Documentation examples are
full of `{ }`, so this matters.
- Raw HTML in the Markdown passes through, as text is printed as written today.
- No components inside the Markdown (MDX's complexity). Use BraceML around it: a `markdown`
block, a `Callout { … }`, then another `markdown` block.
- The Markdown parser is an option, `markdown: (source) => html`, so `@braceml/core` stays
free of dependencies. A small `@braceml/markdown` package supplies markdown-it as the
default, and the Svelte preprocessor, the React Vite plugin and the CLI accept it.
Without the option, a `markdown` node is an error that names the package.

| html | svelte | react | fmt | LS | grammar | conv |
|---|---|---|---|---|---|---|
| nodes from the HTML | same | same (JSX) | keeps the string, re-indents it (C5) | keyword completion | Markdown injected into the string | none |

Later, the same option can support inline Markdown in normal text (`p md'Read the
**docs**'`).

*Done when:* a fixture with headings, lists, links, an `{expr}` in prose, `{ }` in a code
span and a fenced code block passes in all three targets; the React output renders with
`renderToStaticMarkup`; and a page of the playground guide is moved to a `markdown` block.

### Tier 2: the `html` target as a template engine

Plain `compileHtml` is static: no expressions, no blocks, no other files. That covers
hand-written pages and Vue or Angular templates, but not the jobs Nunjucks, Pug and EJS do:
a server rendering a page from data, an email, a static site generator, a sitemap. C6 closes
most of that gap with render functions; C7 and C8 finish it.

#### C6. Render functions. Done, in the next release

Implemented as `compileHtmlFunction` and `compileHtmlModule` in `@braceml/html` and
`--module` in the CLI; the behavior is specified in `docs/language.md` 5.1. Beyond the plan
below, an upper-case tag calls a component passed in the data, so C7 only has to find
`Card.braceml` on disk.

```ts
import { compileHtmlFunction } from '@braceml/html';

const render = compileHtmlFunction(source); // (data) => string
render({ users });
```

Like `pug.compile`: the template becomes a JS function. Blocks, `{expr}` in text and
attributes, snippets, `@const` and `@html` all work, with the same meaning they have in
Svelte. `{expr}` output is HTML-escaped and `@html` is raw. The compiled function can be
written to a file by the CLI, so no BraceML code runs in production.

Decisions this needs:

- **Scope.** Data is available as plain names (`users`, not `data.users`), compiled with
a destructured parameter list from the names the template uses.
- **Trust.** Expressions are JavaScript, so templates must be trusted, as with Pug and EJS.
BraceML doesn't try to be Liquid. The docs say so.
- **Await.** `await` makes the function async. A template without it stays synchronous.

| html | svelte | react | fmt | LS | grammar | conv |
|---|---|---|---|---|---|---|
| new printer in `@braceml/html` | no change | no change | none | none | none | none |

The static `compileHtml` stays, and keeps reporting blocks as errors.

#### C7. Components from files, instead of `include` and `extends`. Done, in the next release

Implemented as `compileHtmlFile` and `compileHtmlFileModule` in `@braceml/html/node`, a
`resolveComponent` option for `compileHtmlFunction` and `compileHtmlModule`, and
`--components <dir>` in the CLI. The behavior, and the "Coming from Nunjucks or Pug"
table, are in `docs/language.md` 5.1. Components are compiled into the page's module, so
it still needs no BraceML code at run time, and a page becomes async when a component it
uses awaits.

```svelte
// layout.braceml
html lang=en {
  head { title '{title}' }
  body {
    @render children()
  }
}
```

```svelte
// page.braceml
Layout title="Home" {
  h1 'Hello'
}
```

Nunjucks and Pug compose pages with `include` and `extends` + `block`. BraceML already has a
composition model that every target shares: components and snippets. So in the `html`
target an upper-case tag is resolved to a file (`Layout` → `Layout.braceml`, resolved from
a `components` option), its attributes become its data, and its children become the
`children` snippet. Named blocks are snippets passed as children, the same as in Svelte.

One concept then covers all targets, and nothing needs to be learned twice. The cost is
that a Nunjucks user looks for `extends` and doesn't find it, so the html guide needs a
"Coming from Nunjucks or Pug" section with the equivalents.

C6 already calls components passed in the data. What remains is resolving the name to a
file, compiling it and passing it in.

#### C8. Integrations for servers and static sites. Done, in the next release

`createRenderer` in `@braceml/html/node` (views by name, cached, recompiled when a view or
one of its components changes outside production), `@braceml/express` (Express and NestJS)
and `@braceml/eleventy`. Hono needs no package: `c.html()` takes the promise `render`
returns. Render functions gained a second argument, `globals`, that components can read
too, so layouts can use site-wide values. Specified in `docs/language.md` 5.1, with
`docs/server.md` and four example apps. brace-cms has no server-rendered pages yet, so the
examples took its place as the first users.

### Tier 3: rules borrowed from XML

BraceML doesn't support XML as an output format. It borrows the few XML rules that make
HTML templates safer. See [XML](#xml) below for what was considered and why the rest stays
out.

#### C9. Unique attributes. Done, in the next release

Specified in `docs/language.md` 2.2.

XML requires every attribute name to appear once on an element. HTML only says so: a
browser keeps the first value and drops the rest without a warning. BraceML used to pass
duplicates through:

```braceml
a#home id=start href=/ href=/home 'Home'
```

printed `<a id="home" id="start" href="/" href="/home">`. The Svelte compiler then rejected
it (`attribute_duplicate`) and pointed at the generated markup, and the html target shipped
it.

The parser makes a repeated attribute name an error in every target, at the second
occurrence:

- `#id` counts as an `id` attribute, so `a#home id=start` is an error.
- Selector classes and one `class` attribute still merge, as now. A second `class`
attribute is an error.
- Directives count by their full name: `class:on` twice is an error, `class:on` next to
`class:off` is not.
- `on:` and `use:` directives may repeat, because Svelte runs each handler and action.
- Spreads (`{...props}`) and attachments aren't counted, because their names are only
known at run time.

| html | svelte | react | fmt | LS | grammar | conv |
|---|---|---|---|---|---|---|
| through the parser | through the parser | through the parser | none | a diagnostic, through the parser | none | none |

The formatter parses too, so it reports the duplicate instead of reformatting the file.

#### C10. Self-closing SVG in the Svelte target. Done, in the next release

Specified in `docs/language.md` 5.2. Inside `svg`, the Svelte target prints empty elements as `<path d="…" />` instead of
`<path d="…"></path>`, which is how SVG is written in XML and in Svelte code. Output only;
both forms mean the same. Inside `foreignObject` the content is HTML again, so the usual
rules apply there.

### Tier 4: new targets

The construct-by-construct mapping is in [Angular and Vue targets](#angular-and-vue-targets).
This section is the plan: shared groundwork first, then one target at a time. Each phase
ends with a "done when" check, and the next phase doesn't start until it passes.

Neither target changes the language, so the parser, the formatter and the grammar need no
work beyond what is listed. Both targets print HTML-like markup, so they build on
`printer.ts` like html and svelte, not on the JSX printer.

#### C10a. Groundwork for both targets. Done, in the next release

`MarkupDialect` and `MarkupContext` in `printer.ts`, `splitInterpolation` and `splitList` in
`interpolation.ts`, and the target registry in `tests/targets.ts`. A fixture can skip a
target's validity check with a `<target>.no-check` file, as `framework-passthrough` does for
Angular, whose parser rejects Vue's `:disabled`.

1. **Target hooks in the markup printer.** `printer.ts` decides target behavior with
`svelteOnly()` checks and inline Svelte syntax. Move each per-target decision (how a
block, a special tag, an expression attribute, a directive and text interpolation are
printed) behind one `MarkupDialect` object, with the html and svelte dialects holding
today's code. Behavior doesn't change.
*Done when:* every fixture passes unchanged and `pnpm typecheck` is clean.
2. **A shared interpolation splitter.** `splitInterpolation(value)` in core returns the
literal and `{expr}` parts of a text or quoted attribute value. It skips quotes and
braces inside an expression, so it also gives playground bug 2 a fix point. React keeps
its own `interpolate()` for now; switching it over is a separate cleanup.
*Done when:* unit tests cover nested braces, strings and template literals in
expressions, and a `'` inside `{…}`.
3. **`@html` on the parent.** Angular (`[innerHTML]`) and Vue (`v-html`) both need the rule
the React target already has: `@html` must be the only child of an HTML element, and is
printed as an attribute on it. The dialect gets a hook for it.
4. **A fixture harness that knows more targets.** `tests/fixtures.test.ts` and
`scripts/update-fixtures.ts` read the target list from one place, and each target can
register a validity check, like the existing Svelte compile check.
*Done when:* adding a target is one line in each file.

#### C11. Angular target. Done, in the next release

Specified in `docs/language.md` 5.4, with `docs/angular.md` and `examples/todo-angular`.
Additions to the plan below: names inside `svg` are bound as `attr.x`, because SVG
attributes aren't properties; `@render x()` without arguments needs no snippet in the same
template, so a `TemplateRef` input works; and the language server still checks `.braceml`
files with the Svelte rules.

**Package.** `@braceml/angular`, exporting `compileAngular(source, options)` with the usual
`filename`, `indent` and `allowUnknownTags` options. Output is Angular 17+ template syntax.
`@const` needs Angular 18.1 (`@let`).

**Printing**, following the mapping table:

- Blocks: `if` → `@if (…) { } @else if (…) { } @else { }`. `each` →
`@for (x of xs; track key; let i = $index) { } @empty { }`. Angular requires `track`,
so an `each` without a key tracks `$index`, as the React target keys by position.
`@for` can't destructure, so an array or object pattern is an error that suggests
`@let` inside the loop. `switch` (C4) → `@switch`.
- `snippet row(user) { }` → `<ng-template #row let-user="user">`, and
`@render row(u)` → `<ng-container *ngTemplateOutlet="row; context: { user: u }" />`.
Parameters are matched to context keys by name, so the call stays positional in
BraceML. Typed parameters are an error for now. `@render children()` →
`<ng-content />`.
- `@const y = e` → `@let y = e;`, and `@html raw` → `[innerHTML]="raw"`.
- `await`, `key`, `@debug`, spreads, `{@attach}`, `use:`, `transition:` and `svelte:*`
elements are errors that name the Angular equivalent where there is one.
- Text: `'Hi {name}'` → `Hi {{ name }}`. A literal `{`, `}` or `@` in text is printed as
`&#123;`, `&#125;` or `&#64;`, which Angular 17+ requires.
- Attributes: `x={e}` → `[x]="e"`, `x="a {e}"` → `x="a {{ e }}"`, `class:on={c}` →
`[class.on]="c"`, `style:color={v}` → `[style.color]="v"`, and `class={e}` →
`[class]="e"` next to the static `class`, which Angular merges. `onclick={fn}` and
`bind:value={v}` are errors that suggest `(click)="fn($event)"` and `[(ngModel)]="v"`.
Angular's own `(event)`, `[prop]` and `[(model)]` attributes pass through unchanged, as
in the html target.
- Components: Angular templates use selectors (`app-card`), which are already valid
lower-case custom-element names. An upper-case tag is an error suggesting the selector.

**Integration.** Angular's builder has no template preprocessor hook, so the first version
generates files. A new CLI command, `braceml build <dir> -t angular [--watch]`, writes
`x.component.html` next to each `x.component.braceml`, and the component keeps using
`templateUrl`. `ng serve` reloads when the generated file changes. The guide tells users to
git-ignore the generated files. Errors from the Angular compiler point at the `.html` file;
mapping them back is part of C13.

**Tests.** Each existing fixture gets an `expected.angular` or `error.angular.txt`, plus new
fixtures for `@for` tracking, ng-template snippets, entity escaping and the error hints.
The validity check parses each `expected.angular` with `parseTemplate()` from
`@angular/compiler`, a new dev dependency.

**Docs and tools.** A row in the target table and section 5.4 in `docs/language.md`, a new
`docs/angular.md` guide, an Angular section in `docs/llms.txt` (then `pnpm agents:update`),
`-t angular` in the CLI help, and the target note in AGENTS.md. The language server needs
nothing, because `.braceml` files are already supported.

*Done when:* all fixtures pass, every `expected.angular` parses, and a sample Angular app
built with `ng build` renders a list, a form and a component with a projected template.

#### C12. Vue target. Done, in the next release

Specified in `docs/language.md` 5.5, with `docs/vue.md` and `examples/todo-vue`.
Additions to the plan below: a snippet named `children` becomes `#default`, `bind:x` on a
component becomes `v-model:x`, and the Vite plugin wraps the Vue plugin's hot-update read,
so hot reload sees compiled markup. The Prettier plugin needed no change: Prettier's Vue
printer already hands `<template lang="braceml">` to it by language name.

**Package.** `@braceml/vue`, exporting `compileVue(source, options)`, and
`@braceml/vue/vite`, a plugin that runs before `@vitejs/plugin-vue` and replaces
`<template lang="braceml">` in `.vue` files with compiled markup. It reuses the padding
trick and `joinWithMap` from the Svelte preprocessor, so line numbers stay right. Output is
Vue 3 template syntax.

**Printing**, following the mapping table. Vue puts control flow on elements rather than in
blocks, which is the main difference from every other target:

- `if` / `else if` / `else` → `v-if` / `v-else-if` / `v-else` on the branch's element when
the branch is exactly one element, otherwise on a `<template>` around it. The printer
emits the branches as adjacent siblings, which Vue requires.
- `each xs as x, i (x.id)` → `v-for="(x, i) in xs"` with `:key="x.id"`, on the single
child element or on a `<template>`. Vue can destructure, so array and object patterns
work. The `else` branch → a following `<template v-if="!xs?.length">`, which evaluates
the collection twice; the guide says so.
- `key x` → `:key="x"` on its single child element, and an error with several children.
- `svelte:element this={tag}` → `<component :is="tag">`.
- A snippet that is a component's child → `<template #name="{ a, b }">`, matching
positional parameters to slot props by name. `@render children()` → `<slot />`, and
`@render name()` → `<slot name="name" />`, with identifier arguments passed as
`v-bind="{ a, b }"`. A snippet used locally has no Vue equivalent and is an error that
suggests a component.
- `@html raw` → `v-html="raw"`. `await`, `@const`, `@debug`, `{@attach}`, `use:` and
`transition:` are errors.
- Text: `'Hi {name}'` → `Hi {{ name }}`.
- Attributes: `x={e}` → `:x="e"`, `x="/u/{id}"` → `:x="`/u/${id}`"`, `onclick={fn}` →
`@click="fn"`, `{...props}` → `v-bind="props"`, `class={e}` → `:class="e"` (Vue takes the
same objects and arrays as Svelte 5), `class:on={c}` and `style:color={v}` merged into
`:class` and `:style` objects, `bind:value` / `bind:checked` / `bind:group` → `v-model`,
and `bind:this={el}` → `ref="el"`. Vue's own `@click`, `:x` and `v-*` attributes pass
through unchanged.

**Files.** `fileKind()` and `findTemplates()` in `templates.ts` learn `.vue`, with the same
`<template lang="braceml">` pattern as Svelte, so `braceml fmt`, the Prettier plugin and the
language server work in `.vue` files. The VS Code grammar injects BraceML into
`<template lang="braceml">` in Vue files, as it does in Svelte files.

**Tests.** `expected.vue` or `error.vue.txt` per fixture, new fixtures for each row above
that differs from Svelte (directives on elements, the `<template>` fallback, slot props),
and a Vite plugin test like the React one. The validity check compiles each
`expected.vue` with `compileTemplate()` from `@vue/compiler-sfc`, a new dev dependency.

**Docs.** A target table row and section 5.5 in `docs/language.md`, `docs/vue.md`, a Vue
section in `docs/llms.txt` (then `pnpm agents:update`), `-t vue` in the CLI, and AGENTS.md.

*Done when:* all fixtures pass, every `expected.vue` compiles, and a sample Vite + Vue app
renders the same list, form and slot examples as the Angular sample.

#### C13. Type-checking for the new targets. Done, in the next release

`braceml check` works in Vue and Angular projects as it does in Svelte ones (C16):

- **Vue.** A project that depends on `vue` is copied to `.braceml-check/` with each
  `<template lang="braceml">` block compiled, and the project's `vue-tsc` checks the copy
  (`--build` when the tsconfig has `references`, `--noEmit` otherwise).
- **Angular.** A project with `angular.json` needs no copy, because Angular reads the
  generated `.component.html` files. `braceml check` writes them, runs `ngc --noEmit` on
  the tsconfig `angular.json` builds with, and maps each error in a template back to its
  `.braceml` file. ngc has no watch mode that reads templates again, so `--watch` runs the
  whole check again on a change.
- Both dialects now mark where each expression, attribute and header value starts, like
  the svelte target, so an error maps back to its own column. A bound attribute's mark sits
  on its name after the generated `:` or `[`, where the checkers report a prop.

A Vue language plugin for Volar, which this entry first proposed, would also give the
editor template errors, completion and hover. It belongs with roadmap 4.2, expressions in
the language server.

#### C15. Astro

Astro has two kinds of components, and BraceML needs different work for each.

**Islands work today.** Svelte, Vue and React components in an Astro site are compiled by
those frameworks' Vite plugins, so the existing integrations apply: `braceml()` in
`svelte.config.js` for `@astrojs/svelte`, and `braceml()` from `@braceml/vue/vite` or
`@braceml/react/vite` in Astro's `vite.plugins`. What is missing is a documented and tested
setup.

**`.astro` components need a new target.** Their markup is JSX-like and is rendered on the
server only, so it is closer to the react printer than to the markup printer, but with HTML
attribute names and no keys:

| BraceML | Astro |
|---|---|
| `p 'Hi {name}'` | `<p>Hi {name}</p>` |
| `x={e}` | `x={e}` |
| `x="/u/{id}"` | ``x={`/u/${id}`}`` (Astro doesn't interpolate inside quotes) |
| `.a class={e} class:on={c}` | `class:list={['a', e, { on: c }]}` |
| `style:color={c}` | `style={{ color: c }}` |
| `{...props}` | `{...props}` |
| `if a { … } else { … }` | `{a ? (<>…</>) : (<>…</>)}` |
| `each xs as x, i { … } else { … }` | `{xs.length > 0 ? xs.map((x, i) => (<>…</>)) : (<>…</>)}`; keys are dropped |
| `switch` | a `? :` chain |
| `await p { … } then v { … } catch e { … }` | an async expression that Astro awaits; the pending branch isn't rendered, as in html render functions |
| `@html raw` | `<Fragment set:html={raw} />`, anywhere, not only as the only child |
| `@const y = e` | a `const` in a function expression around the rest of the block, as in the react target |
| `snippet row(u) { … }` as a component child | `<template slot="row">{(u) => (<>…</>)}</template>`; `children` is the default slot, written as the function itself |
| `snippet row(u) { … }` elsewhere | a local function, as in the react target |
| `@render children()` | `<slot />`; with arguments, `<Fragment set:html={Astro.slots.render('default', [u])} />` |
| `@render footer()` | `<slot name="footer" />` |
| `@render row(u)` | `<Fragment set:html={Astro.slots.render('row', [u])} />` |
| `svelte:element this={tag}` | `<Tag>`, with `const Tag = tag` around it |

- Astro's own directives pass through: `client:*`, `server:*`, `set:html`, `set:text`,
  `is:raw`, `is:inline`, `define:vars`, `class:list`, `slot` and `transition:*`. Astro's
  `transition:name` is its view transitions, not Svelte's `transition:`, so in this target
  `transition:` passes through instead of being an error.
- `onclick={fn}`, `bind:`, `use:` and `{@attach}` are errors: `.astro` markup is never
  hydrated. The message suggests a `<script>` tag or an island.
- `key` and `@debug` are errors (Astro has no keyed re-render; `@debug` could later map to
  `<Debug>` from `astro:components`).
- `doctype html` works: Astro pages are whole documents.
- A literal `{` or `}` in text is printed as `{'{'}` or `{'}'}`.

**Integration.** `.astro` files keep their `---` frontmatter, and the markup goes in a
`<template lang="braceml">` block, as in `.svelte` and `.vue` files. A Vite plugin,
`@braceml/astro/vite`, replaces the block before Astro's compiler sees the file, with the
padding trick and `joinWithMap` from the Svelte preprocessor so that errors keep their
lines. An Astro integration, `@braceml/astro`, adds the plugin and documents itself in
`astro.config.mjs`:

```js
import { defineConfig } from 'astro/config';
import braceml from '@braceml/astro';

export default defineConfig({ integrations: [braceml()] });
```

```astro
---
import Layout from '../layouts/Layout.astro';
const posts = await getCollection('blog');
---
<template lang="braceml">
  Layout title="Blog" {
    each posts as post {
      PostCard post={post}
    }
  }
</template>
```

**Phases**, each with a check, and the next one doesn't start until it passes:

1. **Check the mapping against Astro 7.** It was written from earlier Astro versions.
   Confirm with `@astrojs/compiler` 4 and Astro 7's docs: promises in expressions, function
   slots with `Astro.slots.render`, `class:list` merging, and how `<template>` in an `.astro`
   file is treated. Adjust the table, and decide whether the Vite plugin or Astro's compiler
   runs first in dev and in a build.
   *Done when:* a hand-written `.astro` file for each table row compiles with Astro 7.
   Done, with Astro 7.4.12: every row compiles and renders as the table says, with one
   change. A function inside `<Fragment slot="row">` is rendered without its arguments, so
   a snippet passed to a component is `<template slot="row">{(u) => …}</template>`, which
   Astro renders without the `<template>` tag. `set:html` takes the promise
   `Astro.slots.render` returns. A Vite plugin with `enforce: 'pre'` sees the raw `.astro`
   source before Astro's compiler, in `astro build` and in `astro dev`, so phase 4 needs no
   other hook. Quoted values aren't interpolated (`href="/u/{id}"` stays as written), and
   `transition:name` adds Astro's view-transition scope.
2. **Islands.** Done. A docs section in the Svelte, Vue and React guides and an
   `examples/astro-islands` site with one island per framework, all in BraceML.
   *Done when:* the site builds with `astro build` and each island hydrates in the browser.
3. **The astro target.** `@braceml/astro` exporting `compileAstro(source, options)`, a
   printer that shares the expression handling of the react printer and prints HTML
   attribute names. `expected.astro` or `error.astro.txt` for every fixture, new fixtures
   for each row of the table, and a validity check in `tests/targets.ts` that runs each
   `expected.astro` through `@astrojs/compiler` (a new dev dependency).
   *Done when:* all fixtures pass and every `expected.astro` compiles.
   Done. The astro printer extends the react one, which now names its target in errors and
   can leave out keys. A function slot is used only for a snippet with parameters; one
   without is plain content in `<Fragment slot>`, which `<slot name>` renders. Generic
   snippets are errors, because Astro's compiler reads `<T,>` in markup as a tag.
4. **Vite plugin and integration.** `@braceml/astro/vite` and the integration, with source
   maps, and hot reload in `astro dev`.
   *Done when:* a test transforms an `.astro` file and maps a line back, and an
   `examples/astro-site` blog (the same blog as the server examples, with content
   collections and a Svelte island) builds and renders.
   Done. Astro compiles `.astro` files in its own `pre` transform, which comes before a user
   plugin's, so the plugin's `transform` hook is ordered `pre`. A file with a query is
   transformed too; Astro's `?astro&type=…` sub-requests come from its compiled output. In
   `astro dev`, an edit to a BraceML block shows on the next request.
5. **Tools.** Done. `fileKind` and `findTemplates` learn `.astro`, so `braceml fmt`, the language
   server (with the Astro rules) and the VS Code grammar work in `.astro` files. `-t astro`
   in the CLI.
   *Done when:* format, diagnostics and grammar tests cover an `.astro` file.
6. **Docs.** `docs/astro.md` in the shape of the other guides, section 5.6 in
   `docs/language.md`, `llms.txt`, the README, the playground's docs page, CHANGELOG and
   changesets.

**Risks.** Astro's language server and `astro check` won't read the BraceML block, so
template expressions lose type checking and completion, as in `.svelte` and `.vue` files.
If Astro's compiler turns out to run before Vite transforms in dev, phase 4 needs a
different hook, such as a frontmatter marker that a custom `load` handles.

### Tier 5: tools learned from others

- **Type-checking** (Angular strict templates, Marko, templ): `braceml check` from
[roadmap.md](roadmap.md) 4.1, done as C16 below. The same mirror-and-map approach
applies to Vue (`vue-tsc`) and Angular (`ngc`), as C13.
- **Error recovery in the language server.** One parse error currently hides the rest of
the file. Marko and Angular report several. The parser could resync at the next line
that starts a node. Done: `parse(source, { errors })` collects them, and the language
server shows each one.
- **A "Coming from …" page** for Nunjucks, Pug and HTML users, with a table per language
like the Svelte table in `llms.txt`. Documentation only, and it makes C7's choice visible.
Done: [coming-from.md](coming-from.md).

#### C16. `braceml check` for Svelte. Done, in the next release

`svelte-check` doesn't run preprocessors, so a `.svelte` file with a
`<template lang="braceml">` block gets one parse error and no template type errors
(playground bug 4, brace-cms). `braceml check` runs `svelte-check` on compiled copies of
the files and reports its diagnostics at the BraceML source.

```sh
braceml check            # in a Svelte or SvelteKit project
braceml check --watch
```

**How it works.**

1. Find the project root (the nearest `svelte.config.js`) and its `tsconfig.json`.
2. Write a mirror of the project to `node_modules/.braceml/check/`: every `.svelte` file
   with a BraceML block gets the block compiled by the Svelte preprocessor, and every other
   source file is copied, so relative imports resolve the same way. Inside
   `node_modules`, bare imports still resolve from the project.
3. Write a `tsconfig.json` in the mirror that extends the project's one and points
   `rootDirs` and SvelteKit's `$lib` and `$app` paths at the mirror. In a SvelteKit
   project, `svelte-kit sync` runs first and its generated `.svelte-kit/` types are copied
   unchanged.
4. Run `svelte-check --output machine-verbose --workspace <mirror>` from the project's own
   `svelte-check` (a peer dependency, not a dependency of `@braceml/cli`).
5. Map each diagnostic in a compiled block back through the preprocessor's source map
   (`printMarkupTracked` offsets) to the line and column in the BraceML block. Diagnostics
   outside the blocks keep their position. Print them in `svelte-check`'s human format,
   with the original file paths, and exit with its exit code.

**Phases**, each with a check:

1. **Source map coverage.** Every construct the svelte target prints needs an offset back
   to its source: expressions in text, attributes, block headers, `@const` and `@render`.
   `tests/sourcemap.test.ts` gets a case per construct.
   *Done when:* a type error placed in each construct maps back to its own column.
2. **Mirror and run.** `check` in `@braceml/cli`, using the preprocessor and `fileKind`
   from core. Unchanged files are not rewritten, so `--watch` stays fast.
   *Done when:* in `examples/sveltekit`, a wrong prop type and a misspelled variable in a
   BraceML block are each reported at the right line and column, and a clean project
   exits with 0.
3. **Watch mode and the playground.** `--watch` updates the mirror on change and passes
   `--watch` to `svelte-check`. The playground's `check` script becomes `braceml check`.
   *Done when:* the playground passes `braceml check` in CI.
4. **Docs.** A "Type-checking" section in `docs/svelte.md`, the CLI's help, the README,
   CHANGELOG and a changeset.

**Risks.** `svelte-check` may report a diagnostic at a position the printer produced with
no source offset, such as a generated attribute; those map to the start of the node. A
SvelteKit project's aliases come from `.svelte-kit/tsconfig.json`; if extending it from the
mirror doesn't resolve `$lib`, phase 2 writes the paths out instead. The language server
(roadmap 4.2) can later reuse the mirror for completion and hover in expressions.

**What changed from the plan.**

- The mirror is `.braceml-check/` in the project, with a `.gitignore` of `*`, because
  `svelte-check` skips every file under `node_modules`. Bare imports still resolve, from
  the project's `node_modules` one level up.
- Copying the project as it is keeps relative paths in `tsconfig.json` and
  `.svelte-kit/tsconfig.json` working, so no paths are written out. Only `rootDirs` is: in
  a SvelteKit project the mirror gets `tsconfig.braceml.json`, which extends the copied
  `tsconfig.json` and points `rootDirs` at the mirror, because SvelteKit 3 writes its
  tsconfig to `node_modules/$app` with `rootDirs` pointing at the project.
- SvelteKit 3 can keep its config in `vite.config`, so the project root is also a
  directory whose `package.json` depends on `svelte`.
- Source maps gained columns: the svelte target marks where each expression, attribute and
  tag name starts, and `originalOffset` maps a position back with its distance from the
  mark, so a diagnostic in the middle of an expression keeps its own column.

#### C14. Filters as function-call sugar (proposal, not scheduled)

Nunjucks, Liquid and Twig users reach for `{{ title | upper }}`. BraceML can't use `|`,
because it is JavaScript's bitwise or and Angular's pipe. A filter can instead be sugar for
a function call, written with an operator that isn't valid JavaScript, so the compiler
removes it and no target sees new semantics:

```svelte braceml
p '{title -> upper}'                     // upper(title)
p '{post.date -> date("short")}'         // date(post.date, "short")
p '{body -> strip -> truncate(120)}'     // truncate(strip(body), 120)
a href={slug -> url} 'Read more'         // url(slug)
```

- **The operator.** `a -> b` is a syntax error in JavaScript today, and no TC39 proposal
uses it. `|>` was the other candidate, but the pipeline proposal (stage 2) may claim it.
In the Angular target `|` stays Angular's pipe and passes through, so both can be used.
- **Where it splits.** Only at the top level of `{…}` in text and quoted values and of
`attr={…}`: strings, template literals and brackets are skipped, as `splitInterpolation`
already does. `x-->y` is `x--` and `>`, so `->` counts only when no `-` comes before it.
- **Calls.** `x -> f` is `f(x)`, and `x -> f(a, b)` is `f(x, a, b)`: the value is the first
argument, as in Nunjucks. A filter that isn't a name or a call is an error.
- **Where filters come from.** Nothing is registered per target. A filter is a function in
scope: imported in `<script>` (Svelte, Vue), in module scope (React), a component method
(Angular), or in the data or the renderer's `globals` (html render functions, C8).
- **Cost.** It reverses the "Filters / pipes" row of [Considered and not
recommended](#considered-and-not-recommended), and it is a syntax change: a spec section, a
fixture, the parser (one rewrite of expressions before printing), the formatter, the
grammar and the language server.

| html | svelte | react | angular | vue | fmt | LS | grammar | conv |
|---|---|---|---|---|---|---|---|---|
| through the parser | through the parser | through the parser | through the parser | through the parser | keeps `->` | highlight, completion | `->` operator | none |

## XML

**Should BraceML support XML?** No. BraceML is an HTML replacement, and an XML output mode
would be a second set of printing rules in both html printers, with its own syntax for
processing instructions. Instead, BraceML borrows the XML rules that make HTML templates
safer (C9, C10).

Most of what XML could offer is already there:

| XML feature | In BraceML |
|---|---|
| Every element is closed, and a malformed document is an error, not repaired | ✓ braces always close, and the parser stops on an error |
| Case-sensitive names | ✓ `linearGradient` and `foreignObject` are kept as written |
| Namespaced names (`atom:link`, `xlink:href`, `xmlns:x`) | ✓ pass through |
| Entities and `<![CDATA[…]]>` | ✓ text is printed as written |
| `xml:space="preserve"` | ✓ whitespace inside `pre`, `textarea` and quotes is kept |
| `XInclude` | ✓ components (C7) |
| Unique attribute names | ✓ (C9) |
| Self-closing empty elements (`<path/>`) | ✓ for SVG in the svelte target (C10) |

Out of scope:

- An XML output mode, `<?xml?>` and other processing instructions. Sitemaps and feeds
can be written with any XML tool, or as a JS template string.
- Rejecting a bare `&` or `<` in text. Text is printed as written so that it can hold
entities and inline HTML, and browsers accept a lone `&`.
- DTDs, schemas, entity declarations, XSLT and XPath.

## Angular and Vue targets

**Should BraceML support Angular?** Yes, and it is the cheaper of the two, because Angular's
control flow (17+) is already brace-based.

| BraceML | Angular | Vue |
|---|---|---|
| `if a { } else if b { } else { }` | `@if (a) { } @else if (b) { } @else { }` | `v-if`, `v-else-if`, `v-else` on the elements, `<template>` around several |
| `each xs as x, i (x.id) { } else { }` | `@for (x of xs; track x.id; let i = $index) { } @empty { }` | `<template v-for="(x, i) in xs" :key="x.id">` plus a `v-if` for the empty branch |
| `switch` (C4) | `@switch` / `@case` / `@default` | `v-if` chain |
| `await p { } then v { } catch e { }` | error, or `@if (p \| async; as v)` without `catch` | error, or `<Suspense>` |
| `key x { }` | error | `<template :key="x">` |
| `snippet row(u) { }` | `<ng-template #row let-u>` | error, except as a component child |
| `@render row(u)` | `<ng-container *ngTemplateOutlet="row; context: { $implicit: u }" />` | error |
| snippet as a component child | `<ng-template #name>` passed to the component | `<template #name="{ u }">` |
| `@const y = x * 2` | `@let y = x * 2;` (18.1+) | error |
| `@html raw` | `[innerHTML]="raw"` on the parent | `v-html="raw"` on the parent |
| `@debug x` | error | error |
| `'Hi {name}'` | `Hi {{ name }}` | `Hi {{ name }}` |
| `attr={x}` | `[attr]="x"` | `:attr="x"` |
| `attr="a {x}"` | `attr="a {{ x }}"` | `:attr="` + template literal + `"` |
| `{...props}` | error | `v-bind="props"` |
| `onclick={fn}` | error: write `(click)="fn()"` | `@click="fn"` |
| `bind:value={v}` | error: write `[(ngModel)]="v"` | `v-model="v"` |

Angular and Vue attribute syntax (`(click)`, `[x]`, `@click`, `:x`, `v-model`) already
passes through the html target unchanged, and keeps doing so in both new targets, so the
table only lists what BraceML itself must translate.

Things to watch:

- **Escaping.** Since Angular 17, a literal `{`, `}` or `@` in a template must be written as
an entity. The Angular target must escape them in text, because BraceML text may contain
them freely.
- **Expressions.** Angular expressions are a TypeScript subset with pipes. BraceML passes
them through, so `'{date | date:"short"}'` works with no BraceML support for pipes.
- **Integration.** Angular has no template preprocessor hook, so the simplest integration
is generated `.component.html` files, written by a CLI watch mode and git-ignored. Vue's
SFC compiler takes `<template lang="…">` for languages it knows, and a Vite transform
before `@vitejs/plugin-vue` handles the rest, like `@braceml/react/vite` does.

Which first: Angular's mapping is closer (blocks, snippets and `@let` all have
equivalents), but Vue users already accept a non-HTML template syntax, since Pug in `.vue`
files is common. Vue is the bigger audience, Angular the smaller amount of work.

## Considered and not recommended

| Feature | From | Why not |
|---|---|---|
| Significant indentation | Pug, Slim, Haml | Braces exist so that pasting and reformatting never change meaning. |
| Filters / pipes (`x \| upper`) | Nunjucks, Liquid, Angular | Every target already has functions. `\|` is JavaScript's bitwise or. Angular pipes pass through anyway. C14 proposes `x -> upper` as sugar for `upper(x)` instead. |
| Template inheritance (`extends`, `block`) | Nunjucks, Pug, Twig | C7 covers it with components and snippets, the model all targets share. Two composition models would be one too many. |
| A sandboxed expression language | Liquid, Handlebars | BraceML would need its own expression parser and runtime, against goal 2. |
| Inline code statements (`- code`) | Pug, Slim, EJS | Logic belongs in `<script>`. `@const` covers derived values. |
| Loop metadata (`loop.last`, `$first`) | Nunjucks, Angular | Svelte and React have no equivalent, and `@const last = i === xs.length - 1` covers it. The Angular target could expose `$first` etc. through `@const`. |
| `while` | Pug, Marko | No target framework has it in templates. |
| Whitespace markers (`<`, `>`, `-`) | Haml, Slim, Nunjucks | C2 makes the quotes decide, with no extra syntax. |
| Inline tags in text (`#[strong x]`) | Pug | Raw HTML in the string already works and is plain HTML. A second syntax for the same thing would need its own quoting rules. |
| Emmet multiplication (`li*3`) | Emmet | `each { length: 3 }` (roadmap 2.2) covers it. |

## Order

1. **C1–C5 are done**, in the next release. They are specified in `docs/language.md`.
2. **C5a Markdown blocks**, now that C5 is in. It adds a package and a dependency, so it
needs its own approval.
3. **C7 file components, then C8 integrations.** C6 is done, so the `html` target is a
runtime template engine; these two make it practical for whole sites.
4. **C9 unique attributes** and **C10 self-closing SVG** are done, in the next
release.
5. **C10a groundwork, C11 Angular and C12 Vue are done**, in the next release. They were
   built one target at a time. Angular goes
first because its blocks map one to one, which tests the printer hooks on the easy
case; Vue then adds the directive-on-element mapping. C13 follows each release.
6. **C15 Astro**, starting with islands, which need only docs and an example, then the
   astro target. Its plan starts by checking the mapping against Astro 7.
7. **Tier 5.** The "Coming from …" page, error recovery, C16 `braceml check` and C13 (the
   same check for Vue and Angular) are done, in the next release.

