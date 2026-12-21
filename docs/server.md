# Using BraceML on a server

This guide shows how to render BraceML pages on a server, the way you would use Nunjucks,
Pug or EJS: with Express, NestJS or Hono, or as a static site with Eleventy. The same
templates compile for Svelte, React, Angular and Vue, so a component can move between a
server page and an app.

```svelte braceml
// views/home.braceml
Layout title="Posts" {
  h1 'Posts'
  each posts as post (post.slug) {
    PostCard post={post}
  } else {
    p.muted 'No posts yet.'
  }
}
```

```js
// server.js
app.engine('braceml', braceml());
app.set('view engine', 'braceml');
app.get('/', (req, res) => res.render('home', { posts }));
```

Templates are compiled to JavaScript functions once, and kept. Output is HTML-escaped.

## Setup

You need Node 20 or later.

### Express

```sh
npm i @braceml/express
```

```js
import express from 'express';
import { braceml } from '@braceml/express';

const app = express();
app.engine('braceml', braceml());
app.set('view engine', 'braceml');
app.set('views', './views');

app.get('/', (req, res) => res.render('home', { title: 'Hi' }));
```

`res.render('home')` renders `views/home.braceml`. The data is everything Express passes to
a view: `app.locals`, `res.locals` and the object given to `res.render`. Errors in a
template go to Express's error handling, like any other error.

### NestJS

Nest's default platform is Express, so the Express engine works as is:

```sh
npm i @braceml/express
```

```ts
// main.ts
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { braceml } from '@braceml/express';
import { AppModule } from './app.module.js';

const app = await NestFactory.create<NestExpressApplication>(AppModule);
app.engine('braceml', braceml());
app.setViewEngine('braceml');
app.setBaseViewsDir('views');
await app.listen(3000);
```

```ts
// posts.controller.ts
@Controller()
export class PostsController {
  @Get()
  @Render('home')
  home() {
    return { posts };
  }
}
```

`app.setLocal('site', 'Blog')` sets a value every view can read. To render a page for an
error, use an exception filter that calls `response.status(404).render('not-found', …)`.
Nest's Fastify platform isn't supported, because `@fastify/view` accepts only the engines
it knows.

### Hono

Hono has no view engines, and needs no adapter: `createRenderer` returns a promise of the
HTML, and `c.html()` takes it.

```sh
npm i @braceml/html hono
```

```js
import { Hono } from 'hono';
import { createRenderer } from '@braceml/html/node';

const { render } = createRenderer({ views: './views', globals: { site: 'Blog' } });
const app = new Hono();

app.get('/', (c) => c.html(render('home', { posts })));
app.notFound((c) => c.html(render('not-found', { path: c.req.path }), 404));
```

