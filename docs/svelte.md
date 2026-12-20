# Using BraceML with Svelte

This guide shows how to write Svelte 5 and SvelteKit components in BraceML. You keep
your `.svelte` files, with `<script>` and `<style>` exactly as they are, and only the
markup changes:

```svelte
<script lang="ts">
  let { items } = $props();
</script>

<template lang="braceml">
  ul {
    each items as item (item.id) {
      li '{item.name}'
    }
  }
</template>

<style>
  li { list-style: square; }
</style>
```

A preprocessor from `@braceml/svelte` turns the `<template lang="braceml">` block into
Svelte markup before the Svelte compiler runs.

## Setup

You need Svelte 5. These steps are the same for SvelteKit 2 and 3 and for plain Svelte with Vite;
only the file that holds the preprocessor differs in SvelteKit 3.

### 1. Install the preprocessor

```sh
npm i -D @braceml/svelte
```

### 2. Add it to the configuration

SvelteKit 2 and plain Svelte use `svelte.config.js`:

```js
// svelte.config.js
import { vitePreprocess } from '@sveltejs/vite-plugin-svelte';
import { braceml } from '@braceml/svelte';

export default {
  // braceml() must run before vitePreprocess so <script lang="ts"> keeps working
  preprocess: [braceml(), vitePreprocess()],
};
```

In SvelteKit 2, keep your existing `kit` options next to `preprocess`.

SvelteKit 3 has no `svelte.config.js`. Pass `preprocess` to the `sveltekit()` plugin, next to your
other options. The dev server, the build and `svelte-check` all read it from there:

```js
// vite.config.js
import adapter from '@sveltejs/adapter-static';
import { sveltekit } from '@sveltejs/kit/vite';
import { vitePreprocess } from '@sveltejs/vite-plugin-svelte';
import { braceml } from '@braceml/svelte';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [
    sveltekit({
      preprocess: [braceml(), vitePreprocess()],
      adapter: adapter(),
    }),
  ],
});
```

### 3. Use it in a component

```svelte
<script lang="ts">
  let count = $state(0);
</script>

<template lang="braceml">
  button onclick={() => count++} 'Clicked {count} times'
</template>
```

Restart the dev server after changing the configuration.

