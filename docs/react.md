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
| `each xs as x (x.id) { … }`      | `{[...(xs ?? [])].map((x) => (…))}`, with the key on the root element |
| `each xs as x { … } else { … }`  | `{($list => $list.length > 0 ? $list.map(…) : (…))([...(xs ?? [])])}` |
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

An `each` block without a key is keyed by position, like in Svelte. The spread lets it loop
over a `Map`, a `Set` or another iterable as well as an array, as Svelte does, and lets TypeScript
type the items of a union of arrays or an `any`, which `Array.from(xs, fn)` can't, so `braceml check`
reads them; an array literal keeps `.map`. Only an array-like that isn't iterable has to be
written as a literal, `each { length: n }`, or as `each Array.from(x)`. With an `else` branch, the collection expression runs twice, so don't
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

### `await` with Suspense

With React 19, `await` can use `<Suspense>` and `use()` instead:

```js
// vite.config.js
plugins: [braceml({ suspense: true }), react()],
```

```svelte braceml
await comments {
  p 'Loading…'
} then list {
  each list as comment (comment.id) {
    p '{comment.text}'
  }
}
```

becomes `<Suspense fallback={<p>Loading…</p>}>` around a component that reads the promise with
`use()`, so a server that streams or prerenders renders the value, not only the pending branch.

- The promise must be the same between renders, so it has to come from somewhere that keeps it:
  a React Server Component's props, a route loader, a data library or your own cache. A promise
  created during the render starts again each time, and no warning says so.
- A `catch` branch is an error. A rejected promise goes to the nearest error boundary.
- The option is for the whole build, not for one block. `braceml check` compiles without it.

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

## Moving a project to BraceML

```sh
npx @braceml/cli migrate src --dry-run   # print a diff of each converted file and a report
npx @braceml/cli migrate src             # convert in place
```

In a project that depends on `react`, each JSX tree in a `.jsx` or `.tsx` file becomes a
`braceml` template. A file is written only when the templates compile back to equivalent code, so
run it on a clean working tree and review the diff. Tests and stories (`*.test.*`, `*.spec.*`,
`*.stories.*`, `__tests__/`) are not touched.

| JSX | BraceML |
|---|---|
| `a && <x/>`, `c ? <a/> : <b/>` | `if` |
| `a ?? <x/>`, `a \|\| <x/>`, where `a` is a name such as `item.title` | `if` over `a` |
| a keyed `.map` or `Array.from` | `each` |
| a `.map` inside an HTML element that returns `c ? <a key={k}/> : <b key={k}/>` or `c && <a key={k}/>`, or has `if (c) return null;` guards before its `return` | `each` with an `if` inside, the key on the `each` |
| `const` lines before the `return` of a `.map` or a render prop | `@const` |
| a function as the only child of a component (a render prop) | `snippet children(…)` |
| comments between attributes, above a branch, or above a `const` of a `.map` or a render prop (not one at the end of the line of a statement) | `//` lines |
| a comment line before the expression of an attribute value (one after it stays JSX), or a comment inside an expression in a text | copied as written; a text with a comment is a multi-line `'''` text |
| a `@ts-expect-error` or `@ts-ignore` comment line above an attribute that has a line of its own | a `//` line above it in `tag(` … `)`; the react target prints it above the same attribute |
| a `{/* @ts-expect-error */}` child above an element whose opening tag is on one line, with elements or nothing inside | a `/* … */` child, printed above the same element |
| ``href={`/users/${id}`}`` | `href="/users/{id}"`, unless the string needs escapes |
| `<Fragment key="a">` or `<Fragment key={k}>`, with no other attribute | `key "a" { … }`, `key k { … }` |

An import of `Fragment` that nothing reads any more is removed.

BraceML reads `animated.div` as a `div` with the class `animated`, so a member of an import with a
lower-case part, such as react-spring's `<animated.div>`, gets a name of its own after the imports,
`const AnimatedDiv = animated.div;`, and the template writes `AnimatedDiv`. The name is `AnimatedDiv2`
when the file already uses `AnimatedDiv`. A component whose name starts with an underscore, `<_Chat>`, is the same: BraceML
reads a tag name from a letter, so `const Chat = _Chat;` goes after the imports (`Chat2` when `Chat` is taken). That is done for an import
and for a `function` declaration of the file, which are there before that line, and not for a `const`, a parameter or a function inside another. A quote in the text of JSX in an attribute, `description={<Trans>won't</Trans>}`,
is written as the entity JSX reads back as the same text (`&apos;`, `&quot;`, `&#96;`).

When a tree stays JSX, the JSX in it where JavaScript expects an expression is converted on its own:
a callback's `return`, an argument, a branch of `a ? b : c`, an attribute's value. Such a file has both
styles, `{items.map((x) => { …; return braceml`…`; })}`. A child of an element can't be one, and stays.

