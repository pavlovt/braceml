# @braceml/markdown

Full Markdown in [BraceML](https://github.com/pavlovt/braceml) `md` texts, converted with
[markdown-it](https://github.com/markdown-it/markdown-it) when the template is compiled. No Markdown
code runs in the browser or on a request.

```bash
npm install -D @braceml/markdown
```

Pass `markdown()` as the `markdown` option of a compiler, preprocessor or Vite plugin:

```js
// svelte.config.js
import { braceml } from '@braceml/svelte';
import { markdown } from '@braceml/markdown';

export default { preprocess: [braceml({ markdown: markdown() })] };
```

The Vite plugins of `@braceml/react/vite` and `@braceml/vue/vite`, the `@braceml/astro` integration,
the Express engine, the Eleventy plugin and `createRenderer` take the same option. On the command
line, add `--markdown` to compile, `build`, `check` or `preview`.

````
article.prose md'''
  # Hello {user.name}

  Read the [guide](/docs) before you **start**.

  | Plan | Price |
  |------|------:|
  | Free |     0 |

  ```js
  const x = { a: 1 };
  ```
  '''
````

- A multi-line text (`md'''` or ``md` ``) becomes blocks; a one-line text becomes inline elements.
- `{expr}` is an expression and must close on its line. In code, braces are literal.
- `markdown()` takes markdown-it's options, and `setup(md)` for plugins:
  `markdown({ linkify: true, setup: (md) => md.use(footnote) })`.

See [section 3.4 of the language reference](https://github.com/pavlovt/braceml/blob/main/docs/language.md).
