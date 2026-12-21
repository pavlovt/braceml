import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

// R2 of the 2026-12-20 audit (WP24): the VS Code snippets cover the languages the extension activates for
const root = join(dirname(fileURLToPath(import.meta.url)), '..', 'editors', 'vscode');
const manifest = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')) as {
  contributes: { snippets: { language: string; path: string }[] };
};

describe('the VS Code snippets', () => {
  it('are contributed for braceml, svelte, vue, astro and the two React languages, from files that exist', () => {
    const languages = manifest.contributes.snippets.map((s) => s.language);
    expect(languages).toEqual(expect.arrayContaining(['braceml', 'svelte', 'vue', 'astro', 'javascriptreact', 'typescriptreact']));
    for (const { path } of manifest.contributes.snippets) expect(existsSync(join(root, path)), path).toBe(true);
  });

  it('give a React file a braceml template and not a <template> block', () => {
    for (const language of ['javascriptreact', 'typescriptreact']) {
      const { path } = manifest.contributes.snippets.find((s) => s.language === language)!;
      const snippets = JSON.parse(readFileSync(join(root, path), 'utf8')) as Record<string, { prefix: string; body: string[] }>;
      const body = Object.values(snippets).flatMap((s) => s.body).join('\n');
      expect(body).toContain('braceml`');
      expect(body).not.toContain('<template');
      // `if` and `each` would take over the completion of the JavaScript keyword
      expect(Object.values(snippets).map((s) => s.prefix)).not.toContain('if');
    }
  });
});
