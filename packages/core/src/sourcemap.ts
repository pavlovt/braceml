export interface SourceMap {
  version: 3;
  sources: string[];
  sourcesContent: string[];
  names: string[];
  mappings: string;
}

/** A generated column that starts a copy of the source at `offset`. */
export interface Segment {
  column: number;
  offset: number;
}

export interface LineOffsets {
  code: string;
  /** for each line of code, the source offset it came from */
  offsets: (number | null)[];
  /** for each line of code, the columns where copied source starts, such as an expression */
  segments?: Segment[][];
}

/** Part of a generated file: a range of the source copied as is, or generated code. */
export type MappedPiece = { start: number; end: number } | { code: string; offsets: (number | null)[]; segments?: Segment[][] };

/**
 * A mark is `\0`, a key, the offset and `\0` at the start of a line, and the same with `\x01` inside one. The key
 * is made at random once per process, so a template that writes these characters itself, even as `\x0112\x01`,
 * never writes a mark, and its text is printed whole (audit 12-20 S9). It is kept on `globalThis`, so that two
 * copies of this module, such as those of two packages, read each other's marks. Only this module knows the
 * format: markLines and markColumn write a mark, extractLineOffsets and leadingMark read one.
 */
const KEY: string = ((globalThis as Record<symbol, unknown>)[Symbol.for('braceml.sourcemap.key')] ??= randomKey()) as string;
const MARK = `\0${KEY}`;
const MARKED = new RegExp(`^\\0${KEY}(\\d+)\\0`);
const INLINE = `\x01${KEY}`;
const INLINE_MARKS = new RegExp(`\\x01${KEY}(\\d+)\\x01`, 'g');
const LEADING = new RegExp(`^\\x01${KEY}(\\d+)\\x01`);

/** twelve random letters, which no digit of an offset can be taken for */
function randomKey(): string {
  const bytes = new Uint8Array(12);
  if (globalThis.crypto?.getRandomValues) globalThis.crypto.getRandomValues(bytes);
  else for (let i = 0; i < bytes.length; i++) bytes[i] = Math.floor(Math.random() * 256);
  return Array.from(bytes, (b) => String.fromCharCode(97 + (b % 26))).join('');
}

/** Tags lines with the offset of the node that printed them. Inner nodes keep their own tag. */
export function markLines(lines: string[], offset: number): string[] {
  return lines.map((line) => (line.startsWith(MARK) ? line : `${MARK}${offset}\0${line}`));
}

/** A mark inside a line: the code after it is copied from the source at `offset`. */
export function markColumn(offset: number): string {
  return `${INLINE}${offset}\x01`;
}

/** The markColumn mark that `text` starts with, such as the one markCopy puts before a copy, and its offset; or null. */
export function leadingMark(text: string): { mark: string; offset: number } | null {
  const found = LEADING.exec(text);
  return found ? { mark: found[0], offset: Number(found[1]) } : null;
}

/**
 * Removes the tags from markLines and markColumn. A line without a tag belongs to the
 * line above it.
 */
export function extractLineOffsets(marked: string): LineOffsets {
  const offsets: (number | null)[] = [];
  const segments: Segment[][] = [];
  const lines = marked.split('\n').map((line) => {
    const tag = MARKED.exec(line);
    offsets.push(tag ? Number(tag[1]) : (offsets.at(-1) ?? null));
    if (tag) line = line.slice(tag[0].length);
    const marks: Segment[] = [];
    let out = '';
    let last = 0;
    for (const m of line.matchAll(INLINE_MARKS)) {
      out += line.slice(last, m.index);
      marks.push({ column: out.length, offset: Number(m[1]) });
      last = m.index + m[0].length;
    }
    segments.push(marks);
    return out + line.slice(last);
  });
  return { code: lines.join('\n'), offsets, segments };
}

const BASE64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

function vlq(value: number): string {
  let rest = value < 0 ? (-value << 1) | 1 : value << 1;
  let out = '';
  do {
    const digit = rest & 31;
    rest >>>= 5;
    out += BASE64[rest > 0 ? digit | 32 : digit];
  } while (rest > 0);
  return out;
}

function lineStarts(source: string): number[] {
  const starts = [0];
  for (let i = source.indexOf('\n'); i !== -1; i = source.indexOf('\n', i + 1)) starts.push(i + 1);
  return starts;
}

function lineOf(starts: number[], offset: number): number {
  let low = 0;
  let high = starts.length - 1;
  while (low < high) {
    const mid = Math.ceil((low + high) / 2);
    if (starts[mid] <= offset) low = mid;
    else high = mid - 1;
  }
  return low;
}

