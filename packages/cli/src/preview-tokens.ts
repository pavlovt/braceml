/** The tokens of a template expression, for the preview-data analysis. */

export interface Token {
  kind: 'id' | 'num' | 'str' | 'op';
  text: string;
  /** a string's value */
  value?: string;
}

const PUNCTUATION = ['...', '===', '!==', '?.', '->', '=>', '==', '!=', '>=', '<=', '&&', '||', '??'];

/** An expression as tokens. Template literals are strings, but the code in their `${}` parts is returned too. */
export function tokenize(code: string, inner: string[]): Token[] {
  const tokens: Token[] = [];
  let i = 0;
  while (i < code.length) {
    const c = code[i];
    if (/\s/.test(c)) {
      i++;
    } else if (c === '"' || c === "'" || c === '`') {
      let j = i + 1;
      let value = '';
      for (; j < code.length && code[j] !== c; j++) {
        if (code[j] === '\\') j++;
        else if (c === '`' && code[j] === '$' && code[j + 1] === '{') {
          let depth = 1;
          const from = j + 2;
          for (j = from; j < code.length && depth; j++) depth += code[j] === '{' ? 1 : code[j] === '}' ? -1 : 0;
          inner.push(code.slice(from, j - 1));
          j--;
        } else value += code[j];
      }
      tokens.push({ kind: 'str', text: code.slice(i, j + 1), value });
      i = j + 1;
    } else if (c === '/' && code[i + 1] === '/') {
      i = code.indexOf('\n', i) === -1 ? code.length : code.indexOf('\n', i);
    } else if (c === '/' && code[i + 1] === '*') {
      const end = code.indexOf('*/', i + 2);
      i = end === -1 ? code.length : end + 2;
    } else if (/[0-9]/.test(c) || (c === '.' && /[0-9]/.test(code[i + 1] ?? ''))) {
      const m = /^(0[xXbBoO][\da-fA-F_]+|[\d_]*\.?\d[\d_]*(?:[eE][+-]?\d+)?n?)/.exec(code.slice(i));
      const text = m?.[0] ?? c;
      tokens.push({ kind: 'num', text });
      i += text.length;
    } else if (/[\p{ID_Start}_$]/u.test(c)) {
      let j = i + 1;
      while (j < code.length && /[\p{ID_Continue}$‌‍]/u.test(code[j])) j++;
      tokens.push({ kind: 'id', text: code.slice(i, j) });
      i = j;
    } else {
      const op = PUNCTUATION.find((p) => code.startsWith(p, i)) ?? c;
      // `a?.5:1` is a conditional
      if (op === '?.' && /[0-9]/.test(code[i + 2] ?? '')) tokens.push({ kind: 'op', text: '?' });
      else tokens.push({ kind: 'op', text: op });
      i += op === '?.' && /[0-9]/.test(code[i + 2] ?? '') ? 1 : op.length;
    }
  }
  return tokens;
}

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
