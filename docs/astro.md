# Using BraceML with Astro

This guide shows how to write Astro components and pages in BraceML. You keep your `.astro`
files, with the frontmatter and `<style>` exactly as they are, and only the markup changes:

```astro
---
import { getCollection } from 'astro:content';
import Layout from '../layouts/Layout.astro';
const posts = await getCollection('blog');
---
<template lang="braceml">
  Layout title="Blog" {
    each posts as post {
      article > a href="/blog/{post.id}/" '{post.data.title}'
    } else {
      p 'No posts yet.'
    }
  }
</template>
```

An Astro integration from `@braceml/astro` turns the `<template lang="braceml">` block into
Astro markup before Astro's compiler reads the file. It all happens at build time.

Svelte, Vue and React islands in an Astro site are compiled by their own frameworks, so
they use those frameworks' BraceML setup; see [Islands](#islands).

## Setup

You need Astro 7 or later.

### 1. Install the integration

```sh
npm i -D @braceml/astro
```

### 2. Add it to `astro.config.mjs`

```js
import braceml from '@braceml/astro';
import { defineConfig } from 'astro/config';

export default defineConfig({
  integrations: [braceml()],
});
```

It works in `astro dev` and `astro build`. Without the integration, add the Vite plugin
yourself: `vite: { plugins: [braceml()] }` with `braceml` from `@braceml/astro/vite`.

### 3. Use it in a component

```astro
---
const { title } = Astro.props;
---
<template lang="braceml">
  section.card {
    h2 '{title}'
    @render children()
  }
</template>

<style>
  .card { border: 1px solid #ccc; }
</style>
```

### 4. Optional: editor support

The [VS Code extension](../editors/vscode) highlights `<template lang="braceml">` blocks in
`.astro` files, shows errors while you type, using the Astro rules, completes elements,
attributes and blocks, and can format templates.

## Writing components

The markup is rendered on the server, once, so a template reads like a page, not like an
app: no event handlers, no two-way binding, no keys.

### Elements, text and expressions

| BraceML | Astro |
|---|---|
| `p 'Hi {name}'` | `<p>Hi {name}</p>` |
| `a href={url}` | `<a href={url}>` |
| `a href="/u/{id}"` | ``<a href={`/u/${id}`}>``, because Astro doesn't read `{…}` inside quotes |
| `.a class={e} class:on={c}` | `<div class:list={['a', e, { on: c }]}>` |
| `p style:color={c}` | `<p style={{ color: c }}>` |
| `Card {...props}` | `<Card {...props} />` |
| `doctype html` | `<!DOCTYPE html>`; Astro pages are whole documents |

### Blocks

| BraceML | Astro |
|---|---|
| `if a { … } else { … }` | `{a ? (…) : (…)}` |
| `switch` | a `? :` chain |
| `each xs as x, i { … } else { … }` | `{Array.from(xs).length > 0 ? Array.from(xs, (x, i) => (…)) : (…)}` |
| `await p then v { … } catch e { … }` | an async function Astro awaits; the pending branch isn't rendered |
| `@const y = x * 2` | a `const` in a function around the rest of the block |
| `@html raw` | `<Fragment set:html={raw} />`, anywhere; as the only child, `set:html` on the parent |

### Slots and snippets

| BraceML | Astro |
|---|---|
| `@render children()` | `<slot />` |
| `@render footer()` | `<slot name="footer" />` |
| `@render row(item)` | `<Fragment set:html={Astro.slots.render('row', [item])} />` |
| `snippet footer() { … }` in a component | `<Fragment slot="footer">…</Fragment>` |
| `snippet row(item) { … }` in a component | `<template slot="row">{(item) => (…)}</template>` |
| `snippet row(item) { … }` elsewhere | a local function, called by `@render row(item)` |

A snippet with parameters is passed as a function, which `Astro.slots.render` calls with
its arguments. Astro renders the function's result without the `<template>` tag.

### Directives

Astro's own directives pass through: `client:*`, `server:*`, `set:html`, `set:text`,
`is:raw`, `is:inline`, `define:vars`, `class:list`, `slot` and `transition:*`.
`transition:name` is Astro's view transitions, not Svelte's `transition:`.

```astro
<template lang="braceml">
  Counter client:visible start={3}
  h1 transition:name=title '{post.data.title}'
  p set:text={summary}
</template>
```

### Not supported

- `onclick={fn}` and other event handlers on elements, `bind:`, `use:` and `{@attach}`:
  `.astro` markup is never hydrated. Use a `<script>` or an island. Event props on an
  island, a component, pass through.
- `key` and `@debug`.
- Generic snippets, because Astro's compiler reads `<T,>` in markup as a tag.

## Islands

Islands are Svelte, Vue or React components hydrated in the browser. Their frameworks'
Astro integrations compile them with Vite, so the usual BraceML setup applies:

```js
// astro.config.mjs
import react from '@astrojs/react';
import svelte from '@astrojs/svelte';
import vue from '@astrojs/vue';
import braceml from '@braceml/astro';
import { braceml as bracemlReact } from '@braceml/react/vite';
import { braceml as bracemlVue } from '@braceml/vue/vite';
import { defineConfig } from 'astro/config';

export default defineConfig({
  integrations: [braceml(), svelte(), vue(), react()],
  vite: { plugins: [bracemlVue(), bracemlReact()] },
});
```

```js
// svelte.config.js, read by @astrojs/svelte
import { vitePreprocess } from '@astrojs/svelte';
import { braceml } from '@braceml/svelte';

export default { preprocess: [braceml(), vitePreprocess()] };
```

## Compiling without the integration

`compileAstro(source)` compiles BraceML to the markup of an `.astro` component, and the CLI
does the same for one file:

```sh
npx @braceml/cli card.braceml -t astro
```

## Limitations

- Astro's language server and `astro check` don't read the BraceML block, so template
  expressions get no type checking or completion. `braceml check` doesn't cover Astro yet.
- Templates must be in `<template lang="braceml">` blocks in `.astro` files. `.braceml`
  files can't be imported as components.

## A complete app

[examples/astro-site](../examples/astro-site) is a blog in Astro 7 with a content collection,
a layout and components in BraceML, and a Svelte island. [examples/astro-islands](../examples/astro-islands)
is a page with one Svelte, Vue and React island each, all in BraceML.