BraceML only applies inside the template block, so you can convert a project one
component at a time. Files without a block are left untouched. To convert existing
components, run `npx braceml migrate src` (see the
[language guide](language.md#migrating-a-svelte-project)).

### 4. Optional: editor support

The [VS Code extension](../editors/vscode) highlights `<template lang="braceml">` blocks
and works alongside the official Svelte extension. It also shows errors while you type and
completes elements, attributes and blocks, and it can format templates. The `template-braceml` snippet inserts an empty
block.

With `braceml.forwardExpressions` turned on (it is off by default), completion and hover inside an
expression, such as `user.` in `p '{user.name}'`, come from
the Svelte extension: the BraceML extension compiles the file into `.braceml-check/`, the
copy `braceml check` uses, asks the Svelte extension about the same place in the compiled
file, and maps the answer back. The copy has its own `.gitignore`; to hide it in the
Explorer too, add `"files.exclude": { "**/.braceml-check": true }` to your settings.
It is off by default because the copy is indexed by other extensions too, which slows a large project down.

The Svelte extension can't parse BraceML, so it shows a false `Expected token }` error in
each file with a BraceML block. It reports that error instead of type-checking the file, so
turning it off loses nothing in those files: run `braceml check` instead (see
[Type-checking](#type-checking)). It does also turn off type errors in plain
`.svelte` files, so skip this if your project mixes the two. Add this to
`.vscode/settings.json`:

```json
{
  "svelte.plugin.typescript.diagnostics.enable": false
}
```

## Upgrading from SvelteKit 2 to 3

`sv migrate sveltekit-3` reads every `.svelte` file with the Svelte compiler, which can't read a
BraceML block. In a BraceML project it stops at the first one with `Expected token }`, and leaves
the project half upgraded: `package.json`, `tsconfig.json` and the Vite config are rewritten, and
the later steps don't run. (Tried with `sv` 1.7.1.)

To get through, hide the blocks while it runs. Commit your work first, and save this as
`braceml-blocks.mjs` in the project root:

```js
// node braceml-blocks.mjs hide | show
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';

const hide = process.argv[2] === 'hide';
const block = /<template\b[^>]*\blang=["']braceml["'][^>]*>[\s\S]*?<\/template>/g;
const hidden = /<!--braceml-hidden:([A-Za-z0-9+/=]+)-->/g;

for (const name of readdirSync('src', { recursive: true })) {
  if (!name.endsWith('.svelte')) continue;
  const file = `src/${name}`;
  const text = readFileSync(file, 'utf8');
  const next = hide
    ? text.replace(block, (b) => `<!--braceml-hidden:${Buffer.from(b).toString('base64')}-->`)
    : text.replace(hidden, (_, b) => Buffer.from(b, 'base64').toString());
  if (next !== text) writeFileSync(file, next);
}
```

```sh
node braceml-blocks.mjs hide
npx sv migrate sveltekit-3
node braceml-blocks.mjs show
npm install
npx braceml check
```

If you already ran the migration and it failed, undo its changes before you start again.

The migration rewrites the scripts but not the hidden templates, so change those by hand.
`braceml check` reports the names that no longer exist, for example:

| In the template | The migration changes the script to | Write in the template |
|-----------------|-------------------------------------|-----------------------|
| `$page.url` | `page` from `$app/state` | `page.url` |
| `if $navigating` | `navigating` from `$app/state` | `if navigating.to` |
| `href="{base}/"` | `resolve` from `$app/paths` | `href="{resolve('')}/"` |

`navigating` is always an object, so `if navigating` is always true: test `navigating.to`.
Also follow the `MIGRATION_TASKS.md` file the migration writes. It was written while the templates
were hidden, so look in them for the same things. Delete `braceml-blocks.mjs` when you're done.

## Writing components

The [language reference](language.md) covers the full syntax. This section covers
what you'll use most in Svelte.

### Elements, text and expressions

Text is always quoted, and expressions in text go inside the quotes:

```svelte braceml
h1.title 'Hello {user.name}'
a.button href="/users/{user.id}" 'Profile'
img src={user.avatar} alt="{user.name}'s avatar"
```

`{` opens an expression only right after `=`, so it is fine to pass objects and functions:

```svelte braceml
Chart options={{ legend: false, axis: { x: 'time' } }}
```

Use `tag(` with no space before the `(` to spread attributes over several lines:

```svelte braceml
button.btn(
  type=button
  disabled={!ready}
  onclick={save}
) 'Save'
```

### Text next to inline elements

For a sentence with inline elements, put the markup in the string:

```svelte braceml
p 'Hello <strong>{name}</strong>, welcome.'
```

You can also put each piece on its own line. The quotes decide the spaces, so this prints
`Hello <strong>…</strong>, welcome.` with no space before the comma:

```svelte braceml
p {
  'Hello '
  strong '{name}'
  ', welcome.'
}
```

### Props, state and events

Runes stay in `<script>`. The template refers to them by name:

```svelte
<script lang="ts">
  let { label, onsave }: { label: string; onsave: (value: string) => void } = $props();
  let value = $state('');
  let empty = $derived(value.trim() === '');
</script>

<template lang="braceml">
  form onsubmit={(e) => { e.preventDefault(); onsave(value); }} {
    label.field {
      '{label}'
      input bind:value={value}
    }
    button type=submit disabled={empty} 'Save'
  }
</template>
```

### Directives

Directives pass through to Svelte as written:

```svelte braceml
input.search(
  bind:value={query}
  bind:this={field}
  class:active={open}
  style:width="{width}px"
  use:tooltip={hint}
  onkeydown={onKey}
)
```

### Components and children

A tag that starts with an upper-case letter is a component. Import it in `<script>` as
usual. Children become the component's `children` snippet:

```svelte
<script lang="ts">
  let { title, children } = $props();
</script>

<template lang="braceml">
  section.card {
    h2 '{title}'
    @render children?.()
  }
</template>
```

```svelte
<script lang="ts">
  import Card from '$lib/Card.svelte';
</script>

<template lang="braceml">
  Card title="Welcome" {
    p 'Glad you are here.'
  }
</template>
```

Spread props with `{...props}`:

```svelte braceml
Card {...props}
```

Svelte's `{src}` shorthand works inside a group, where a `{` can't open the children:

```svelte braceml
img({src} {alt} loading=lazy)
```

Attachments (Svelte 5.29) go in the head in the same form as in Svelte:

```svelte braceml
div {@attach tooltip(text)} 'Hover me'
```

### Blocks

| Svelte                                     | BraceML                          |
|--------------------------------------------|----------------------------------|
| `{#if a}…{:else if b}…{:else}…{/if}`       | `if a { … } else if b { … } else { … }` |
| `{#each xs as x, i (x.id)}…{/each}`        | `each xs as x, i (x.id) { … }`   |
| `{#each xs as x}…{:else}…{/each}`          | `each xs as x { … } else { … }`  |
| `{#each xs as { id, name } (id)}…{/each}`  | `each xs as { id, name } (id) { … }` |
| `{#each { length: 3 }, i}…{/each}`          | `each { length: 3 }, i { … }`    |
| `{#snippet row<T>(x: T)}…{/snippet}`        | `snippet row<T>(x: T) { … }`     |
| `{#await p}…{:then v}…{:catch e}…{/await}` | `await p { … } then v { … } catch e { … }` |
| `{#key v}…{/key}`                          | `key v { … }`                    |
| `{#snippet row(x)}…{/snippet}`             | `snippet row(x) { … }`           |
| `{@render row(x)}`                         | `@render row(x)`                 |
| `{@html raw}`                              | `@html raw`                      |
| `{@const y = x * 2}`                       | `@const y = x * 2`               |
| `{@debug x}`                               | `@debug x`                       |

A `@const` whose initialiser starts with a rune, such as `@const y = $derived(x * 2)`, is written as Svelte 5.56's
declaration tag `{const y = $derived(x * 2)}`, since `{@const}` rejects a rune (see [language 4.6](language.md)).

```svelte braceml
each orders as order (order.id) {
  @const total = order.price * order.quantity
  p '{order.name}: {total}'
} else {
  p.muted 'No orders yet'
}
```

Tags starting with `@` run to the end of the line.

Snippets can be passed to a component by nesting them, as in Svelte:

```svelte braceml
Table rows={users} {
  snippet row(user) {
    td '{user.name}'
  }
}
```

### Special elements

`svelte:` elements work like any other tag:

```svelte braceml
svelte:head > title 'Dashboard'
svelte:window onkeydown={onKey}

svelte:boundary {
  Dashboard
  snippet failed(error) {
    p.error '{error.message}'
  }
}
```

### Styles

`<style>` is untouched, so scoped CSS and `lang="scss"` keep working. Classes from
selectors count as used:

```svelte
<template lang="braceml">
  p.muted 'Nothing here yet'
</template>

<style>
  .muted { color: #888; }
</style>
```

## Preprocessor options

| Option             | Default     | Meaning                                       |
|--------------------|-------------|-----------------------------------------------|
| `lang`             | `'braceml'` | The `lang` value that marks a template block. |
| `indent`           | two spaces  | Indentation of the generated markup.          |
| `allowUnknownTags` | `false`     | Accept any lower-case tag name.               |
| `warn`             | `console.warn` | Called with each warning about a template that compiles but may not do what it says (`p Hello world`, `title=My page`, a filter written with `|`). |

```js
braceml({ allowUnknownTags: true });
```

Leave `allowUnknownTags` off if you can. The check is what catches `p {name}`. Custom
elements don't need it, because names with a hyphen are always accepted.
`braceml check --allow-unknown-tags` does the same for the check, for a project that sets it.

## Compiling without the preprocessor

The `@braceml/cli` package converts a standalone template file to Svelte markup. The output
is markup only, so this suits one-off conversion rather than a build step:

```sh
npx @braceml/cli page.braceml -t svelte -o page.svelte
```

From code, use `compileSvelte`, which takes the same `indent` and `allowUnknownTags`
options plus `filename`:

```js
import { compileSvelte } from '@braceml/svelte';

const markup = compileSvelte("p 'Hello {name}'"); // <p>Hello {name}</p>
```

`.braceml` files can't be imported as components. Components are always `.svelte` files
with a template block.

## Troubleshooting

**The component renders nothing and shows no error.** The preprocessor isn't running.
Without it, the block is an ordinary HTML `<template>`, which browsers don't display.
Check `svelte.config.js` (in SvelteKit 3, the `sveltekit()` options in
`vite.config`), restart the dev server, and make sure `lang="braceml"` is
spelled correctly.

**`Unknown element 'name'`.** You most likely wrote an expression without quotes:
`p {name}`. Write `p '{name}'`. Tag names with typos give the same error.

**A prop turned into a child element.** Svelte's `{title}` shorthand doesn't work on an
element head, because `{` opens the children block there. `Card {title}` compiles without
an error to a `Card` containing an empty `<title>`. Write `Card title={title}`, or
`Card({title})`: inside a group the shorthand works. The spread `{...props}` and the
attachment `{@attach fn}` work anywhere in a head.

**`input ' Name'` is an error.** Void elements can't have a body. Put the text on its own
line:

```svelte braceml
label {
  input type=checkbox
  ' Name'
}
```

**A class with a dot has no effect.** `.w-1.5` compiles without an error to two classes,
`w-1` and `5`. Use `class="w-1.5"`, which merges with selector classes.

**A Tailwind class has no effect.** Tailwind finds class names by scanning your source
files, and it reads only the last class of a selector such as `img.size-11.rounded`. The
others compile correctly but get no CSS, so the problem can show up only on some classes.
Run `braceml classes src` and point Tailwind at `.braceml/classes.txt` with `@source` (see
the Tailwind section of the [language guide](language.md#tailwind)), or use the `class`
attribute:

```svelte braceml
img class="size-11 rounded" src={url} alt=""
```

**A multi-line head fails.** Remove any space before the `(`: `input(`, not `input (`.

**An error points at the wrong place.** BraceML errors use the line numbers of your
`.svelte` file. The preprocessor also returns a source map, so Svelte's errors and debuggers
point at your template too.

## Limitations

Known limits:

- With Prettier, list `@braceml/prettier-plugin` after `prettier-plugin-svelte`, so it can format
  the BraceML blocks and hand the rest of the file to the Svelte plugin.

These come from how Svelte's tools read a file:

- `svelte-check` on its own reports an error in each file with a BraceML block. Use
  `braceml check`, which type-checks templates too.
- Completion and hover in expressions need the VS Code extension, which asks the Svelte
  extension about a compiled copy. Other editors get none.
- `eslint-plugin-svelte` can't read a BraceML block on its own: it reports `svelte/valid-compile` ("Expected token }") and
  `no-unused-vars` for names used only in a template. Add the processor from `@braceml/svelte/eslint`. It gives ESLint a
  copy of each `.svelte` file with the blocks compiled to Svelte markup, and moves every message back to its line and
  column in the BraceML source:

```js
// eslint.config.js
import svelte from 'eslint-plugin-svelte';
import { processor } from '@braceml/svelte/eslint';

export default [
  ...svelte.configs.recommended,
  { files: ['**/*.svelte'], processor },
];
```

  Each BraceML syntax error is reported as an error of the rule `braceml/syntax`, and that file isn't linted. What
  `braceml lint` warns about in a template (a `|` filter written the Angular way, say) is a warning of the rule
  `braceml/lint`. A file with no block is linted as it is. The processor drops auto-fixes (their positions are in the
  copy). ESLint lints the copy under the name of the file, so rules that look at the path see the real one, but what they
  read is the compiled markup, not the file on disk. If you'd rather not use it, turn `svelte/valid-compile`,
  `no-unused-vars` and `@typescript-eslint/no-unused-vars` off for `.svelte` files and let `braceml check` report
  compile and type errors.

## Type-checking

`svelte-check` doesn't run preprocessors, so it can't read a `<template lang="braceml">`
block. `braceml check` from `@braceml/cli` runs it on a copy of the project in which each
block is compiled, and reports every diagnostic at its line and column in the BraceML
source:

```sh
npm install -D @braceml/cli svelte-check typescript
npx braceml check            # in a Svelte or SvelteKit project
npx braceml check --watch    # check again when a file changes
```

```text
src/routes/+page.svelte:33:51
Error: Cannot find name 'userz'. Did you mean 'users'? (ts:2552)

svelte-check found 1 error and 0 warnings in 1 file
```

- The project is the nearest directory with a `svelte.config.js`, or with a `package.json`
  that depends on `svelte` (SvelteKit 3 keeps its config in `vite.config`). `braceml check
  <dir>` starts the search there.
- In a SvelteKit project it runs `svelte-kit sync` first, so `./$types` resolves.
- The copy is in `.braceml-check/` in the project. It has its own `.gitignore`, so git
  ignores it, and an unchanged file isn't written again.
- Add `.braceml-check` to `.prettierignore` and to the `ignores` of your ESLint config: Prettier doesn't read the
  `.gitignore` inside the folder, so `prettier --check .` would format the copy.
- If the project uses `vitest`, add `.braceml-check` to its `test.exclude` (`exclude: [...configDefaults.exclude,
  '**/.braceml-check/**']`, `configDefaults` from `vitest/config`): vitest doesn't read `.gitignore`, so it runs the
  tests copied into the folder too. The first run prints this note.
- In a workspace (pnpm, npm or yarn), a package your project imports through a link in `node_modules`
  that has BraceML templates gets a `.braceml-check/` of its own, and the project's copy reads that
  one. Errors in its templates are reported at its own files.
- It uses the project's own `svelte-check`, and exits with its exit code. A BraceML syntax
  error is reported as an error too, and the rest of that file is still checked.
- `--threshold error` and `--fail-on-warnings` are passed to `svelte-check`.

In `package.json`, replace the usual `svelte-check` script:

```json
{
  "scripts": {
    "check": "braceml check",
    "check:watch": "braceml check --watch"
  }
}
```

## In an Astro site

Svelte islands in Astro are compiled by `@astrojs/svelte`, which reads `svelte.config.js`, so
the preprocessor works there too. Put it before `vitePreprocess` from `@astrojs/svelte`:

```js
// svelte.config.js
import { vitePreprocess } from '@astrojs/svelte';
import { braceml } from '@braceml/svelte';

export default { preprocess: [braceml(), vitePreprocess()] };
```

[examples/astro-islands](../examples/astro-islands) has a Svelte, a Vue and a React island.

## A complete app

[examples/sveltekit](../examples/sveltekit) is a small SvelteKit app written in BraceML, and
[examples/sveltekit-3](../examples/sveltekit-3) is the same app on SvelteKit 3.
[examples/todo-svelte](../examples/todo-svelte) is a todo app, and
[examples/todo-react](../examples/todo-react) is the same app in React.