A tree stays JSX, and is listed with its line, when it holds something the converter doesn't write:
another expression that contains JSX (a call with JSX in its arguments, a `.map` callback with a `let`, a
`switch`, a third parameter, a `const` after a guard or any other statement), a list item without a `key` (a `<>…</>` in a `.map` has none, and a made-up one such as the index would change the code), an empty fragment at the root of a tree (`return <></>;`: BraceML writes nothing as `null`, which is not the same element, and a function typed to return `JSX.Element` would stop compiling), a `Fragment` with an attribute other than a `key` that has a value, a `.map` whose
branches don't all have the same `key`, a `.map` with a condition or guards that is a child of a component or at
the root of a tree (see below), a key that the items rendering nothing would read (`if (!x) return null; … key={x.id}`), text inside `<script>` or `<style>`, a lower-case member of something that
is not an import, such as `<props.icon>`, a comment with no place in a template (between `messages` and `.map(…)` of a call chain, or above an item that is not in braces), a string with a line break in it inside a text, an
`if` or an `each` (a template literal whose `${…}` has the line break is joined, unless joining changes the code, which the compile-back check finds), or a `@ts-expect-error` or `@ts-ignore`
comment that is not in one of the places below (above the tree, as in `return (`; in a branch; above a `key`, `class` or `style`; on the line of
an attribute that shares it with another; above an attribute whose value starts on the next line, `a={`; above a template literal over lines; or a child above an element whose opening tag has
several lines or that has a text or an expression as a child), which only works on code.

The text of `<style>` stays JSX: `<style>{css}</style>` has an expression, and in BraceML the text of `style` is raw,
so `{css}` there would print as it is. A `//` comment in an expression in a text keeps the text as JSX when the text has a
space at its start or end, which a multi-line text can't keep.

An `eslint-disable`, `oxlint-disable`, `biome-ignore` or `prettier-ignore` comment doesn't keep a tree as JSX. The linter and
the formatter don't read a template, so they have nothing to report there. The comment stays in the
template, as a `//` line, where there is a place for it, and is dropped where there is none.

`@ts-expect-error` and `@ts-ignore` inside the expression of an attribute value or a spread don't keep a tree as JSX: the
value is copied as written, comment and all. `braceml check` reads them there; `tsc` alone doesn't look
inside a template.

A `// @ts-expect-error` or `@ts-ignore` line above an attribute (a line of its own, one comment on one line) and a
`{/* @ts-expect-error */}` child right above an element whose opening tag is on one line, and whose children are elements or none, don't keep a tree as JSX either.
In your source they are text in the template, so `tsc` and the editor don't read them, and the JSX they covered is
gone. `braceml check`, `braceml copy-jsx` and the Vite plugin compile the template to JSX in which the comment is a real
comment again, on the line directly above the same code (the react target prints each attribute of an element with
such a comment on a line of its own, and a text child below the last attribute, so that it covers that attribute and no child). `migrate` checks that: it compares what
each directive covers in the original and in the compiled code, and a file where one would cover other code stays JSX.

Check these in the diff:

- `{count && <x/>}` renders `0` when `count` is `0`. As `if count { … }` it renders nothing. The
  report says how many conditions changed.
- `xs.map(…)` becomes `each`, which renders nothing for `null` or `undefined` instead of throwing,
  and loops over any iterable. A `map` method of your own that doesn't return a list needs to stay
  JSX.
- A `.map` with a condition or guards becomes `each xs as x (k) { if … }`, which prints a keyed `Fragment` around the
  `if`: the key moves from the elements to that Fragment, which is a child of the parent in their place. A component
  that looks at the type or the props of each child, such as a Select, a Tabs or a Menu, would see the Fragment, and
  every item that renders nothing as a child. So this is converted only when the `.map` is a child of an HTML element
  (lower-case, or a fragment in one, also through `if`). Under a component, or at the root of a tree, it stays JSX,
  whatever the component is: the converter can't know which ones read their children. A `.map` of one element with no
  condition needs no Fragment and converts anywhere.
- The key moves above the `if`, so it is read for the items that render nothing as well. When some item renders nothing,
  a key is converted only if it is the index, a `const`, or a property of something the first test (or a `const`)
  already reads a property of, and no test reads it as a value: `x.hidden` before `x.id` is fine; `!x`, `x.user &&` or
  `!x.id` before `x.id`, and a call in the key, stay JSX.
- `c && <x key={k}/>` counts in the `&&` conditions of the report, and `0` is no longer rendered there.
- An import only a converted tree used, such as `Fragment`, is now unused.

