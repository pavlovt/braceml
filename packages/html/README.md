# @braceml/html

Compile [BraceML](https://github.com/pavlovt/braceml) to plain HTML.

For AI coding agents: the BraceML reference is in `node_modules/@braceml/html/dist/llms.txt`; `npx @braceml/cli agents` adds it to your AGENTS.md.

```js
import { compileHtml } from "@braceml/html";

compileHtml(".row > .col 'Hello'");
// <div class="row">\n  <div class="col">Hello</div>\n</div>
```

Vue and Angular attribute syntax (`@click`, `:prop`, `(click)`, `[prop]`) passes through unchanged.

## Render functions

`compileHtmlFunction` compiles a template that uses blocks and `{expressions}` to a function
that takes data and returns HTML. `compileHtmlModule` returns the same function as the
source of an ES module, which needs no BraceML package at run time.

```js
import { compileHtmlFunction } from "@braceml/html";

const render = compileHtmlFunction("ul { each users as user { li '{user.name}' } }");
render({ users: [{ name: "Ada" }] });
// <ul>\n  <li>Ada</li>\n</ul>\n
```

Expressions are escaped, and a template that uses `await` returns a promise. Expressions
run as JavaScript, so render only templates you trust. See the
[language guide](https://github.com/pavlovt/braceml/blob/main/docs/language.md#51-html).

## Components from files

`compileHtmlFile` from `@braceml/html/node` resolves each upper-case tag to a `.braceml`
file, so `Layout title="Home" { … }` renders `components/Layout.braceml` with `title` and
the children as its `children` snippet. Components are compiled into the same function.

```js
import { compileHtmlFile } from "@braceml/html/node";

const render = compileHtmlFile("page.braceml", { components: "components" });
render({ name: "Ada" });
```

`compileHtmlFileModule` returns the same as an ES module, like
`braceml page.braceml --module --components components`. Outside Node, pass
`resolveComponent(name, importer)` to `compileHtmlFunction` instead.
