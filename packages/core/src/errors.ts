export interface Position {
  line: number; // 1-based
  column: number; // 1-based
}

/** the offsets where the lines of the last two sources start: the errors of one parse share it, and two files can alternate */
const lineIndexes: { source: string; starts: number[] }[] = [];

function lineStarts(source: string): number[] {
  const at = lineIndexes.findIndex((index) => index.source === source);
  if (at !== -1) return lineIndexes[at].starts;
  const starts = [0];
  for (let i = source.indexOf('\n'); i !== -1; i = source.indexOf('\n', i + 1)) starts.push(i + 1);
  lineIndexes.unshift({ source, starts });
  lineIndexes.length = Math.min(lineIndexes.length, 2);
  return starts;
}

export function positionAt(source: string, offset: number): Position {
  const starts = lineStarts(source);
  const at = Math.max(0, Math.min(offset, source.length));
  // the last line that starts at or before `at`
  let lo = 0;
  let hi = starts.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (starts[mid] <= at) lo = mid;
    else hi = mid - 1;
  }
  return { line: lo + 1, column: Math.max(offset, 0) - starts[lo] + 1 };
}

/** line `n` (1-based) without its line break, as `source.split(/\r?\n/)` gives it */
function lineText(source: string, starts: number[], n: number): string {
  if (n < starts.length) return source.slice(starts[n - 1], starts[n] - 1).replace(/\r$/, '');
  return source.slice(starts[n - 1]);
}

/** the lines around `offset`, with a caret under it, or `^^^` up to `endOffset` when that is on the same line; tabs are kept so the caret lines up */
export function codeFrame(source: string, requested: number, endOffset?: number): string {
  // an offset outside the source puts the caret at the start or the end of it, not columns away
  const offset = Math.max(0, Math.min(requested, source.length));
  const { line, column } = positionAt(source, offset);
  const starts = lineStarts(source);
  const from = Math.max(1, line - 2);
  const to = Math.min(starts.length, line + 1);
  const width = String(to).length;
  const out: string[] = [];
  for (let n = from; n <= to; n++) {
    const marker = n === line ? '>' : ' ';
    const text = lineText(source, starts, n);
    out.push(`${marker} ${String(n).padStart(width)} | ${text}`);
    if (n === line) {
      const pad = text.slice(0, column - 1).replace(/[^\t]/g, ' ').padEnd(column - 1, ' ');
      const length = endOffset !== undefined ? Math.min(endOffset - offset, text.length - (column - 1)) : 1;
      out.push(`  ${' '.repeat(width)} | ${pad}${'^'.repeat(Math.max(1, length))}`);
    }
  }
  return out.join('\n');
}

/** the most errors of one file that are printed */
export const MAX_ERRORS = 20;

/**
 * `first` with the `others` added to its message as `line:col message` lines, 20 errors at most and then a count.
 * For a Vite plugin, which can only throw one error.
 */
export function withOthers(first: BraceMLError, others: BraceMLError[]): BraceMLError {
  if (others.length === 0) return first;
  const lines = others.slice(0, MAX_ERRORS - 1).map((e) => `${e.line}:${e.column} ${e.reason}`);
  const more = others.length - lines.length;
  if (more > 0) lines.push(`${more} more error${more === 1 ? '' : 's'}`);
  first.message += `\n\nOther errors in this file:\n${lines.join('\n')}`;
  first.others = others;
  return first;
}

export class BraceMLError extends Error {
  /** the message alone, without the position and code frame */
  readonly reason: string;
  readonly line: number;
  readonly column: number;
  readonly offset: number;
  /** where the code the error is about ends, when the parser knows; the error covers `offset` up to it */
  readonly endOffset?: number;
  readonly frame: string;
  readonly filename?: string;
  /** the other errors of the same file, when the parser found several (see `parseAll`) */
  others?: BraceMLError[];

  constructor(message: string, source: string, offset: number, filename?: string, endOffset?: number) {
    const pos = positionAt(source, offset);
    const frame = codeFrame(source, offset, endOffset);
    const where = `${filename ? filename + ':' : ''}${pos.line}:${pos.column}`;
    super(`${message} (${where})\n\n${frame}`);
    this.name = 'BraceMLError';
    this.reason = message;
    this.line = pos.line;
    this.column = pos.column;
    this.offset = offset;
    if (endOffset !== undefined && endOffset > offset) this.endOffset = endOffset;
    this.frame = frame;
    this.filename = filename;
  }
}
