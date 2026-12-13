/**
 * Completion and hover for expressions in a BraceML block come from the Svelte or Vue
 * extension, asked about the compiled file in the `braceml check` copy of the project.
 * This module finds that copy, writes the compiled file into it, and maps positions
 * between the two. It doesn't use the VS Code API, so it can be tested on its own.
 */
import { readFileSync } from 'node:fs';
import { dirname, join, relative, sep } from 'node:path';
import { generatedPosition, originalOffset } from '@braceml/core';
import { findProjectRoot, Mirror, MIRROR, projectKind } from '@braceml/cli/check';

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

export interface ForwardOptions {
  /** the `braceml.allowUnknownTags` setting: the compiler of the project accepts any lower-case tag name */
  allowUnknownTags?: boolean;
}

/** by `same(root)` */
const mirrors = new Map<string, Mirror>();

/** Windows paths are case-insensitive, and VS Code writes the drive letter in lower case: `c:\app`, not `C:\app` */
const same = (path: string) => (process.platform === 'win32' ? path.toLowerCase() : path);

/** the copy of the project `file` is in, made on first use */
function mirrorFor(file: string, component: boolean, allowUnknownTags: boolean): { mirror: Mirror; rel: string } | null {
  // the copy's own files are copies already
  if (same(file).includes(`${sep}${MIRROR}${sep}`)) return null;
  const root = findProjectRoot(dirname(file));
  const kind = root && projectKind(root);
  if (!root || (kind !== 'svelte' && kind !== 'vue') || (component && !file.endsWith(`.${kind}`))) return null;
  let mirror = mirrors.get(same(root));
  // a changed setting compiles the project again
  if (!mirror || mirror.allowUnknownTags !== allowUnknownTags) {
    mirror = new Mirror(root, kind, undefined, false, allowUnknownTags);
    mirror.sync();
    mirrors.set(same(root), mirror);
  }
  return { mirror, rel: relative(root, file) };
}

/**
 * Compiles `text`, the editor's content of `file`, into the copy, and returns where
 * `offset` is in it. Null outside an expression, or when the file isn't in a Svelte or
 * Vue project.
 */
export function forward(file: string, text: string, offset: number, options: ForwardOptions = {}): Forwarded | null {
  const found = mirrorFor(file, true, options.allowUnknownTags ?? false);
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
  const root = [...mirrors.keys()].filter((r) => same(file).startsWith(r + sep)).sort((a, b) => b.length - a.length)[0];
  if (root && !same(file).includes(`${sep}${MIRROR}${sep}`)) {
    const mirror = mirrors.get(root)!;
    mirror.update(relative(mirror.root, file));
  }
}

/** compiled code and the open copy of it, which VS Code reads with one kind of line end */
export const sameCode = (a: string, b: string): boolean => a.replace(/\r\n/g, '\n') === b.replace(/\r\n/g, '\n');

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
