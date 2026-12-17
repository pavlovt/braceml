import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

// AGENTS.md: a `<template lang="braceml">` block, or a `braceml` tagged template, is found with `findTemplates` from
// @braceml/core, so a package outside core has no regex or search of its own for `<template` or `</template>`.
// The audit found that job written five times, with five different bugs.

const packages = fileURLToPath(new URL('../packages/', import.meta.url));

/** a regex literal that holds `<template`, or a string with it given to a search method */
const LOOKS_FOR = /\/[^\n/]*<\/?template[^\n/]*\/[dgimsuvy]*|\b(?:indexOf|lastIndexOf|includes|search|match|matchAll|test|exec|startsWith)\(\s*['"`]<\/?template/;

/** The files outside core that may look for `<template`, as `package/path`, with the reason. */
const allowed: Record<string, string> = {
  'convert/src/svelte.ts': 'asks only whether a file already has a braceml block, before it converts the markup of a .svelte file',
  'convert/src/vue.ts': 'asks only whether a file already has a braceml block, before it converts the <template> of a .vue file',
  'prettier-plugin/src/index.ts': 'tests the opening tag of a `<template>` that Prettier has already found in the Svelte or Astro AST',
  'astro/src/vite.ts': 'a quick `includes` before findTemplates, to skip a file with no template',
  'vue/src/vite.ts': 'a quick `includes` before findTemplates, to skip a file with no template',
  'svelte/src/index.ts': 'a quick `includes` before findTemplates, to skip a file with no template',
};

function sources(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return sources(path);
    return /\.tsx?$/.test(name) && !name.endsWith('.d.ts') ? [path] : [];
  });
}

const comment = /^\s*(?:\/\/|\/\*|\*)/;

/** the lines of a file, outside comments, that look for a template block */
const looks = (file: string) =>
  readFileSync(file, 'utf8')
    .split('\n')
    .map((text, i) => ({ line: i + 1, text }))
    .filter(({ text }) => !comment.test(text) && LOOKS_FOR.test(text));

const found = new Map<string, number[]>();
for (const pkg of readdirSync(packages)) {
  if (pkg === 'core') continue;
  const src = join(packages, pkg, 'src');
  try {
    statSync(src);
  } catch {
    continue;
  }
  for (const file of sources(src)) {
    const lines = looks(file);
    if (lines.length) found.set(`${pkg}/${file.slice(src.length - 3).replace(/\\/g, '/')}`, lines.map((l) => l.line));
  }
}

describe('only core looks for a template block', () => {
  it('has no other file that does, apart from the allowed ones', () => {
    const extra = [...found].filter(([file]) => !(file in allowed)).map(([file, lines]) => `${file}:${lines.join(',')}`);
    expect(extra, 'use findTemplates from @braceml/core, or add the file to `allowed` with the reason').toEqual([]);
  });

  it('has no allowed file that has stopped looking', () => {
    expect(Object.keys(allowed).filter((file) => !found.has(file))).toEqual([]);
  });

  it('knows what a search looks like', () => {
    expect(LOOKS_FOR.test("const m = /<template\\b[^>]*lang=/.exec(s)")).toBe(true);
    expect(LOOKS_FOR.test("if (!code.includes('<template')) return null;")).toBe(true);
    expect(LOOKS_FOR.test("const end = text.indexOf('</template>', at);")).toBe(true);
    expect(LOOKS_FOR.test('return [`${pad}<template ${extra.join(\' \')}>`];')).toBe(false);
  });
});
