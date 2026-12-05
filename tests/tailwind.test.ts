import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { describe, expect, it } from 'vitest';
import { classNames } from '@braceml/core';
import { collectClasses, writeClasses } from '../packages/cli/src/classes.js';

// Tailwind is a dependency of the playground, so resolve it from there
const playground = createRequire(fileURLToPath(new URL('../playground/package.json', import.meta.url)));
const fromVite = createRequire(playground.resolve('@tailwindcss/vite'));

async function build(base: string): Promise<string> {
  const { compile } = await import(pathToFileURL(fromVite.resolve('@tailwindcss/node')).href);
  const { Scanner } = fromVite('@tailwindcss/oxide');
  const css = playground.resolve('tailwindcss/index.css').replace(/\\/g, '/');
  const compiler = await compile(`@import "${css}"; @source "./.braceml/classes.txt";`, { base, onDependency() {} });
  return compiler.build(new Scanner({ sources: compiler.sources }).scan());
}

describe('Tailwind and selector classes', () => {
  const source = ".card.flex.gap-2 {\n  p.text-sm.font-bold.px-4 'x'\n}\n";

  it('misses the classes before the last one in a chain', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'braceml-tw-'));
    mkdirSync(join(dir, 'src'));
    writeFileSync(join(dir, 'src', 'a.braceml'), source);
    const css = await build(dir);
    expect(css).not.toContain('.gap-2');
    expect(css).not.toContain('.text-sm');
  });

  it('finds every class through the list that braceml classes writes', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'braceml-tw-'));
    mkdirSync(join(dir, 'src'));
    writeFileSync(join(dir, 'src', 'a.braceml'), source);
    expect(classNames(source, 'braceml')).toContain('gap-2');
    writeClasses(collectClasses(dir), join(dir, '.braceml', 'classes.txt'));
    const css = await build(dir);
    for (const c of ['flex', 'gap-2', 'text-sm', 'font-bold', 'px-4']) expect(css, c).toContain(`.${c}`);
  });
});
