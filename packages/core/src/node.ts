import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { classNames } from './classes.js';
import { fileKind } from './templates.js';

/** Every class name the BraceML templates under `dir` write, sorted and without repeats. */
export function collectClasses(dir: string): string[] {
  const found = new Set<string>();
  const visit = (current: string): void => {
    for (const entry of readdirSync(current, { withFileTypes: true })) {
      const path = join(current, entry.name);
      if (entry.isDirectory()) {
        if (entry.name !== 'node_modules' && !entry.name.startsWith('.')) visit(path);
        continue;
      }
      const kind = fileKind(entry.name);
      if (kind) for (const c of classNames(readFileSync(path, 'utf8'), kind)) found.add(c);
    }
  };
  visit(dir);
  return [...found].sort();
}

/** Writes the class list for Tailwind's `@source`, and only when it changes, so a watcher doesn't loop. */
export function writeClasses(classes: string[], file: string): boolean {
  const text = classes.join('\n') + (classes.length ? '\n' : '');
  if (existsSync(file) && readFileSync(file, 'utf8') === text) return false;
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, text);
  return true;
}

/**
 * Hooks that keep the class list up to date in a Vite plugin: it is written when a build starts
 * and again when a template changes. `option` is `true` for `.braceml/classes.txt` in the project
 * root, a path to write somewhere else, or off. The Vite plugins spread this into themselves.
 */
export function classListHooks(option: boolean | string | undefined) {
  let root = process.cwd();
  const write = (): void => {
    if (!option) return;
    writeClasses(collectClasses(root), typeof option === 'string' ? resolve(root, option) : join(root, '.braceml', 'classes.txt'));
  };
  return {
    configResolved(config: { root: string }) {
      root = config.root;
    },
    buildStart: write,
    watchChange(id: string) {
      if (fileKind(id.split('?')[0]) !== null) write();
    },
  };
}