Then do the setup the command prints. Read [Type-checking and unused
names](#type-checking-and-unused-names) and, if the app is translated, [Translated
messages](#translated-messages) first.

## Tests with Jest

Vitest uses your Vite config, so the plugin above is all it needs. For Jest, `@braceml/react/jest`
compiles the templates and hands the code to the transformer you already use:

```js
// jest.config.js
module.exports = {
  transform: {
    '^.+\\.[jt]sx?$': ['@braceml/react/jest', { transformer: '@swc/jest' }],
  },
  // the BraceML packages are ES modules, which Jest only reads once they are transformed
  transformIgnorePatterns: ['/node_modules/(?!.*@braceml)'],
};
```

Jest 28 and later find `@braceml/react/jest` by its name. Jest 27 and earlier don't read `exports`, so
write the path, `<rootDir>/node_modules/@braceml/react/dist/jest.js`.

`transformer` is the name of your own, such as `babel-jest` or `ts-jest`, and `transformerOptions`
holds its options. The transform also takes `suspense`, `allowUnknownTags` and `indent`, as the Vite
plugin does, and `markdown`, which is `markdown()` from `@braceml/markdown` or, where the config is
JSON, the module's name, `markdown: '@braceml/markdown'`, loaded from your project. The source map of the
templates is passed on, unless your transformer returns a map of its own: then stack traces and coverage
reports use the lines of the compiled code.

`braceml check --allow-unknown-tags` accepts any lower-case tag name in the check, for a project that sets
`allowUnknownTags`.

## Compiling without the plugin

The CLI prints the JSX for a template, which is useful for moving code out of BraceML. The
expressions refer to variables in the code you paste it into.

```sh
npx @braceml/cli page.braceml -t react
```

From code, use `compileReact` from `@braceml/react/compiler`.

## Type-checking and unused names

`tsc` and ESLint read your source files, where a template is only a string. They can't check the
expressions in it, and they report an import that only a template uses as unused.

`braceml check` (from `@braceml/cli`) compiles the templates in a copy of the project, runs the
project's own `tsc` on it, and reports each error at its place in the template:

```sh
npx braceml check            # type errors
npx braceml check --unused   # also unused names, counting what templates use
npx braceml check --watch
```

It needs `typescript` and a `tsconfig.json`. The copy is in `.braceml-check/`, which ignores
itself in git. In a workspace (pnpm, npm or yarn), a linked package the project imports that has
templates gets a `.braceml-check/` of its own, which the project's copy reads; errors in its
templates are reported at its own files.

If the project uses `vitest`, add `.braceml-check` to its `test.exclude` (`exclude: [...configDefaults.exclude,
'**/.braceml-check/**']`, `configDefaults` from `vitest/config`): vitest doesn't read `.gitignore`, so it runs the
tests copied into the folder too. The first run prints this note.

For `tsc`, `` braceml`…` `` has the type of a JSX element, so it goes where JSX does. A template that
starts with `if` or `each` can render `null`, which only `braceml check` sees.

So let `braceml check --unused` judge unused names, and turn the other checks off for the files
with templates: set `noUnusedLocals` to `false` in your tsconfig, and in ESLint:

```js
// eslint.config.js
{ files: ['src/**/*.{jsx,tsx}'], rules: { 'no-unused-vars': 'off', '@typescript-eslint/no-unused-vars': 'off' } }
```

## Translated messages

**Warning: message extractors can't read templates, and may delete your translations.**
Tools such as `i18next-cli extract` and `formatjs extract` read the source files, where a
template is only a string. They miss every message in it, without an error. With its default
settings, `i18next-cli` then removes the translations of the missed keys from your locale files.

Run the extractor on compiled copies instead. `braceml copy-jsx` (from `@braceml/cli`) copies a
folder to `.braceml/extract` with every template compiled to JSX:

```sh
npx braceml copy-jsx src
```

Run it before every extraction, and point the extractor at the copies. For i18next, set
`input: ['.braceml/extract/**/*.{js,jsx,ts,tsx}']` under `extract` in `i18next.config`. For
FormatJS:

```sh
npx braceml copy-jsx src && npx formatjs extract ".braceml/extract/**/*.{js,jsx,ts,tsx}"
```

Join the two commands with `&&`, as above: `copy-jsx` exits with 1 when a template doesn't
compile, and an extractor that ran on that copy would miss its messages. File names and line
numbers in the extractor's output refer to the copies. Add `--markdown` if you use
`@braceml/markdown`, and `-o <dir>` for another folder.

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
- `tsc` and ESLint alone can't see inside templates. See [Type-checking and unused
  names](#type-checking-and-unused-names).
- Template expressions get no completion.
- Message extractors don't see the messages in templates. See [Translated messages](#translated-messages).
- Editor support only finds templates in files that import from `@braceml/react`, and only
  when the tag is called `braceml`, not an alias.
- The transform finds the tagged template by the imported name, so a local variable that shadows the `braceml` import,
  or `R.braceml` after `import * as R`, isn't handled. Import `braceml` by name and don't shadow it.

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
