import { defineConfig } from 'vitest/config';
import { fileURLToPath } from 'node:url';

const pkg = (name: string) => fileURLToPath(new URL(`./packages/${name}/src/index.ts`, import.meta.url));

export default defineConfig({
  resolve: {
    alias: {
      '@braceml/core/node': fileURLToPath(new URL('./packages/core/src/node.ts', import.meta.url)),
      '@braceml/core': pkg('core'),
      '@braceml/convert/svelte': fileURLToPath(new URL('./packages/convert/src/svelte.ts', import.meta.url)),
      '@braceml/convert/vue': fileURLToPath(new URL('./packages/convert/src/vue.ts', import.meta.url)),
      '@braceml/convert/angular': fileURLToPath(new URL('./packages/convert/src/angular.ts', import.meta.url)),
      '@braceml/convert/react': fileURLToPath(new URL('./packages/convert/src/react.ts', import.meta.url)),
      '@braceml/convert': pkg('convert'),
      '@braceml/markdown': pkg('markdown'),
      '@braceml/html/node': fileURLToPath(new URL('./packages/html/src/node.ts', import.meta.url)),
      '@braceml/html': pkg('html'),
      '@braceml/prettier-plugin': pkg('prettier-plugin'),
      '@braceml/angular': pkg('angular'),
      '@braceml/astro/vite': fileURLToPath(new URL('./packages/astro/src/vite.ts', import.meta.url)),
      '@braceml/astro': pkg('astro'),
      '@braceml/vue/vite': fileURLToPath(new URL('./packages/vue/src/vite.ts', import.meta.url)),
      '@braceml/vue': pkg('vue'),
      '@braceml/eleventy': pkg('eleventy'),
      '@braceml/express': pkg('express'),
      '@braceml/svelte': pkg('svelte'),
      '@braceml/react/compiler': fileURLToPath(new URL('./packages/react/src/compiler.ts', import.meta.url)),
      '@braceml/react/vite': fileURLToPath(new URL('./packages/react/src/vite.ts', import.meta.url)),
      '@braceml/react/use': fileURLToPath(new URL('./packages/react/src/use.ts', import.meta.url)),
      '@braceml/react': pkg('react'),
    },
  },
  test: { include: ['tests/**/*.test.ts', 'packages/*/test/**/*.test.ts'] },
});
