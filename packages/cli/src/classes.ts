import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { classNames, fileKind } from '@braceml/core';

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
