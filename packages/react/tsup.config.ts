import { copyFileSync } from 'node:fs';
import { defineConfig } from 'tsup';

export default defineConfig({
  entry: ['src/index.ts', 'src/compiler.ts', 'src/vite.ts', 'src/use.ts', 'src/jest.ts'],
  format: ['esm'],
  dts: true,
  clean: true,
  target: 'node18',
  external: ['react'],
  // The BraceML reference for AI coding agents, see the README.
  onSuccess: async () => copyFileSync('../../docs/llms.txt', 'dist/llms.txt'),
});
