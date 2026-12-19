# @braceml/vue

Use [BraceML](https://github.com/pavlovt/braceml) in Vue 3 single-file components.

For AI coding agents: the BraceML reference is in `node_modules/@braceml/vue/dist/llms.txt`; `npx @braceml/cli agents` adds it to your AGENTS.md.

```sh
npm i -D @braceml/vue
```

```js
// vite.config.js
import vue from '@vitejs/plugin-vue';
import { braceml } from '@braceml/vue/vite';

export default { plugins: [braceml(), vue()] };
```

```vue
<script setup>
import { ref } from 'vue';
const count = ref(0);
</script>

<template lang="braceml">
  button onclick={() => count++} 'Clicked {count} times'
</template>
```

`compileVue(source)` is also exported for direct use. See the
[Vue guide](https://github.com/pavlovt/braceml/blob/main/docs/vue.md).
