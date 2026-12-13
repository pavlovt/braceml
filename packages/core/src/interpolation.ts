export type InterpolationPart =
  | { kind: 'text'; value: string }
  /** `value` is the code between the braces, as written */
  | { kind: 'expression'; value: string };

/**
 * Splits a text or quoted attribute value into literal text and `{expr}` parts.
 * Braces inside strings, template literals and nested objects don't end an
 * expression. An unclosed `{` and the rest of the value are literal text.
 */
export function splitInterpolation(value: string): InterpolationPart[] {
  const parts: InterpolationPart[] = [];
  let text = '';
  let i = 0;
  while (i < value.length) {
    if (value[i] !== '{') {
      text += value[i++];
      continue;
    }
    const end = expressionEnd(value, i + 1);
    if (end === -1) {
      text += value.slice(i);
      break;
    }
    if (text) parts.push({ kind: 'text', value: text });
    text = '';
    parts.push({ kind: 'expression', value: value.slice(i + 1, end) });
    i = end + 1;
  }
  if (text) parts.push({ kind: 'text', value: text });
  return parts;
}

/** true if the value contains at least one `{expr}` */
export function hasInterpolation(value: string): boolean {
  return splitInterpolation(value).some((p) => p.kind === 'expression');
}

/**
 * Rewrites the filters of an expression to calls: `x -> f -> g(a)` is `g(f(x), a)`. An
 * expression without `->` outside strings, comments and brackets is returned as it is.
 */
export function applyFilters(expression: string): string {
  const stages: string[] = [];
  let start = 0;
  eachTopLevel(expression, (i) => {
    // `x-->0` is `x--` and `>`
    if (expression[i] === '-' && expression[i + 1] === '>' && expression[i - 1] !== '-') {
      stages.push(expression.slice(start, i));
      start = i + 2;
    }
  });
  if (!stages.length) return expression;
  stages.push(expression.slice(start));

  let value = stages[0].trim();
  for (const stage of stages.slice(1)) {
    const call = /^\s*([\p{ID_Start}_$][\p{ID_Continue}$.]*)\s*(?:\(([\s\S]*)\))?\s*$/u.exec(stage);
    // `f(a) + g(b)` matches too: what is between the outer parentheses must close what it opens
    if (!value || !call || (call[2] !== undefined && !eachTopLevel(call[2], () => {}))) {
      throw new Error("A filter after '->' must be a name or a call, as in 'x -> upper' or 'x -> truncate(20)'");
    }
    const args = call[2]?.trim();
    value = `${call[1]}(${args ? `${value}, ${args}` : value})`;
  }
  return value;
}

/**
 * Calls `visit` for each character of `code` outside strings, template literals, comments and
 * brackets. False when a bracket closes that wasn't opened, or something is left open.
 */
function eachTopLevel(code: string, visit: (i: number) => void): boolean {
  let depth = 0;
  let i = 0;
  while (i < code.length) {
    const c = code[i];
    if (c === "'" || c === '"') i = stringEnd(code, i);
    else if (c === '`') i = templateEnd(code, i);
    else if (c === '/' && code[i + 1] === '*') {
      const end = code.indexOf('*/', i + 2);
      i = end === -1 ? -1 : end + 2;
    } else if (c === '/' && code[i + 1] === '/') {
      const end = code.indexOf('\n', i);
      i = end === -1 ? code.length : end;
    } else {
      if ('([{'.includes(c)) depth++;
      else if (')]}'.includes(c)) {
        if (--depth < 0) return false;
      } else if (depth === 0) visit(i);
      i++;
    }
    if (i === -1) return false;
  }
  return depth === 0;
}

/**
 * Splits a comma-separated list, such as call arguments or parameters, at the
 * commas outside brackets, strings and template literals. Items are trimmed and
 * empty items dropped.
 */
export function splitList(list: string): string[] {
  const items: string[] = [];
  let depth = 0;
  let start = 0;
  let i = 0;
  while (i < list.length) {
    const c = list[i];
    if (c === "'" || c === '"') i = stringEnd(list, i);
    else if (c === '`') i = templateEnd(list, i);
    else {
      if ('([{'.includes(c)) depth++;
      else if (')]}'.includes(c)) depth--;
      else if (c === ',' && depth === 0) {
        items.push(list.slice(start, i));
        start = i + 1;
      }
      i++;
    }
    if (i === -1) break;
  }
  items.push(list.slice(start));
  return items.map((s) => s.trim()).filter(Boolean);
}

/** Index of the `}` that closes an expression starting at `from`, or -1. */
export function expressionEnd(s: string, from: number): number {
  let depth = 0;
  let i = from;
  while (i < s.length) {
    const c = s[i];
    if (c === "'" || c === '"') i = stringEnd(s, i);
    else if (c === '`') i = templateEnd(s, i);
    else if (c === '{') {
      depth++;
      i++;
    } else if (c === '}') {
      if (depth === 0) return i;
      depth--;
      i++;
    } else i++;
    if (i === -1) return -1;
  }
  return -1;
}

/** index after the closing quote of a string starting at `at`, or -1 */
function stringEnd(s: string, at: number): number {
  const quote = s[at];
  for (let i = at + 1; i < s.length; i++) {
    if (s[i] === '\\') i++;
    else if (s[i] === quote) return i + 1;
  }
  return -1;
}

/** index after the closing backtick of a template literal starting at `at`, or -1 */
function templateEnd(s: string, at: number): number {
  for (let i = at + 1; i < s.length; i++) {
    if (s[i] === '\\') i++;
    else if (s[i] === '`') return i + 1;
    else if (s[i] === '$' && s[i + 1] === '{') {
      const end = expressionEnd(s, i + 2);
      if (end === -1) return -1;
      i = end;
    }
  }
  return -1;
}