`createRenderer` reads files, so it needs a runtime with a file system: Node, Bun or Deno.
On Cloudflare Workers, precompile the templates instead (see
[Precompiling](#precompiling)). Any other framework, such as Fastify or Koa, can use
`createRenderer` the same way.

### Eleventy

```sh
npm i -D @braceml/eleventy
```

```js
// eleventy.config.js
import braceml from '@braceml/eleventy';

export default function (eleventyConfig) {
  eleventyConfig.addPlugin(braceml, { globals: { site: 'Blog' } });
}
```

`.braceml` files become pages, front matter works as usual, and the whole data cascade is
available by name: `page`, `collections`, `title` and so on. Components are found in
`_includes`.

A `.braceml` layout prints the page with `@html content`, so pages in any language,
Markdown included, can use it:

```svelte braceml
---
layout: base.braceml
---
article {
  h1 '{title}'
  @html content
}
```

## Writing views

The [language reference](language.md) covers the full syntax, and section 5.1 the html
target's render functions. This section covers what you'll use most on a server.

### Data and expressions

A view reads its data by plain names: `posts`, not `data.posts`. Expressions are
JavaScript, and their output is HTML-escaped:

```svelte braceml
h1 'Hello {user.name}'
a href="/users/{user.id}" '{user.name}'
p '{formatDate(post.date)} · {post.tags.join(", ")}'
```

`null` and `undefined` print nothing. `attr={value}` prints `attr` for `true`, nothing for
`false`, `null` or `undefined`, and `attr="value"` otherwise.

A name that is in neither the data nor the globals is `undefined`, so a typo prints nothing.
With `strict: true` it throws instead, naming the view or component file:

```js
const renderer = createRenderer({ views, strict: process.env.NODE_ENV !== 'production' });
```

It checks what a page reads while it renders, so a branch that isn't taken isn't checked. `?.`,
`??` and `typeof` don't make a missing name allowed. For a value that is sometimes left out,
such as a component's optional attribute or snippet, declare it with `@props`, which reads as
`undefined` when it isn't passed, or always pass it. A prop can have a type, `title as string`, which
`braceml check` uses ([Checking views](#checking-views)).

To print trusted HTML, such as Markdown you rendered, use `@html`:

```svelte braceml
article {
  @html post.body
}
```

### Layouts and components

An upper-case tag is a component: `Layout` is `Layout.braceml`, found in the views
directory (Express, NestJS, Hono) or in `_includes` (Eleventy). Its attributes are its
data, and its children are the `children` snippet.

```svelte braceml
// views/Layout.braceml
doctype html
html lang=en {
  head {
    title '{title} · {site}'
    link rel=stylesheet href=/style.css
  }
  body {
    @render children()
    @render footer?.()
  }
}
```

```svelte braceml
// views/about.braceml
Layout title="About" {
  h1 'About'
  snippet footer() {
    p 'Thanks for reading.'
  }
}
```

| Nunjucks                             | BraceML                                  |
|--------------------------------------|------------------------------------------|
| `{% extends "layout.njk" %}`         | `Layout { … }`, and `@render children()` in the layout |
| `{% block footer %}`                 | `snippet footer() { … }`, and `@render footer?.()` |
| `{% include "nav.njk" %}`            | `Nav items={items}`                      |
| `{% macro card(x) %}`                | `snippet card(x) { … }` or `Card.braceml` |
| `{% set x = … %}`                    | `@const x = …`                           |
| `{{ x \| safe }}`                    | `@html x`                                |
| `{{ x \| upper }}`                   | `'{upper(x)}'`, with `upper` in `globals` |

### Globals

A component sees only its attributes, plus globals. Put the values that every page and
layout needs there: the site name, the current user, helper functions.

| Where           | Globals come from                                       |
|-----------------|---------------------------------------------------------|
| `createRenderer` | the `globals` option, plus the third argument of `render(name, data, globals)` |
| Express, NestJS | the `globals` option, and everything Express passes to the view: `app.locals`, `res.locals` and the `res.render` data |
| Eleventy        | the `globals` option                                    |

A component's attributes, and a page's data, override a global with the same name.

### Async data

A view that uses `await` renders asynchronously, and so does a page that uses such a
component:

```svelte braceml
await loadComments(post.id) {
  p 'Loading comments…'
} then comments {
  each comments as comment {
    p '{comment.text}'
  }
}
```

The pending branch isn't rendered on a server, because the page is sent when it is
complete.

### Styles and scripts

Text in `style` and `script` is raw, as in HTML, so CSS and JavaScript can be written in
place with `'''` (see [Text](language.md#3-text)). Nothing there is interpolated: pass a value in
an attribute, such as `script data-config={config}`. Larger files are better linked:

```svelte braceml
link rel=stylesheet href=/style.css
script type=module src=/app.js
```

## Checking views

A component can give its props types, and `braceml check` finds the mistakes that would otherwise
print an empty page:

```svelte braceml
// views/Card.braceml
@props title as string,
       items as import('../types').Item[] = [],
       count? as number
article {
  h2 '{title}'
  each items as item {
    p '{item.name}'
  }
}
```

```sh
braceml check              # in the project, with typescript installed
braceml check --components components --components views
```

A project is a server project when its `package.json` depends on `@braceml/html`, `@braceml/express`
or `@braceml/eleventy`, and on none of svelte, vue, react or Angular (a project that has both is
checked as that framework). `braceml check` compiles every `.braceml` view (not `*.component.braceml`) to
TypeScript in a copy of the project, `.braceml-check/`, and runs the project's own `tsc` on it, with its
`tsconfig.json`, which has to be TypeScript 4.9 or later. It needs `typescript` in the project, and
says so when it is missing. Each error is reported at its place in the `.braceml` file.

What is checked:

- an expression against the declared types: a typo in `item.name`, or `items.length` on a number;
- a default against its type, in `@props`, since a default is read with the types in mind;
- each call of a component that has `@props`, against what it declares: an attribute of the wrong type,
  a required prop that is missing (a typed prop with no `?` and no default), and, when the component has
  no `...rest`, an attribute, class, id or snippet it doesn't declare. A component is looked up as the
  renderer does: in `views/` if there is one (`createRenderer({ components })` can point elsewhere, and
  so can `--components`, which can be given more than once), or else in the folder of the file. In an
  Eleventy project (it depends on `@braceml/eleventy`) it is the `_includes` folder of the input folder,
  which is read from `dir.input` in `eleventy.config.js` (`src/_includes` for `input: 'src'`), and a page's
  front matter is skipped. A
  component that isn't found, or is outside the project, is not checked, and a view that doesn't compile
  is reported on its own;
- the types you write: `import('../types').Item` is resolved from the view, as the project's
  `tsconfig.json` sees it.

What is not: a name that is not declared with `@props` is read from the data or the globals, so it is
`any` (a misspelled one still prints nothing, which `strict` finds when the page renders); the data you
pass to a view from your code; a spread; and an untyped prop, which is `any`. The checker is told not
to report unused names or implicit `any`, since a view is written without declaring its names.
`--unused` is for React projects. With `--watch`, the copy is brought up to date when a view
changes, and every view is compiled again when one is added or removed.

## Caching

Each view is compiled once, with the components it uses, and kept. Outside production
(`NODE_ENV` isn't `production`), a view is compiled again when its file or one of its
components' files has changed, so edits show up on the next request without a restart.

In production, or with `cache: true`, compiled views are kept without checking the files.
Express's `view cache` setting decides this for the Express engine.

## Precompiling

The CLI compiles a page, and every component it uses, into one ES module that needs no
BraceML package at run time:

```sh
npx @braceml/cli views/home.braceml --module --components views -o dist/home.js
```

```js
import render from './dist/home.js';

const html = await render({ posts }, { site: 'Blog' }); // data, globals
```

This suits serverless functions and edge runtimes without a file system.

## Options

`createRenderer(options)` from `@braceml/html/node`, and `braceml(options)` from
`@braceml/express`, take:

| Option             | Default                   | Meaning                                       |
|--------------------|---------------------------|-----------------------------------------------|
| `views`            | (required, `createRenderer` only) | The directory views are looked up in.  |
| `components`       | the views directory       | Directories searched for components, in order. |
| `globals`          | `{}`                      | Names every view and component can read.      |
| `cache`            | on in production          | Keep compiled views without checking files.   |
| `indent`           | two spaces                | Indentation of the generated markup.          |
| `allowUnknownTags` | `false`                   | Accept any lower-case tag name.               |
| `strict`           | `false`                   | Throw on a name that is in neither the data nor the globals. |
| `markdown`         | none                      | `markdown: markdown()` from `@braceml/markdown`, for full Markdown in `md` text. |

The Eleventy plugin takes `components` (default `_includes`; each directory is also watched),
`globals`, `indent`, `allowUnknownTags`, `strict` and `markdown`.

A view name can contain folders (`render('blog/post')`), but it can't leave the views
directory: `render('../secret')` is an error.

## Troubleshooting

**`Unknown element 'name'`.** You most likely wrote an expression without quotes:
`p {name}`. Write `p '{name}'`. Tag names with typos give the same error.

**A component prints nothing for a value the page has.** A component sees only its
attributes and globals. Pass the value as an attribute, `Nav user={user}`, or make it a
global.

**`'x' returned a promise`.** A function in the template is async, but the template
doesn't use `await`. Write `await x() { … } then value { … }`.

**`each needs a list, got number`.** `each` loops over a list, a string, a `Map`, a `Set` or an
array-like; `null` and `undefined` count as empty. A number, a plain object, a boolean or a
function is an error at the `each`, not an empty loop. Loop over `Object.entries(x)` for an object.

**`View not found`.** The name is relative to the views directory, without
`.braceml`. Check the `views` option or `app.set('views', …)`.

**A value in a script or style isn't filled in.** See [Styles and scripts](#styles-and-scripts).

**Where did an error happen?** Errors name the view or component file and the line, and
show the code around it.

## What the renderer trusts

A template is code: it is compiled to JavaScript and runs in your process, so only write views you trust, as with
any template engine. The data is not trusted. It may hold text a visitor typed, and the renderer treats it that way:

- Every `{expr}`, in text and in an attribute, is HTML-escaped. `@html` is printed as it is, so pass it only
  markup you made safe.
- A spread `{...o}` prints the own keys of `o`. A key that is not a valid attribute name (a space, a quote, `<`,
  `>`, `/`, `=`, a control character), a function and an `on…` event handler are dropped, so data can't open a tag or
  add a handler.
- The tag of a dynamic element, `svelte:element this={tag}`, must look like a tag name, and `script` and `style` (in any
  case) are refused with an error: write those elements by name, since a browser doesn't decode entities in them.
  Any other tag from data is printed, so don't let a visitor choose it freely: pick it from a fixed list.
- An object with a numeric `length` from data is a list of that many items, so `{"length":5000000}` from a JSON body
  makes five million in an `each`. Don't pass a visitor's JSON where a list is expected: check that it is an array first.
- Attributes spread from data, `{...attrs}`, are trusted on any element, a dynamic one especially: `iframe srcdoc`,
  `meta http-equiv=refresh` and `base href` are printed as given, and a browser decodes the escaped `srcdoc` back to markup.
  Take the tag and the attributes from a fixed list, never from a visitor's object.
- Escaping makes a value safe as text and as a quoted attribute value, not as a tag or attribute name: `p '<{tag}>'`
  prints `<img src=x onerror=alert(1)>` for that value, because the `<` and `>` are the author's text.
- The text of a template is the author's code, not data. A file is checked so that it doesn't print the closing tag of a
  `script` or `style` inside it, but not across files: a component whose file is `script { @render children() }`
  prints the text it is given, so `Wrap { '</script><b>' }` ends the script early, as a `script` in a component used
  inside a `script` does. A value from the data in those children is escaped, as everywhere.
- Every `.braceml` file under the views directory is a view, a component too: `render('Layout')` runs it without its `children`
  and fails. If the view name comes from a request, check it against your own list of views.
- A name in a template is looked up as an own property of the data or the globals, never of `Object.prototype`:
  `{constructor}` and `{__proto__}` print nothing unless the data has them.
- The names the compiled code uses itself (the ones that start with `$$`, such as `$$ctx` and `$$esc`), `arguments`
  and `eval` are never read from the data or the globals, with `strict` or without it, in a view and in a component's
  attributes. `{ "$$ctx": { "pad": "<img src=x onerror=alert(1)>" } }` in the data prints nothing. The compiled code's
  own use of `Object`, `Error` and `console` is protected the same way, since its helpers call JavaScript's:
  `{ "Object": 1 }` in the data doesn't break a view with `@props`. A template that writes `Object` itself is a name like
  any other and reads the data's, as `{Object.keys(o)}` does with a key `Object` in the data.
- `undefined`, `NaN` and `Infinity` are JavaScript's: a key of that name in the data, the globals or a component's
  attributes does not change them, with `strict` or without it.
- A `class` value that holds itself, or has arrays nested more than 1000 deep, is an error that names the file and line, not a
  stack overflow. Ordinary nested arrays and objects work as they did.
- A view or a component is read from inside the views directory, after links are resolved with `realpathSync.native`.
  A view name with `../`, an absolute path, and a file reached through a link that leads out are refused. A
  component name is a tag name, which can't hold a path.
- A component reads its attributes and the renderer's `globals`, not the page's data. In Express, it also reads the
  app and response locals (`res.locals`) by design.
- A template can read any global of the process, such as `{typeof process}`, because it is code. A name in the template
  is looked up in the data and the globals first, so **a key of the data or the globals shadows JavaScript's own globals**:
  `process`, `Math`, `JSON`, `Date`, `globalThis` and the rest. `if process.env.NODE_ENV === 'development'` is decided by a
  data key named `process` when there is one, and `{Math.max(a, b)}` calls the `Math` the data gave. Only the compiled code's own
  names, `arguments`, `eval`, `undefined`, `NaN` and `Infinity` are never read from the data. So never pass a visitor's
  object, such as `req.body`, as the data or the globals: pick the keys you need.
- No check is made of a URL: `href={url}` prints `javascript:…` as it is. Check a URL that a visitor gave before you pass it.
  `javascript:alert(1)` is printed as it is by `a href={url}` and by `[x]({url})` in `md` text too: check the scheme
  yourself (for example, allow only `http:`, `https:` and `mailto:`) before you pass a URL.
- A `style:` value from data is trusted as CSS: `p style:color={c}` with `c = 'red; background: url(//evil)'` prints
  `style="color: red; background: url(//evil)"`. Pass a value from a fixed list of colours, never a visitor's text.
- In Express, the render data is merged over the app's settings and locals, so a visitor's object passed as the data can
  carry the names `settings`, `cache` and `_locals`. Don't pass `req.body` or `req.query` to `res.render`; pick the keys
  you need. The engine takes the component directories from the View that Express made (the app's `views` setting),
  and never reads `settings` in the data. It keeps a renderer per set of directories, so one request's data can't set
  up a renderer for the next. `cache` in the data still turns the compiled-view cache on or off for that request.
  A call without a View, such as calling the engine directly or through a wrapper that lost `this`, finds components
  in `components`, or next to the view: give `components` there. A wrapper must pass `this` on:
  `function (file, data, cb) { return engine.call(this, file, data, cb); }`.

`tests/html-security.test.ts` has a test for each of these, so that a change that breaks one is a bug, not a decision.

## Limitations

- Templates are trusted code: expressions run as JavaScript. Don't render templates that
  users write.
- Output is one string. There is no streaming.
- No Fastify view engine yet; use `createRenderer` and `reply.type('text/html')`.

## Complete apps

The same small blog, on four servers: [examples/express-site](../examples/express-site),
[examples/nest-site](../examples/nest-site), [examples/hono-site](../examples/hono-site) and
[examples/eleventy-site](../examples/eleventy-site).