/**
 * Joins pieces into one file and builds a source map for it. Each generated line
 * maps to the start of the node it came from, which is enough for stack traces,
 * compiler errors and breakpoints. Segments add a mapping where an expression or
 * other copied source starts, so a type error inside it maps to its own column.
 */
export function joinWithMap(
  source: string,
  pieces: MappedPiece[],
  filename = 'source',
): { code: string; map: SourceMap; segments: Segment[][] } {
  const generated: Segment[][] = [[]];
  let code = '';
  let column = 0;
  /** where the last piece copied from the source ended */
  let copiedTo = -1;

  const current = () => generated[generated.length - 1];
  const nextLine = () => {
    generated.push([]);
    column = 0;
  };

  for (const piece of pieces) {
    if ('code' in piece) {
      piece.code.split('\n').forEach((line, i) => {
        if (i > 0) nextLine();
        const offset = piece.offsets[i] ?? null;
        // also on the first line, which can start in the middle of a line: after an indent, or after other code
        if (offset !== null) current().push({ column: column + line.length - line.trimStart().length, offset });
        for (const s of piece.segments?.[i] ?? []) current().push({ column: column + s.column, offset: s.offset });
        column += line.length;
      });
      code += piece.code;
      continue;
    }
    let at = piece.start;
    while (at < piece.end) {
      const newline = source.indexOf('\n', at);
      const end = newline === -1 || newline >= piece.end ? piece.end : newline + 1;
      // a copy that starts in the middle of a line, after generated code, has a place of its own in the source
      if (at === piece.start || (current().length === 0 && column === 0)) current().push({ column, offset: at });
      column += end - at;
      if (source[end - 1] === '\n') nextLine();
      at = end;
    }
    code += source.slice(piece.start, piece.end);
    copiedTo = piece.end;
  }
  // the line after the last newline has no source to start from but the end of the file
  if (current().length === 0 && column === 0 && copiedTo === source.length) current().push({ column: 0, offset: copiedTo });

  for (const line of generated) line.sort((a, b) => a.column - b.column);
  const starts = lineStarts(source);
  let lastLine = 0;
  let lastColumn = 0;
  const mappings = generated
    .map((segments) => {
      let lastGenerated = 0;
      return segments
        // at one column, the segment added last is the more precise one
        .filter((s, i, all) => i === all.length - 1 || s.column !== all[i + 1].column)
        .map((s) => {
          const line = lineOf(starts, s.offset);
          const sourceColumn = s.offset - starts[line];
          const segment = vlq(s.column - lastGenerated) + vlq(0) + vlq(line - lastLine) + vlq(sourceColumn - lastColumn);
          lastGenerated = s.column;
          lastLine = line;
          lastColumn = sourceColumn;
          return segment;
        })
        .join(',');
    })
    .join(';');

  return { code, map: { version: 3, sources: [filename], sourcesContent: [source], names: [], mappings }, segments: generated };
}

/**
 * The source offset of a position in code from joinWithMap (0-based line and column):
 * the nearest segment at or before it, plus the distance from it. Exact inside copied
 * source such as expressions; near the node elsewhere. Null on a line with no mapping. With `source`, the result
 * stays on the line of the segment: generated code is often longer than what it comes from (`</li>` from `li`),
 * and its end would be a place on a later line.
 */
export function originalOffset(segments: Segment[][], line: number, column: number, source?: string): number | null {
  const found = segments[line]?.filter((s) => s.column <= column).at(-1) ?? segments[line]?.[0];
  if (!found) return null;
  const offset = found.offset + Math.max(0, column - found.column);
  if (source === undefined) return offset;
  const newline = source.indexOf('\n', found.offset);
  let end = newline === -1 ? source.length : newline;
  if (source[end - 1] === '\r') end--;
  return Math.min(offset, Math.max(end, found.offset));
}

/**
 * The 0-based position in code from joinWithMap of a source offset, when the offset is
 * inside source copied as it is, such as an expression: between two segments of a line
 * that are as far apart in the code as in the source. Null elsewhere, such as in a tag
 * name the target spells differently.
 */
export function generatedPosition(segments: Segment[][], offset: number): { line: number; column: number } | null {
  for (let line = 0; line < segments.length; line++) {
    const marks = segments[line];
    for (let i = 0; i + 1 < marks.length; i++) {
      const [from, to] = [marks[i], marks[i + 1]];
      const copied = to.column - from.column === to.offset - from.offset;
      if (copied && from.offset <= offset && offset <= to.offset) return { line, column: from.column + offset - from.offset };
    }
  }
  return null;
}
