import { defineConfig } from 'vitest/config';
import { fileURLToPath } from 'node:url';

const pkg = (name: string) => fileURLToPath(new URL(`./packages/${name}/src/index.ts`, import.meta.url));

export default defineConfig({
  resolve: {
    alias: {
      // only exists inside VS Code: a test that loads the extension replaces it with vi.mock
      vscode: fileURLToPath(new URL('./tests/stubs/vscode.ts', import.meta.url)),
      'vscode-languageclient/node': fileURLToPath(new URL('./tests/stubs/vscode-languageclient-node.ts', import.meta.url)),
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
      '@braceml/cli/check': fileURLToPath(new URL('./packages/cli/src/check.ts', import.meta.url)),
      '@braceml/cli/preview-data': fileURLToPath(new URL('./packages/cli/src/preview-data.ts', import.meta.url)),
      '@braceml/cli/preview': fileURLToPath(new URL('./packages/cli/src/preview.ts', import.meta.url)),
      '@braceml/prettier-plugin': pkg('prettier-plugin'),
      '@braceml/angular': pkg('angular'),
      '@braceml/astro/vite': fileURLToPath(new URL('./packages/astro/src/vite.ts', import.meta.url)),
      '@braceml/astro': pkg('astro'),
      '@braceml/vue/vite': fileURLToPath(new URL('./packages/vue/src/vite.ts', import.meta.url)),
      '@braceml/vue': pkg('vue'),
      '@braceml/eleventy': pkg('eleventy'),
      '@braceml/express': pkg('express'),
      '@braceml/svelte/eslint': fileURLToPath(new URL('./packages/svelte/src/eslint.ts', import.meta.url)),
      '@braceml/svelte': pkg('svelte'),
      '@braceml/language-server': pkg('language-server'),
      '@braceml/react/compiler': fileURLToPath(new URL('./packages/react/src/compiler.ts', import.meta.url)),
      '@braceml/react/jest': fileURLToPath(new URL('./packages/react/src/jest.ts', import.meta.url)),
      '@braceml/react/vite': fileURLToPath(new URL('./packages/react/src/vite.ts', import.meta.url)),
      '@braceml/react/use': fileURLToPath(new URL('./packages/react/src/use.ts', import.meta.url)),
      '@braceml/react': pkg('react'),
    },
  },
  test: {
    include: ['tests/**/*.test.ts', 'packages/*/test/**/*.test.ts'],
    // many tests start the CLI, a compiler or a server: a Windows CI runner can need more than the default 5 seconds
    testTimeout: 30_000,
  },
});
