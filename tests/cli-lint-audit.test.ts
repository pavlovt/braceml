import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { describe, expect, it } from 'vitest';

const root = fileURLToPath(new URL('..', import.meta.url));
const run = (cwd: string, ...args: string[]) =>
  spawnSync(process.execPath, ['--import', pathToFileURL(join(root, 'node_modules/tsx/dist/loader.mjs')).href, join(root, 'packages/cli/src/index.ts'), ...args], {
    cwd,
    encoding: 'utf8',
    env: { ...process.env, NODE_PATH: '' },
  });

describe('braceml lint on a folder (audit 12-20 WP17)', () => {
  it('skips dist, build, node_modules and dot folders, and prints --json in file order', () => {
    const dir = mkdtempSync(join(tmpdir(), 'bm-lint-cli-'));
    try {
      for (const sub of ['src/z', 'src/a', 'dist', 'build', 'node_modules/p', '.cache']) mkdirSync(join(dir, sub), { recursive: true });
      const bad = 'img {src}\n';
      for (const file of ['src/z/z.braceml', 'src/a/b.braceml', 'src/a/a.braceml', 'dist/d.braceml', 'build/b.braceml', 'node_modules/p/n.braceml', '.cache/c.braceml']) {
        writeFileSync(join(dir, file), bad);
      }
      const { status, stdout } = run(dir, 'lint', '.', '--json');
      expect(status).toBe(1);
      const files = [...new Set((JSON.parse(stdout) as { file: string }[]).map((r) => r.file))];
      expect(files).toEqual(['src/a/a.braceml', 'src/a/b.braceml', 'src/z/z.braceml']);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
