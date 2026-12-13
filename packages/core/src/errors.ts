export interface Position {
  line: number; // 1-based
  column: number; // 1-based
}

export function positionAt(source: string, offset: number): Position {
  let line = 1;
  let lineStart = 0;
  for (let i = 0; i < offset && i < source.length; i++) {
    if (source[i] === '\n') {
      line++;
      lineStart = i + 1;
    }
  }
  return { line, column: offset - lineStart + 1 };
}

/** the lines around `offset`, with a caret under it, or `^^^` up to `endOffset` when that is on the same line; tabs are kept so the caret lines up */
export function codeFrame(source: string, offset: number, endOffset?: number): string {
  const { line, column } = positionAt(source, offset);
  const lines = source.split(/\r?\n/);
  const from = Math.max(1, line - 2);
  const to = Math.min(lines.length, line + 1);
  const width = String(to).length;
  const out: string[] = [];
  for (let n = from; n <= to; n++) {
    const marker = n === line ? '>' : ' ';
    out.push(`${marker} ${String(n).padStart(width)} | ${lines[n - 1] ?? ''}`);
    if (n === line) {
      const text = lines[n - 1] ?? '';
      const pad = text.slice(0, column - 1).replace(/[^\t]/g, ' ').padEnd(column - 1, ' ');
      const length = endOffset !== undefined ? Math.min(endOffset - offset, text.length - (column - 1)) : 1;
      out.push(`  ${' '.repeat(width)} | ${pad}${'^'.repeat(Math.max(1, length))}`);
    }
  }
  return out.join('\n');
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
