/** The tokens of a template expression, for the preview-data analysis. */
import { walkCode } from '@braceml/core';

export interface Token {
  kind: 'id' | 'num' | 'str' | 'op';
  text: string;
  /** a string's value */
  value?: string;
}

const PUNCTUATION = ['...', '===', '!==', '?.', '->', '=>', '==', '!=', '>=', '<=', '&&', '||', '??'];

/**
 * An expression as tokens. Template literals are strings, but the code in their `${}` parts is returned too, in
 * `inner`. A regex literal is one operator token. Strings, comments, regexes and templates are found by
 * `walkCode`; it stops at a string or template that isn't closed, and the tokens before it are returned.
 */
export function tokenize(code: string, inner: string[]): Token[] {
  const tokens: Token[] = [];
  // the end of the token being read, which the walk goes through a character at a time
  let at = 0;
  walkCode(
    code,
    0,
    (i) => {
      if (i < at || /\s/.test(code[i])) return;
      const c = code[i];
      if (/[0-9]/.test(c) || (c === '.' && /[0-9]/.test(code[i + 1] ?? ''))) {
        const m = /^(0[xXbBoO][\da-fA-F_]+|[\d_]*\.?\d[\d_]*(?:[eE][+-]?\d+)?n?)/.exec(code.slice(i));
        const text = m?.[0] ?? c;
        tokens.push({ kind: 'num', text });
        at = i + text.length;
      } else if (/[\p{ID_Start}_$]/u.test(c)) {
        let j = i + 1;
        while (j < code.length && /[\p{ID_Continue}$‌‍]/u.test(code[j])) j++;
        tokens.push({ kind: 'id', text: code.slice(i, j) });
        at = j;
      } else {
        // `a?.5:1` is a conditional
        const conditional = code.startsWith('?.', i) && /[0-9]/.test(code[i + 2] ?? '');
        const op = conditional ? '?' : (PUNCTUATION.find((p) => code.startsWith(p, i)) ?? c);
        tokens.push({ kind: 'op', text: op });
        at = i + op.length;
      }
    },
    {
      literal(kind, start, end, holes) {
        if (kind === 'comment') return;
        if (kind === 'regex') {
          // its flags are part of it
          at = end + (/^[a-z]*/.exec(code.slice(end))?.[0].length ?? 0);
          tokens.push({ kind: 'op', text: code.slice(start, at) });
          return;
        }
        let value = '';
        let from = start + 1;
        for (const [open, close] of kind === 'template' ? holes : []) {
          value += unescape(code.slice(from, open - 2));
          inner.push(code.slice(open, close));
          from = close + 1;
        }
        value += unescape(code.slice(from, end - 1));
        tokens.push({ kind: 'str', text: code.slice(start, end), value });
      },
    },
  );
  return tokens;
}

/** the text of a string or template without its escapes: `\x` is `x` */
const unescape = (text: string) => text.replace(/\\([\s\S])/g, '$1');

export const isOp = (t: Token | undefined, text: string) => t?.kind === 'op' && t.text === text;

/** Index of the bracket that closes the one at `open`, or the end. */
export function closing(tokens: Token[], open: number): number {
  let depth = 0;
  for (let i = open; i < tokens.length; i++) {
    const t = tokens[i];
    if (t.kind !== 'op') continue;
    if ('([{'.includes(t.text)) depth++;
    else if (')]}'.includes(t.text) && --depth === 0) return i;
  }
  return tokens.length;
}

/** The tokens of a call's arguments, one list for each. */
export function splitArguments(tokens: Token[]): Token[][] {
  const out: Token[][] = [];
  let depth = 0;
  let start = 0;
  tokens.forEach((t, i) => {
    if (t.kind !== 'op') return;
    if ('([{'.includes(t.text)) depth++;
    else if (')]}'.includes(t.text)) depth--;
    else if (t.text === ',' && depth === 0) {
      out.push(tokens.slice(start, i));
      start = i + 1;
    }
  });
  out.push(tokens.slice(start));
  return out.filter((a) => a.length);
}
