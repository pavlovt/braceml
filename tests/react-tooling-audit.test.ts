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
    // a map whose source is the compiled code: it is composed with BraceML's, so it now points into the source
    expect(out.map.sources).toEqual([join(root, 'a.jsx')]);
    rmSync(root, { recursive: true, force: true });
  });

  /** a transformer that adds `lines` lines on top of the code, with the map of it (and no source of its own but 'compiled.jsx') */
  function withHeader(root: string, lines: number, mapping?: string) {
    const fake = join(root, 'node_modules', 'fake');
    mkdirSync(fake, { recursive: true });
    writeFileSync(join(root, 'package.json'), '{}');
    writeFileSync(
      join(fake, 'index.js'),
      `exports.createTransformer = () => ({ process: (source) => {
        const n = source.split('\\n').length;
        const map = { version: 3, sources: ['compiled.jsx'], names: [], mappings: ${JSON.stringify(mapping ?? '')} || ${JSON.stringify(';'.repeat(lines))} + 'AAAA' + ';AACA'.repeat(n - 1) };
        return { code: '//\\n'.repeat(${lines}) + source, map };
      } });`,
    );
  }

  it('chains the map of the transformer after BraceML with its own, so a stack trace points into the source', () => {
    const root = mkdtempSync(join(tmpdir(), 'braceml-jest-chain-'));
    withHeader(root, 2);
    const source = "import { braceml } from '@braceml/react';\n\nexport const A = ({ name }) => braceml`\n  ul {\n    li 'Hi {name}'\n  }\n`;\n";
    const filename = join(root, 'a.jsx');
    const own = transformBraceML(source, filename)!;
    const out = createTransformer({ transformer: 'fake' }).process(source, filename, { config: { rootDir: root }, configString: '{}' }) as {
      code: string;
      map: { sources: string[]; sourcesContent?: string[]; mappings: string };
    };
    expect(out.map.sources).toEqual([filename]);
    expect(out.map.sourcesContent).toEqual([source]);
    const before = new TraceMap(own.map as never);
    const after = new TraceMap(out.map as never);
    const compiledLines = own.code.split('\n').length;
    expect(out.code.split('\n').length).toBe(compiledLines + 2);
    // line `n` of the compiled code is line `n + 2` of the final code, and both point to the same place in the source
    let checked = 0;
    for (let n = 1; n <= compiledLines; n++) {
      const was = originalPositionFor(before, { line: n, column: 0 });
      if (was.line === null) continue;
      expect(originalPositionFor(after, { line: n + 2, column: 0 })).toMatchObject({ line: was.line, column: was.column, source: filename });
      checked++;
    }
    expect(checked).toBeGreaterThan(3);
    // the header lines have no place in the source
    expect(originalPositionFor(after, { line: 1, column: 0 }).line).toBeNull();
    rmSync(root, { recursive: true, force: true });
  });

  it('keeps the map of the transformer when it can not be read', () => {
    const root = mkdtempSync(join(tmpdir(), 'braceml-jest-bad-'));
    withHeader(root, 1, '!!!not a map');
    const source = "import { braceml } from '@braceml/react';\nexport const A = () => braceml`p 'x'`;\n";
    const out = createTransformer({ transformer: 'fake' }).process(source, join(root, 'a.jsx'), { config: { rootDir: root }, configString: '{}' }) as {
      map: { sources: string[] };
    };
    expect(out.map.sources).toEqual(['compiled.jsx']);
    rmSync(root, { recursive: true, force: true });
  });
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
