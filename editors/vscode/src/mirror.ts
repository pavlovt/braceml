/**
 * Completion and hover for expressions in a BraceML block come from the Svelte or Vue
 * extension, asked about the compiled file in the `braceml check` copy of the project.
 * This module finds that copy, writes the compiled file into it, and maps positions
 * between the two. It doesn't use the VS Code API, so it can be tested on its own.
 */
import { readFileSync } from 'node:fs';
import { dirname, join, relative, sep } from 'node:path';
import { generatedPosition, originalOffset } from '@braceml/core';
import { findProjectRoot, Mirror, MIRROR, projectKind } from '../../../packages/cli/src/check.js';

/** A position in a BraceML expression, and where it is in the compiled copy. */
export interface Forwarded {
  /** the compiled file in the copy */
  file: string;
  /** its text, which the editor must have loaded before it is asked */
  code: string;
  line: number;
  character: number;
  /** a 0-based position in the compiled file as an offset in the original, or null */
  toSource(line: number, character: number): number | null;
}

const mirrors = new Map<string, Mirror>();

/** the copy of the project `file` is in, made on first use */
function mirrorFor(file: string, component: boolean): { mirror: Mirror; rel: string } | null {
  // the copy's own files are copies already
  if (file.includes(`${sep}${MIRROR}${sep}`)) return null;
  const root = findProjectRoot(dirname(file));
  const kind = root && projectKind(root);
  if (!root || (kind !== 'svelte' && kind !== 'vue') || (component && !file.endsWith(`.${kind}`))) return null;
  let mirror = mirrors.get(root);
  if (!mirror) {
    mirror = new Mirror(root, kind);
    mirror.sync();
    mirrors.set(root, mirror);
  }
  return { mirror, rel: relative(root, file) };
}

/**
 * Compiles `text`, the editor's content of `file`, into the copy, and returns where
 * `offset` is in it. Null outside an expression, or when the file isn't in a Svelte or
 * Vue project.
 */
export function forward(file: string, text: string, offset: number): Forwarded | null {
  const found = mirrorFor(file, true);
  if (!found) return null;
  const { mirror, rel } = found;
  mirror.write(rel, Buffer.from(text));
  const segments = mirror.files.get(rel)?.segments;
  const at = segments && generatedPosition(segments, offset);
  if (!segments || !at) return null;
  const copy = join(mirror.dir, rel);
  return {
    file: copy,
    code: readFileSync(copy, 'utf8'),
    line: at.line,
    character: at.column,
    toSource: (line, character) => originalOffset(segments, line, character),
  };
}

/** keeps the copy of a saved or changed file up to date, so imports see its exports */
export function updated(file: string): void {
  // only projects a request already copied; the nearest one, when projects are nested
  const root = [...mirrors.keys()].filter((r) => file.startsWith(r + sep)).sort((a, b) => b.length - a.length)[0];
  if (root && !file.includes(`${sep}${MIRROR}${sep}`)) mirrors.get(root)!.update(relative(root, file));
}

type Labelled = { label: string | { label: string } };
const labelOf = (item: Labelled) => (typeof item.label === 'string' ? item.label : item.label.label);

/**
 * The forwarded completion items that the original file doesn't already get from other
 * extensions. VS Code merges every provider's list without removing duplicates.
 */
export function notListed<T extends Labelled>(forwarded: T[], original: Labelled[]): T[] {
  const listed = new Set(original.map(labelOf));
  return forwarded.filter((item) => !listed.has(labelOf(item)));
}
