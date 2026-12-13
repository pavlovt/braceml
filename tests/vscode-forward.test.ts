import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, describe, expect, it } from 'vitest';
import { forward, notListed, sameCode, updated } from '../editors/vscode/src/mirror.js';

const base = fileURLToPath(new URL('./.forward-tmp/', import.meta.url));
afterAll(() => rmSync(base, { recursive: true, force: true }));

function project(name: string, files: Record<string, string>): string {
  const dir = join(base, name);
  for (const [file, text] of Object.entries({ 'svelte.config.js': 'export default {};\n', 'tsconfig.json': '{}', ...files })) {
    mkdirSync(join(dir, file, '..'), { recursive: true });
    writeFileSync(join(dir, file), text);
  }
  return dir;
}

const app = ['<script lang="ts">', '  let user = { name: "Ana" };', '</script>', '', '<template lang="braceml">', "  p.greeting 'Hi {user.name}'", '</template>', ''].join('\n');

describe('forwarding an expression to the compiled copy', () => {
  it('finds the place of an expression in the compiled file, and maps positions back', () => {
    const dir = project('app', { 'src/App.svelte': app });
    const file = join(dir, 'src', 'App.svelte');
    const offset = app.indexOf('name}');
    const found = forward(file, app, offset)!;
    expect(found.file).toBe(join(dir, '.braceml-check', 'src', 'App.svelte'));
    expect(readFileSync(found.file, 'utf8')).toBe(found.code);
    const line = found.code.split('\n')[found.line];
    expect(line.slice(found.character)).toMatch(/^name\}<\/p>/);
    expect(found.toSource(found.line, found.character)).toBe(offset);
  });

  it('uses the editor text, not the file on disk', () => {
    const dir = project('unsaved', { 'src/App.svelte': app });
    const edited = app.replace('user.name', 'user.age');
    const found = forward(join(dir, 'src', 'App.svelte'), edited, edited.indexOf('age'))!;
    expect(found.code).toContain('{user.age}');
  });

  it('answers null outside an expression, in the copy, and outside a Svelte or Vue project', () => {
    const dir = project('outside', { 'src/App.svelte': app });
    const file = join(dir, 'src', 'App.svelte');
    expect(forward(file, app, app.indexOf('greeting'))).toBe(null);
    expect(forward(join(dir, '.braceml-check', 'src', 'App.svelte'), app, app.indexOf('name}'))).toBe(null);
    // outside the repo, whose package.json depends on svelte
    expect(forward(join(tmpdir(), 'braceml-none', 'none.svelte'), app, app.indexOf('name}'))).toBe(null);
    expect(forward(file, "<template lang=\"braceml\">\n  p {\n</template>\n", 20)).toBe(null);
  });

  it('keeps the copy of a saved file up to date', () => {
    const dir = project('saved', { 'src/App.svelte': app, 'src/data.ts': 'export const a = 1;\n' });
    forward(join(dir, 'src', 'App.svelte'), app, app.indexOf('name}'));
    writeFileSync(join(dir, 'src', 'data.ts'), 'export const a = 2;\n');
    updated(join(dir, 'src', 'data.ts'));
    expect(readFileSync(join(dir, '.braceml-check', 'src', 'data.ts'), 'utf8')).toBe('export const a = 2;\n');
  });
});

describe('merging forwarded completion items', () => {
  it('drops items the original file already lists, by label', () => {
    const forwarded = [{ label: 'count' }, { label: { label: 'caches', description: 'lib.dom' } }, { label: 'user' }];
    const original = [{ label: 'count' }, { label: 'caches' }];
    expect(notListed(forwarded, original)).toEqual([{ label: 'user' }]);
  });
});

describe('CRLF files', () => {
  const crlf = app.replace(/\n/g, '\r\n');
  it('finds the same place in a file with CRLF line ends', () => {
    const dir = project('crlf', { 'src/App.svelte': crlf });
    const offset = crlf.indexOf('name}');
    const found = forward(join(dir, 'src', 'App.svelte'), crlf, offset)!;
    const line = found.code.split(/\r?\n/)[found.line];
    expect(line.slice(found.character)).toMatch(/^name\}<\/p>/);
    expect(found.toSource(found.line, found.character)).toBe(offset);
  });
});

describe('the allowUnknownTags setting', () => {
  const widget = app.replace("p.greeting 'Hi {user.name}'", "blink 'Hi {user.name}'");
  it('compiles an unknown tag only when the setting allows it', () => {
    const dir = project('unknown-tags', { 'src/App.svelte': widget });
    const file = join(dir, 'src', 'App.svelte');
    const offset = widget.indexOf('name}');
    // an unknown tag is a compile error, which leaves nothing to forward to
    expect(forward(file, widget, offset)).toBe(null);
    expect(forward(file, widget, offset, { allowUnknownTags: true })?.code).toContain('<blink>Hi {user.name}</blink>');
    // and the setting can be turned off again
    expect(forward(file, widget, offset, { allowUnknownTags: false })).toBe(null);
  });
});

describe.skipIf(process.platform !== 'win32')('Windows paths', () => {
  /** VS Code writes the drive letter in lower case; Node's own paths have it in upper case */
  const lowerDrive = (path: string) => path[0].toLowerCase() + path.slice(1);

  it('keeps the copy up to date for a file whose drive letter is in another case', () => {
    const dir = project('drive-case', { 'src/App.svelte': app, 'src/data.ts': 'export const a = 1;\n' });
    forward(join(dir, 'src', 'App.svelte'), app, app.indexOf('name}'));
    writeFileSync(join(dir, 'src', 'data.ts'), 'export const a = 2;\n');
    updated(lowerDrive(join(dir, 'src', 'data.ts')));
    expect(readFileSync(join(dir, '.braceml-check', 'src', 'data.ts'), 'utf8')).toBe('export const a = 2;\n');
  });
});
