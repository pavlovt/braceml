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

// AGENTS.md: a name that comes from data is looked up with `Object.hasOwn`, never `in` or a plain `[]`. A module-level
// table written as an object literal has `constructor`, `toString` and `__proto__` too, so `TABLE[name]` with a name
// from a template (an attribute, a directive, a tag) reads a function. The audit found it in react and in four more.

const TABLE = /^(?:export )?const ([A-Za-z_]\w*)\b[^=\n]*= \{/;
const EXPORTED_TABLE = /^export const ([A-Za-z_]\w*)\b[^=\n]*= \{/;

/**
 * `TABLE[x]` with x not a literal, and `x in TABLE`, as the table's name and the line, unless the file reads it with Object.hasOwn.
 * `imported` are the tables other files of the package export: one counts only where the file imports it by name. A table
 * that is re-exported through another module or imported under another name is not followed.
 */
function unguardedLookups(source: string, imported: string[] = []): { table: string; line: number }[] {
  const lines = source.split('\n');
  const own = lines.flatMap((text) => TABLE.exec(text)?.[1] ?? []);
  const tables = [...own, ...imported.filter((name) => !own.includes(name) && new RegExp(`import\\s[^;]*\\b${name}\\b[^;]*from`).test(source))];
  const found: { table: string; line: number }[] = [];
  for (const table of tables) {
    if (new RegExp(`Object\\.hasOwn\\(${table},`).test(source)) continue;
    const lookup = new RegExp(`\\b${table}\\[(?!['"\`\\d])|\\bin ${table}\\b`);
    lines.forEach((text, i) => {
      if (!comment.test(text) && lookup.test(text)) found.push({ table, line: i + 1 });
    });
  }
  return found;
}

/** A table that is read with a name from the program itself, not from a template or from data, as `package/path:TABLE`. */
const ownKeys: Record<string, string> = {
  'cli/src/migrate.ts:SOURCES': 'indexed by the kind of a migration, which the command line has already checked',
  'cli/src/mirror.ts:COMPILERS': 'indexed by the kind of a mirror, one of the three the code names',
  'cli/src/preview-data.ts:ESCAPES': 'indexed by the one character after a backslash, which is never a member name',
};

describe('a table written as an object literal is read by own property', () => {
  const unguarded = new Map<string, number[]>();
  for (const pkg of readdirSync(packages)) {
    const src = join(packages, pkg, 'src');
    try {
      statSync(src);
    } catch {
      continue;
    }
    const files = sources(src).map((file) => ({ file, text: readFileSync(file, 'utf8') }));
    const exported = files.flatMap(({ text }) => text.split('\n').flatMap((line) => EXPORTED_TABLE.exec(line)?.[1] ?? []));
    for (const { file, text } of files) {
      const path = `${pkg}/${file.slice(src.length - 3).replace(/\\/g, '/')}`;
      for (const { table, line } of unguardedLookups(text, exported)) {
        unguarded.set(`${path}:${table}`, [...(unguarded.get(`${path}:${table}`) ?? []), line]);
      }
    }
  }

  it('has no lookup by a name outside Object.hasOwn, apart from the allowed ones', () => {
    const extra = [...unguarded].filter(([key]) => !(key in ownKeys)).map(([key, lines]) => `${key}:${lines.join(',')}`);
    expect(extra, 'read the table with Object.hasOwn(TABLE, name), or make it a Map, or add it to `ownKeys` with the reason').toEqual([]);
  });

  it('has no allowed table that is no longer read this way', () => {
    expect(Object.keys(ownKeys).filter((key) => !unguarded.has(key))).toEqual([]);
  });

  it('knows what a lookup looks like', () => {
    expect(unguardedLookups("const A: Record<string, string> = {\n  x: 'y',\n};\nconst v = A[name];")).toEqual([{ table: 'A', line: 4 }]);
    expect(unguardedLookups("const A = {\n  x: 'y',\n};\nif (name in A) go();")).toEqual([{ table: 'A', line: 4 }]);
    expect(unguardedLookups("const A = {\n  x: 'y',\n};\nconst v = A['x'];")).toEqual([]);
    expect(unguardedLookups("const A = {\n  x: 'y',\n};\nconst v = Object.hasOwn(A, name) ? A[name] : null;")).toEqual([]);
    // a table another file exports, read where it is imported
    expect(unguardedLookups("import { A, B } from './data.js';\nconst v = A[name];", ['A'])).toEqual([{ table: 'A', line: 2 }]);
    expect(unguardedLookups("import { B } from './data.js';\nconst v = A[name];", ['A'])).toEqual([]);
    expect(unguardedLookups("import { A } from './data.js';\nconst v = Object.hasOwn(A, name) ? A[name] : null;", ['A'])).toEqual([]);
  });
});
