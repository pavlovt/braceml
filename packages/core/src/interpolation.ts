import { walkCode } from './scan.js';

export type InterpolationPart =
  | { kind: 'text'; value: string }
  /** `value` is the code between the braces, as written */
  | { kind: 'expression'; value: string };

/** Turns a quoted value such as `/users/{id}` into a JavaScript expression. */
export function interpolate(value: string): string {
  const whole = /^\{([^{}]*)\}$/.exec(value);
  if (whole) return whole[1].trim();
  const parts = splitInterpolation(value);
  return '`' + parts.map((p, n) => {
    if (p.kind === 'expression') return '${' + p.value + '}';
    const escaped = p.value.replace(/[\\`]|\$(?=\{)/g, '\\$&');
    return parts[n + 1] ? escaped.replace(/\$$/, '\\$') : escaped;
  }).join('') + '`';
}

/**
 * Splits a text or quoted attribute value into literal text and `{expr}` parts.
 * Braces inside strings, template literals and nested objects don't end an
 * expression. An unclosed `{` and the rest of the value are literal text.
 */
export function splitInterpolation(value: string): InterpolationPart[] {
  const parts: InterpolationPart[] = [];
  let last = 0;
  for (const r of expressionRanges(value)) {
    if (r.start - 1 > last) parts.push({ kind: 'text', value: value.slice(last, r.start - 1) });
    parts.push({ kind: 'expression', value: value.slice(r.start, r.end) });
    last = r.end + 1;
  }
  if (last < value.length) parts.push({ kind: 'text', value: value.slice(last) });
  return parts;
}

/** where splitInterpolation finds each `{…}` of `value`: the offsets of the code between the braces */
export function expressionRanges(value: string): { start: number; end: number }[] {
  const ranges: { start: number; end: number }[] = [];
  for (let i = value.indexOf('{'); i !== -1; i = value.indexOf('{', i)) {
    const end = expressionEnd(value, i + 1);
    if (end === -1) break;
    ranges.push({ start: i + 1, end });
    i = end + 1;
  }
  return ranges;
}

/** true if the value contains at least one `{expr}` */
export function hasInterpolation(value: string): boolean {
  return splitInterpolation(value).some((p) => p.kind === 'expression');
}

/**
 * Rewrites the filters of an expression to calls: `x -> f -> g(a)` is `g(f(x), a)`. An
 * expression without `->` outside strings, comments and brackets is returned as it is.
 */
export function applyFilters(source: string): string {
  const stages: string[] = [];
  let start = 0;
  // the stages are joined into one line: a `//` comment would take what follows it, so the comments go
  const expression = withoutComments(source);
  eachTopLevel(expression, (i) => {
    // `x-->0` is `x--` and `>`
    if (expression[i] === '-' && expression[i + 1] === '>' && expression[i - 1] !== '-') {
      stages.push(expression.slice(start, i));
      start = i + 2;
    }
  });
  if (!stages.length) return source;
  stages.push(expression.slice(start));

  let value = stages[0].trim();
  for (const stage of stages.slice(1)) {
    const call = /^\s*([\p{ID_Start}_$][\p{ID_Continue}$]*(?:\.[\p{ID_Start}_$][\p{ID_Continue}$]*)*)\s*(?:\(([\s\S]*)\))?\s*$/u.exec(stage);
    // `f(a) + g(b)` matches too: what is between the outer parentheses must close what it opens
    if (!value || !call || (call[2] !== undefined && !eachTopLevel(call[2], () => {}))) {
      throw new Error("A filter after '->' must be a name or a call, as in 'x -> upper' or 'x -> truncate(20)'");
    }
    const args = call[2]?.trim();
    value = `${call[1]}(${args ? `${value}, ${args}` : value})`;
  }
  return value;
}

/** `code` with its comments taken out: a `//` comment up to its line break, a block comment replaced by a space */
function withoutComments(code: string): string {
  let out = '';
  let last = 0;
  walkCode(code, 0, () => {}, {
    literal: (kind, start, end) => {
      if (kind !== 'comment') return;
      out += code.slice(last, start) + (code[start + 1] === '/' ? '' : ' ');
      last = end;
    },
  });
  return last === 0 ? code : out + code.slice(last);
}

/**
 * Calls `visit` for each character of `code` outside strings, template literals, comments and
 * brackets. False when a bracket closes that wasn't opened, or something is left open.
 */
function eachTopLevel(code: string, visit: (i: number) => void): boolean {
  let stray = false;
  const r = walkCode(code, 0, (i, depth) => {
    if ('([{'.includes(code[i])) return;
    if (')]}'.includes(code[i])) return (stray = depth === 0);
    if (depth === 0) visit(i);
  });
  return !stray && !r.unclosed && r.depth === 0;
}

/**
 * Splits a comma-separated list, such as call arguments or parameters, at the
 * commas outside brackets, strings, template literals, comments and regex literals. Items are trimmed and
 * empty items dropped.
 */
export function splitList(list: string): string[] {
  const items: string[] = [];
  let start = 0;
  walkCode(list, 0, (i, depth) => {
    if (list[i] === ',' && depth === 0) {
      items.push(list.slice(start, i));
      start = i + 1;
    }
  });
  items.push(list.slice(start));
  return items.map((s) => s.trim()).filter(Boolean);
}

/** Index of the `}` that closes an expression starting at `from`, or -1. */
export function expressionEnd(s: string, from: number): number {
  let depth = 0;
  const r = walkCode(s, from, (i) => {
    if (s[i] === '{') depth++;
    else if (s[i] === '}') return depth-- === 0;
  });
  return r.unclosed || r.end >= s.length ? -1 : r.end;
}
