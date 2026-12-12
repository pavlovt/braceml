import { defineConfig } from 'tsup';

export default defineConfig({
  entry: ['src/index.ts', 'src/svelte.ts', 'src/vue.ts', 'src/angular.ts', 'src/react.ts'],
  format: ['esm'],
  dts: true,
  clean: true,
  target: 'node18',
});
