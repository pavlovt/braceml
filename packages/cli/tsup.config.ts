import { copyFileSync } from 'node:fs';
import { defineConfig } from 'tsup';

export default defineConfig({
  // check, preview and preview-data are for editor extensions, such as the VS Code one
  entry: ['src/index.ts', 'src/check.ts', 'src/preview.ts', 'src/preview-data.ts'],
  format: ['esm'],
  dts: { entry: ['src/check.ts', 'src/preview.ts', 'src/preview-data.ts'] },
  clean: true,
  target: 'node18',
  // `braceml agents` writes this reference into a project's AGENTS.md.
  onSuccess: async () => copyFileSync('../../docs/llms.txt', 'dist/llms.txt'),
});
