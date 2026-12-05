import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const root = fileURLToPath(new URL('..', import.meta.url));
const run = (...args: string[]) =>
  spawnSync(process.execPath, ['--import', 'tsx', 'packages/cli/src/index.ts', ...args], { cwd: root, encoding: 'utf8' });

describe('braceml CLI with a missing input file', () => {
  it.each([
    [['missing.braceml'], 'missing.braceml'],
    [['fmt', 'missing.braceml'], 'missing.braceml'],
    [['convert', 'missing.html'], 'missing.html'],
  ])('braceml %j prints one line and exits 1', (args, file) => {
    const { status, stderr } = run(...args);
    expect(status).toBe(1);
    expect(stderr.trim()).toBe(`Can't read '${file}': file not found.`);
  });

  it('still surfaces other read errors', () => {
    const { status, stderr } = run('packages');
    expect(status).not.toBe(0);
    expect(stderr).toContain('EISDIR');
    expect(stderr).not.toContain("Can't read");
  });
});

describe('braceml build', () => {
  it('writes x.component.html next to each x.component.braceml', () => {
    const dir = mkdtempSync(join(tmpdir(), 'braceml-build-'));
    mkdirSync(join(dir, 'app'));
    writeFileSync(join(dir, 'app', 'list.component.braceml'), "ul { each xs as x { li '{x}' } }\n");
    writeFileSync(join(dir, 'app', 'notes.braceml'), "p 'not a component'\n");
    const { status } = run('build', dir, '-t', 'angular');
    expect(status).toBe(0);
    expect(readFileSync(join(dir, 'app', 'list.component.html'), 'utf8')).toBe(
      '<ul>\n  @for (x of xs; track $index) {\n    <li>{{ x }}</li>\n  }\n</ul>\n',
    );
    expect(existsSync(join(dir, 'app', 'notes.html'))).toBe(false);
  });

  it('reports an error per file and exits 1', () => {
    const dir = mkdtempSync(join(tmpdir(), 'braceml-build-'));
    writeFileSync(join(dir, 'bad.component.braceml'), 'Card\n');
    const { status, stderr } = run('build', dir, '-t', 'angular');
    expect(status).toBe(1);
    expect(stderr).toContain('Angular templates use its selector');
  });

  it('needs the angular target', () => {
    const { status, stderr } = run('build', '.');
    expect(status).toBe(1);
    expect(stderr.trim()).toBe('braceml build works only with -t angular.');
  });
});

describe('braceml -t astro', () => {
  it('compiles a file to Astro markup', () => {
    const dir = mkdtempSync(join(tmpdir(), 'braceml-astro-'));
    writeFileSync(join(dir, 'list.braceml'), "ul { each posts as post { li '{post.title}' } }\n");
    const { status, stdout } = run(join(dir, 'list.braceml'), '-t', 'astro');
    expect(status).toBe(0);
    expect(stdout).toBe('<ul>\n  {Array.from(posts ?? [], (post) => (\n    <li>{post.title}</li>\n  ))}\n</ul>\n');
  });
});

describe('braceml classes', () => {
  it('writes every class of the templates under a folder, and only when the list changes', () => {
    const dir = mkdtempSync(join(tmpdir(), 'braceml-classes-'));
    mkdirSync(join(dir, 'src'));
    mkdirSync(join(dir, 'node_modules'));
    writeFileSync(join(dir, 'src', 'a.braceml'), "ul.flex.gap-2 { li.px-4.py-2 class='font-bold' 'x' }\n");
    writeFileSync(join(dir, 'src', 'b.svelte'), '<template lang="braceml">\n  p.text-sm class={on && \'underline\'}\n</template>\n');
    writeFileSync(join(dir, 'node_modules', 'c.braceml'), '.ignored\n');
    const first = run('classes', dir);
    expect(first.status).toBe(0);
    expect(first.stdout).toContain('Wrote 7 classes');
    const file = join(dir, '.braceml', 'classes.txt');
    expect(readFileSync(file, 'utf8')).toBe('flex\nfont-bold\ngap-2\npx-4\npy-2\ntext-sm\nunderline\n');
    expect(run('classes', dir).stdout).toBe('');
  });
});
