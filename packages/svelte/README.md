# @braceml/svelte

Use [BraceML](https://github.com/pavlovt/braceml) in Svelte 5 and SvelteKit.

For AI coding agents: the BraceML reference is in `node_modules/@braceml/svelte/dist/llms.txt`; `npx @braceml/cli agents` adds it to your AGENTS.md.

```sh
npm i -D @braceml/svelte
```

```js
// svelte.config.js
import { vitePreprocess } from "@sveltejs/vite-plugin-svelte";
import { braceml } from "@braceml/svelte";

export default { preprocess: [braceml(), vitePreprocess()] };
```

The preprocessor prints warnings about a template that compiles but may not do what it says (such as `p Hello world`, which is not text) with `console.warn`; pass `warn` to handle them yourself.

SvelteKit 3 has no `svelte.config.js`, so pass `preprocess` to the `sveltekit()` plugin:

```js
// vite.config.js
import adapter from "@sveltejs/adapter-static";
import { sveltekit } from "@sveltejs/kit/vite";
import { vitePreprocess } from "@sveltejs/vite-plugin-svelte";
import { braceml } from "@braceml/svelte";
import { defineConfig } from "vite";

export default defineConfig({
  plugins: [
    sveltekit({
      preprocess: [braceml(), vitePreprocess()],
      adapter: adapter(),
    }),
  ],
});
```

```svelte
<script lang="ts">
  let count = $state(0);
</script>

<template lang="braceml">
  button onclick={() => count++} 'Clicked {count} times'
</template>
```

`compileSvelte(source)` is also exported for direct use.
