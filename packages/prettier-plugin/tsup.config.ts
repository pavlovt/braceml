import { defineConfig } from 'tsup';

export default defineConfig({
  entry: ['src/index.ts'],
  format: ['esm'],
  dts: true,
  clean: true,
  target: 'node18',
  external: [/^prettier(\/|$)/, 'prettier-plugin-svelte', 'prettier-plugin-astro', 'prettier-plugin-tailwindcss'],
});
