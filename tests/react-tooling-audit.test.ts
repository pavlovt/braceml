// WP22 of the 2026-12-20 audit: Prettier's Tailwind sorter and embed, the React Vite plugin and Jest transform, Await.
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { TraceMap, originalPositionFor } from '@jridgewell/trace-mapping';
import * as prettier from 'prettier';
import { describe, expect, it } from 'vitest';
import plugin from '@braceml/prettier-plugin';
import { transformBraceML } from '@braceml/react/vite';
import { createTransformer } from '../packages/react/src/jest.js';

const optional = createRequire(fileURLToPath(new URL('../packages/prettier-plugin/package.json', import.meta.url)));

describe('Prettier plugin', () => {
  const tailwindPlugin = optional.resolve('prettier-plugin-tailwindcss');
  const sveltePlugin = optional.resolve('prettier-plugin-svelte');
  const source = "p class=\"p-4 flex\" 'b'\n";

  it('formats without sorting when the sorter can not be created, and does not keep the failure', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'braceml-tw-'));
    // (Tailwind's own code remembers an unreadable stylesheet, so a retry of the same path can't be shown here)
    const stylesheet = join(dir, 'missing.css');
    const options = { parser: 'braceml', plugins: [tailwindPlugin, plugin], tailwindStylesheet: stylesheet };
    // the stylesheet is not there: createSorter throws, and the file is still formatted
    expect(await prettier.format(source, options)).toBe(source);
    expect(await prettier.format(source, options)).toBe(source);
    rmSync(dir, { recursive: true, force: true });
  });

  it('leaves a BraceML template with a long opening tag to the plugin, not to the Svelte embed', async () => {
    const attrs = Array.from({ length: 12 }, (_, i) => `data-attribute-${i}="value ${i}"`).join(' ');
    const template = `<template ${attrs} lang="braceml">\n  ul {\n    li 'a'\n  }\n</template>`;
    expect(template.indexOf('lang=')).toBeGreaterThan(200);
    const output = await prettier.format(`${template}\n`, { parser: 'svelte', plugins: [sveltePlugin, plugin] });
    expect(output).toBe(`${template}\n`);
  });
});

describe('the React Vite plugin', () => {
  const template = (lines: string[], head: string[]) => [...head, "import { braceml } from '@braceml/react';", 'export const A = () => braceml`', ...lines, '`;', ''].join('\n');
  const body = ['  ul {', "    .a.1 'x'", '  }'];

  it('reports a warning at its line and column in the file, after escaped backticks too', () => {
    const warnings: string[] = [];
    const code = template(['  p title="\\`\\`" \'x\'', ...body], ['const before = 1;', 'const more = 2;']);
    transformBraceML(code, 'a.jsx', { warn: (message) => warnings.push(message) });
    expect(warnings).toHaveLength(1);
    const line = code.split('\n').findIndex((l) => l.includes('.a.1')) + 1;
    expect(warnings[0]).toContain(`a.jsx:${line}:`);
    // the column of `a.1`, which follows the dot
    const column = code.split('\n')[line - 1].indexOf('a.1') + 1;
    expect(warnings[0]).toContain(`a.jsx:${line}:${column}`);
  });

  it('reports a warning at its column when an escape comes before it on the same line', () => {
    const warnings: string[] = [];
    const code = template(['  p title="\\`\\`" > .a.1 \'x\''], []);
    transformBraceML(code, 'a.jsx', { warn: (message) => warnings.push(message) });
    const line = code.split('\n').findIndex((l) => l.includes('.a.1')) + 1;
    const column = code.split('\n')[line - 1].indexOf('a.1') + 1;
    expect(warnings[0]).toContain(`a.jsx:${line}:${column}`);
  });

  it.each(["'use client';", '"use server";'])('keeps %s the first statement', (directive) => {
    const code = template(["  p 'x {y}'"], [directive]);
    const out = transformBraceML(code, 'a.jsx')!;
    expect(out.code.trimStart().startsWith(directive)).toBe(true);
    expect(out.code.indexOf('import')).toBeGreaterThan(out.code.indexOf(directive));
  });

  it('keeps a pragma on line 1 as a comment of its own', () => {
    const code = template(["  p 'x'", '  Fragment { p \'y\' }'], ['// @ts-nocheck']);
    const out = transformBraceML(code, 'a.tsx')!;
    expect(out.code.split('\n')[0]).toBe('// @ts-nocheck');
  });

  it('maps the lines after a line-1 pragma and the import back to the source', () => {
    const code = template(["  Fragment { p 'x' }"], ['// @ts-nocheck']);
    const out = transformBraceML(code, 'a.tsx')!;
    const map = new TraceMap(out.map as never);
    const generated = out.code.split('\n');
    const at = generated.findIndex((l) => l.includes('export const A'));
    expect(originalPositionFor(map, { line: at + 1, column: 0 })).toMatchObject({ line: code.split('\n').findIndex((l) => l.includes('export const A')) + 1 });
    expect(originalPositionFor(map, { line: 1, column: 0 })).toMatchObject({ line: 1 });
  });
});

describe('the Jest transform', () => {
  it('returns the map of the transformer after BraceML, not of the compiled code, when that has one', () => {
    const root = mkdtempSync(join(tmpdir(), 'braceml-jest-map-'));
    const fake = join(root, 'node_modules', 'fake');
    mkdirSync(fake, { recursive: true });
    writeFileSync(join(root, 'package.json'), '{}');
    writeFileSync(
      join(fake, 'index.js'),
      `exports.createTransformer = () => ({ process: (source) => ({ code: source, map: { version: 3, sources: ['compiled.jsx'], names: [], mappings: 'AAAA' } }) });`,
    );
    const source = "import { braceml } from '@braceml/react';\nexport const A = ({ name }) => braceml`p 'Hi {name}'`;\n";
    const out = createTransformer({ transformer: 'fake' }).process(source, join(root, 'a.jsx'), { config: { rootDir: root }, configString: '{}' }) as {
      map: { sources: string[] };
    };
    // today: the inner map, which is of the compiled code
    expect(out.map.sources).toEqual(['compiled.jsx']);
    rmSync(root, { recursive: true, force: true });
  });

  // Composing the two maps needs a remapping helper (@ampproject/remapping, or decoding the maps with
  // @jridgewell/trace-mapping); neither is a dependency of @braceml/react, and none may be added in this work package.
  it.todo('chains the map of the transformer after BraceML with its own, so a stack trace points into the source');
});

describe('the React Vite plugin, the first line', () => {
  it('maps line 1 after a directive back to line 1', () => {
    const code = ["'use client';", "import { braceml } from '@braceml/react';", 'export const A = () => braceml`', "  p class={['a', on && 'b']} 'z'", '`;', ''].join('\n');
    const out = transformBraceML(code, 'a.jsx')!;
    expect(out.code.split('\n')[0]).toContain("'use client'");
    const map = new TraceMap(out.map as never);
    expect(originalPositionFor(map, { line: 1, column: 0 })).toMatchObject({ line: 1, column: 0 });
    const at = out.code.split('\n').findIndex((l) => l.includes('export const A')) + 1;
    expect(at).toBe(3);
    expect(originalPositionFor(map, { line: at, column: 0 })).toMatchObject({ line: 3 });
  });
});
