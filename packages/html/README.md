# @braceml/html

Compile [BraceML](https://github.com/pavlovt/braceml) to plain HTML.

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
