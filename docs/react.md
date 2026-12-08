# Using BraceML with React

This guide shows how to write React components with BraceML. Your components stay ordinary
functions in `.jsx` or `.tsx` files, and only the markup changes:

```tsx
import { braceml } from '@braceml/react';

export function Users({ users }) {
  return braceml`
    ul {
      each users as user (user.id) {
        li '{user.name}'
      }
    }
  `;
}
```

A Vite plugin turns each `` braceml`…` `` template into JSX before the React plugin runs.
Nothing is parsed in the browser. Hooks, props and local variables are in scope as usual.

## Setup

You need React 18 or later and Vite.

```sh
npm i @braceml/react
```

```js
// vite.config.js
import react from '@vitejs/plugin-react';
import { braceml } from '@braceml/react/vite';

export default {
  // braceml() must run before react()
  plugins: [braceml(), react()],
};
```

Templates work in `.jsx` and `.tsx` files. Without the plugin, a template throws an error
when it runs.

## Writing templates

The syntax is the same as in every other target. See the
[language reference](language.md).

Write `{expression}`, not `${expression}`. A template has no JavaScript holes, because the
compiler reads it as source code. To use a backtick inside a template, write `` \` ``. That includes backtick text: write
`` p \`Don't say "no"\` ``, or use `'''` for text with both quotes.

### Attributes

You can write HTML names, and the compiler converts them for React. You can also write the
React names directly.

| BraceML                       | JSX                                      |
|-------------------------------|------------------------------------------|
| `.a.b` or `class="a b"`       | `className="a b"`                        |
| `.a class={x}`                | `className={cx('a', x)}`                 |
| `class:on={b}`                | `className={cx(b && 'on')}`              |
| `for=email`                   | `htmlFor="email"`                        |
| `tabindex=1`, `readonly`      | `tabIndex="1"`, `readOnly`               |
| `onclick={f}`, `onkeydown={f}`| `onClick={f}`, `onKeyDown={f}`           |
| `stroke-width=2`              | `strokeWidth="2"`                        |
| `href="/users/{id}"`          | ``href={`/users/${id}`}``                |
| `style="color: red"`          | `style={{ color: 'red' }}`               |
| `style:width="{w}px"`         | added to the `style` object              |
| `bind:this={ref}`             | `ref={ref}`                              |
| `{@attach fn}`                | `ref={fn}`                               |

`cx` comes from `@braceml/react`, and the compiler imports it. It joins class values as
[clsx](https://github.com/lukeed/clsx) does: `class={{ active: on }}` and
`class={['a', on && 'b']}` work as in the other targets, and falsy values are dropped.

### Attachments

A React 19 ref callback gets the element and may return a cleanup, like a Svelte
attachment, so `div {@attach tooltip(text)}` becomes `ref={tooltip(text)}`. An element has
one ref, so several attachments, or attachments next to `bind:this`, become one callback
that runs each attachment, sets the `bind:this` ref, and cleans both up when the element
goes away. A `ref` attribute next to them is an error.

React calls a ref callback again whenever it is a new function, so
`{@attach tooltip(text)}` runs again on every render, while Svelte runs it again only when
`text` changes. Wrap the attachment in `useCallback` when that matters.

On a component, only `class` is renamed. Other props are passed exactly as you write them,
so write `onClick={f}`, not `onclick={f}`.

### Forms

React has no two-way binding, so `bind:value` is an error. Pass a value and a handler:

```svelte braceml
input value={text} onchange={(e) => setText(e.target.value)}
```

### Blocks

| BraceML                          | JSX                                   |
|----------------------------------|---------------------------------------|
| `if a { … } else { … }`          | `{a ? (…) : (…)}`                     |
| `each xs as x (x.id) { … }`      | `{Array.from(xs, (x) => (…))}`, with the key on the root element |
| `each xs as x { … } else { … }`  | `{Array.from(xs).length > 0 ? Array.from(xs, …) : (…)}` |
| `each { length: 3 }, i { … }`    | `{Array.from({ length: 3 }, ($item, i) => (…))}` |
| `key v { … }`                    | `<Fragment key={v}>…</Fragment>`      |
| `await p { … } then v { … } catch e { … }` | `<Await promise={p} … />`   |
| `snippet row(x) { … }`           | `const row = (x) => (…);`             |
| `snippet row<T>(x: T) { … }`     | `const row = <T,>(x: T) => (…);`      |
| `@render row(x)`                 | `{row(x)}`                            |
| `@render children?.()`           | `{children}`                          |
| `@html raw`                      | `dangerouslySetInnerHTML` on the parent |
| `@const y = x * 2`               | `const y = x * 2;`                    |
| `@debug x`                       | `{console.log({ x })}`                |

An `each` block without a key is keyed by position, like in Svelte. `Array.from` lets it loop
over a `Map`, a `Set` or another iterable as well as an array, as Svelte does; an array
literal keeps `.map`. With an `else` branch, the collection expression runs twice, so don't
put an expensive call there.

A snippet inside a component becomes a prop:

```svelte braceml
Table rows={users} {
  snippet row(user) {
    td '{user.name}'
  }
}
```

`await` uses the small `Await` component from `@braceml/react`. It waits in an effect, so it
shows the pending state during server rendering. Create the promise outside the render, for
example with `useMemo`, or it starts again on every render. In development, `Await` warns when it
gets a new promise on five renders in a row. A promise that really does change that often, such
as one request for each key typed, gets the same warning.

`svelte:element this={tag}` is a dynamic tag. JSX needs a capitalized name for one, so it is printed
as `(($Tag) => <$Tag …>…</$Tag>)(tag)`.

### Whitespace

Unlike HTML, JSX removes line breaks between elements, and the compiler keeps only the
spaces you write in the quotes. This renders `Hello <strong>you</strong> there`:

```svelte braceml
p {
  'Hello '
  strong 'you'
  ' there'
}
```

## Compiling without the plugin

The CLI prints the JSX for a template, which is useful for moving code out of BraceML. The
expressions refer to variables in the code you paste it into.

```sh
npx @braceml/cli page.braceml -t react
```

From code, use `compileReact` from `@braceml/react/compiler`.

## Translated messages

**Warning: message extractors can't read templates, and may delete your translations.**
Tools such as `i18next-cli extract` and `formatjs extract` read the source files, where a
template is only a string. They miss every message in it, without an error. With its default
settings, `i18next-cli` then removes the translations of the missed keys from your locale files.

Run the extractor on compiled copies instead. This script copies `src` to `.braceml/extract`
with every template compiled to JSX:

```js
// scripts/compile-templates.mjs
import { cpSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { transformBraceML } from '@braceml/react/vite';

const out = '.braceml/extract';
rmSync(out, { recursive: true, force: true });
cpSync('src', out, { recursive: true });
for (const name of readdirSync(out, { recursive: true })) {
  if (!/\.[jt]sx$/.test(name)) continue;
  const file = join(out, name);
  const result = transformBraceML(readFileSync(file, 'utf8'), file);
  if (result) writeFileSync(file, result.code);
}
```

Run it before every extraction, and point the extractor at the copies. For i18next, set
`input: ['.braceml/extract/**/*.{js,jsx,ts,tsx}']` under `extract` in `i18next.config`. For
FormatJS:

```sh
node scripts/compile-templates.mjs && npx formatjs extract ".braceml/extract/**/*.{js,jsx,ts,tsx}"
```

Keep your other extractor options, add `.braceml/` to `.gitignore`, and note that file names and
line numbers in the extractor's output refer to the copies. If you use `@braceml/markdown`, pass
`{ markdown: markdown() }` to `transformBraceML` as its third argument.

As a safety net, `removeUnusedKeys: false` under `extract` stops `i18next-cli` from deleting
translations. It doesn't make it find new messages in templates.

## Troubleshooting

**`BraceML template wasn't compiled`.** The plugin isn't running. Check `vite.config.js`,
and restart the dev server.

**`'bind:value' is not supported`.** See [Forms](#forms). Other Svelte directives, such as
`use:` and `transition:`, have no JSX equivalent and give a similar error.

**`'@click' is not a valid attribute`.** Vue and Angular attribute syntax isn't valid JSX.

**`'@html' must be the only child`.** React sets raw HTML on an element, so the element
can't have other children. Put `@html` in its own element.

**An `Unexpected token` error points at text.** Text is JSX text, so a `>` needs writing as
`&gt;`.

## Limitations

- Vite only. There is no webpack or Next.js integration yet.
- Inline HTML in text is JSX, so use `className` there: `p 'See <a className="x">this</a>'`.
- An unused-variable check can't see the names a template uses, because it runs on the
  source. `tsc` with `noUnusedLocals`, and ESLint, may report them.
- Template expressions aren't type-checked, and they get no completion.
- Message extractors don't see the messages in templates. See [Translated messages](#translated-messages).
- Editor support only finds templates in files that import from `@braceml/react`, and only
  when the tag is called `braceml`, not an alias.

## In an Astro site

React islands in Astro are compiled by `@astrojs/react` with Vite, so add the plugin to
Astro's `vite.plugins`. It runs before the React plugin on its own (`enforce: 'pre'`):

```js
// astro.config.mjs
import react from '@astrojs/react';
import { braceml } from '@braceml/react/vite';
import { defineConfig } from 'astro/config';

export default defineConfig({ integrations: [react()], vite: { plugins: [braceml()] } });
```

[examples/astro-islands](../examples/astro-islands) has a Svelte, a Vue and a React island.

## A complete app

[examples/todo-react](../examples/todo-react) is a todo app written in BraceML, and
[examples/todo-svelte](../examples/todo-svelte) is the same app in Svelte.
