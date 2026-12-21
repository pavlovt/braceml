/**
 * Source maps, composed: the map of a transformer that read BraceML's output (`outer`: its output to the compiled
 * code) with BraceML's own (`inner`: the compiled code to the file), which gives its output to the file.
 * Only what a Jest transform needs: one source in `inner`, and the first source of `outer` read as the compiled code.
 */
import type { SourceMap } from '@braceml/core';

const BASE64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

/** a segment of a map: the generated column, and the place it maps to, when it maps to one */
interface Mapping {
  column: number;
  source?: number;
  line?: number;
  col?: number;
  name?: number;
}

function decode(mappings: string): Mapping[][] {
  const lines: Mapping[][] = [];
  let source = 0;
  let line = 0;
  let col = 0;
  let name = 0;
  for (const text of mappings.split(';')) {
    const segments: Mapping[] = [];
    let column = 0;
    for (const part of text.split(',')) {
      if (!part) continue;
      const fields: number[] = [];
      let value = 0;
      let shift = 0;
      for (const char of part) {
        const digit = BASE64.indexOf(char);
        if (digit === -1) throw new Error('Not a source map');
        value += (digit & 31) * 2 ** shift;
        if (digit & 32) shift += 5;
        else {
          fields.push(value % 2 ? -(value - 1) / 2 : value / 2);
          value = 0;
          shift = 0;
        }
      }
      if (shift !== 0 || ![1, 4, 5].includes(fields.length)) throw new Error('Not a source map');
      column += fields[0];
      if (fields.length === 1) {
        segments.push({ column });
        continue;
      }
      source += fields[1];
      line += fields[2];
      col += fields[3];
      if (fields.length === 5) name += fields[4];
      segments.push({ column, source, line, col, ...(fields.length === 5 ? { name } : {}) });
    }
    lines.push(segments);
  }
  return lines;
}

function vlq(value: number): string {
  let rest = value < 0 ? -value * 2 + 1 : value * 2;
  let out = '';
  do {
    const digit = rest % 32;
    rest = Math.floor(rest / 32);
    out += BASE64[rest > 0 ? digit + 32 : digit];
  } while (rest > 0);
  return out;
}

/** a map as an object, from the object or its JSON; null when it is something else */
function asMap(map: unknown): { sources?: string[]; names?: string[]; mappings: string; file?: string } | null {
  try {
    const value = typeof map === 'string' ? JSON.parse(map) : map;
    return value && typeof value === 'object' && typeof (value as { mappings?: unknown }).mappings === 'string' && !('sections' in value)
      ? (value as { mappings: string })
      : null;
  } catch {
    return null;
  }
}

/**
 * `outer` composed with `inner`: each segment of `outer` is taken to the place that the last segment of `inner`
 * at or before its place in the compiled code has, and is dropped where there is none. `null` when `outer` can't be read.
 */
export function composeMaps(outer: unknown, inner: SourceMap): SourceMap | null {
  const top = asMap(outer);
  if (!top) return null;
  let mapped: Mapping[][];
  let below: Mapping[][];
  try {
    mapped = decode(top.mappings);
    below = decode(inner.mappings);
  } catch {
    return null;
  }
  const names: string[] = [];
  let source = 0;
  let line = 0;
  let col = 0;
  let name = 0;
  const mappings = mapped
    .map((segments) => {
      let column = 0;
      const out: string[] = [];
      for (const s of segments) {
        if (s.line === undefined || s.col === undefined) continue;
        const into = below[s.line]?.filter((b) => b.column <= s.col!).at(-1);
        if (into?.line === undefined || into.col === undefined) continue;
        let text = vlq(s.column - column) + vlq(0 - source) + vlq(into.line - line) + vlq(into.col - col);
        column = s.column;
        source = 0;
        line = into.line;
        col = into.col;
        const written = s.name === undefined ? undefined : top.names?.[s.name];
        if (written !== undefined) {
          let at = names.indexOf(written);
          if (at === -1) at = names.push(written) - 1;
          text += vlq(at - name);
          name = at;
        }
        out.push(text);
      }
      return out.join(',');
    })
    .join(';');
  return { version: 3, ...(top.file ? { file: top.file } : {}), sources: inner.sources, sourcesContent: inner.sourcesContent, names, mappings } as SourceMap;
}
