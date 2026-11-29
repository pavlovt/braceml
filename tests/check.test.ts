import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, describe, expect, it } from 'vitest';
import { check } from '../packages/cli/src/check.js';

// inside the repo, so the project resolves svelte-check and svelte from its node_modules
const base = fileURLToPath(new URL('./.check-tmp/', import.meta.url));
afterAll(() => rmSync(base, { recursive: true, force: true }));

const tsconfig = JSON.stringify({
  compilerOptions: { strict: true, target: 'esnext', module: 'esnext', moduleResolution: 'bundler', verbatimModuleSyntax: true },
});

function project(name: string, files: Record<string, string>): string {
  const dir = join(base, name);
  const defaults = { 'svelte.config.js': 'export default {};\n', 'tsconfig.json': tsconfig, '.gitignore': 'build\n' };
  for (const [file, text] of Object.entries({ ...defaults, ...files })) {
    mkdirSync(join(dir, file, '..'), { recursive: true });
    writeFileSync(join(dir, file), text);
  }
  return dir;
}

async function run(dir: string) {
  const lines: string[] = [];
  const code = await check(dir, { log: (line) => lines.push(line) });
  return { code, output: lines.join('\n') };
}

const card = [
  '<script lang="ts">',
  '  let { title }: { title: string } = $props();',
  '</script>',
  '',
  '<template lang="braceml">',
  "  h2 '{title}'",
  '</template>',
  '',
].join('\n');

describe('braceml check', () => {
  it('reports type errors at their place in the BraceML block', async () => {
    const dir = project('errors', {
      'src/Card.svelte': card,
      'src/App.svelte': [
        '<script lang="ts">',
        "  import Card from './Card.svelte';",
        '  let count = $state(0);',
        '</script>',
        '',
        '<template lang="braceml">',
        '  div {',
        "    p 'Clicked {cuont} times'",
        '    Card title={count}',
        '  }',
        '</template>',
        '',
      ].join('\n'),
    });
    const { code, output } = await run(dir);
    expect(code).toBe(1);
    expect(output).toContain(`${join(dir, 'src', 'App.svelte')}:8:17\nError: Cannot find name 'cuont'`);
    expect(output).toContain(`${join(dir, 'src', 'App.svelte')}:9:10\nError: Type 'number' is not assignable to type 'string'`);
    expect(output).toContain('svelte-check found 2 errors and 0 warnings in 1 file');
    expect(readFileSync(join(dir, '.braceml-check', '.gitignore'), 'utf8')).toContain('*');
  }, 60_000);

  it('exits with 0 for a clean project and removes stale copies', async () => {
    const dir = project('clean', { 'src/Card.svelte': card });
    mkdirSync(join(dir, '.braceml-check', 'src'), { recursive: true });
    writeFileSync(join(dir, '.braceml-check', 'src', 'Gone.svelte'), '<p>{missing}</p>\n');
    const { code, output } = await run(dir);
    expect(code).toBe(0);
    expect(output).toContain('svelte-check found 0 errors and 0 warnings');
    expect(existsSync(join(dir, '.braceml-check', 'src', 'Gone.svelte'))).toBe(false);
  }, 60_000);

  it('reports a BraceML syntax error and still checks the script', async () => {
    const dir = project('syntax', {
      'src/Bad.svelte': ['<script lang="ts">', '  let n: number = "x";', '</script>', '', '<template lang="braceml">', '  p {', '</template>', ''].join('\n'),
    });
    const { code, output } = await run(dir);
    expect(code).toBe(1);
    expect(output).toMatch(/Bad\.svelte:6:5\nError: Unclosed '\{' \(braceml\)/);
    expect(output).toContain(`Bad.svelte:2:7\nError: Type 'string' is not assignable to type 'number'`);
  }, 60_000);
});
