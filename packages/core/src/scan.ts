// A small JavaScript scanner: it finds strings, template literals with their `${…}` holes,
// comments and regex literals, so that brackets and quotes inside them are not miscounted.

export type LiteralKind = 'string' | 'template' | 'comment' | 'regex';

/**
 * The result of a scan. `end` is where it stopped, `depth` the bracket depth there, counting all three
 * kinds of bracket together (also from `skipBalanced`, which looks for the closer of one kind only). `unclosed` is set
 * when a string, template literal, comment or bracket isn't closed before the end: `offset` is its
 * opening quote, backtick, `/*` or bracket, and `reason` the error message for it.
 */
export interface CodeScan {
  end: number;
  depth: number;
  unclosed?: { offset: number; reason: string };
}

export interface WalkOptions {
  /** Where to stop, `code.length` by default. A literal that runs past it is unclosed. */
  to?: number;
  /**
   * Called for each literal or comment at this level (never inside a template's holes), from its first
   * character to just after its last. `holes` are a template's `${…}`: [after the `${`, index of its `}`].
   * Return true to stop the walk at `start`.
   */
  literal?(kind: LiteralKind, start: number, end: number, holes: [number, number][]): boolean | void;
  /**
   * Called at a quote or a backtick before it opens a string or a template literal; false makes it an ordinary
   * character. For text that is not JavaScript, as the text of JSX, where `It's` has a quote in it.
   */
  opensLiteral?(i: number): boolean;
}

/** how deep elements, blocks and template literals may nest */
export const MAX_NESTING = 200;
const UNTERMINATED = 'Unterminated string in expression';
const REGEX_AFTER = new Set([
  'return',
  'typeof',
  'instanceof',
  'in',
  'of',
  'new',
  'delete',
  'void',
  'throw',
  'case',
  'do',
  'else',
  'yield',
  'await',
]);
const WORD = /[\w$\u0080-\uffff]/;

/** Whether a `/` may start a regex, judged by `prev`, the previous significant code character (-1: none). */
function regexAllowed(code: string, from: number, prev: number, afterLiteral: boolean): boolean {
  if (afterLiteral) return false;
  if (prev === -1) return true;
  const c = code[prev];
  if (c === ')' || c === ']' || c === '}' || c === '.' || c === '<') return false;
  if (c === '>') return code[prev - 1] === '=';
  if ((c === '+' || c === '-') && code[prev - 1] === c) return false;
  if (WORD.test(c)) {
    let s = prev;
    while (s > from && WORD.test(code[s - 1])) s--;
    if (!REGEX_AFTER.has(code.slice(s, prev + 1))) return false;
    // `a.in / 2`, `x?.new / 2`: a property named like a keyword is a value
    let p = s - 1;
    while (p >= from && /\s/.test(code[p])) p--;
    return !(code[p] === '.' && code[p - 1] !== '.');
  }
  return true;
}

/** The index after the regex literal whose `/` is at `i`, or -1 when a line break or `to` comes first. */
function regexEnd(code: string, i: number, to: number): number {
  let inClass = false;
  for (let j = i + 1; j < to; j++) {
    const c = code[j];
    if (c === '\n' || c === '\r') return -1;
    if (c === '\\') {
      j++;
      if (code[j] === '\n' || code[j] === '\r') return -1;
    } else if (c === '[') inClass = true;
    else if (c === ']') inClass = false;
    else if (c === '/' && !inClass) return j + 1;
  }
  return -1;
}

/** The index after the string whose quote is at `i`, or -1 when a line break or `to` comes first. */
function stringEnd(code: string, i: number, to: number): number {
  const quote = code[i];
  for (let j = i + 1; j < to; j++) {
    const c = code[j];
    if (c === '\\') j += code[j + 1] === '\r' && code[j + 2] === '\n' ? 2 : 1;
    else if (c === quote) return j + 1;
    else if (c === '\n' || c === '\r') return -1;
  }
  return -1;
}

/** Scans the template literal whose backtick is at `i`: `end` is after its closing backtick; fills `holes`. */
function templateEnd(code: string, i: number, to: number, holes: [number, number][], level: number): CodeScan {
  if (level > MAX_NESTING) return { end: to, depth: 0, unclosed: { offset: i, reason: `Nesting is deeper than ${MAX_NESTING} levels` } };
  for (let j = i + 1; j < to; j++) {
    const c = code[j];
    if (c === '\\') j++;
    else if (c === '`') return { end: j + 1, depth: 0 };
    else if (c === '$' && code[j + 1] === '{' && j + 1 < to) {
      const hole = walk(code, j + 2, (k, depth) => code[k] === '}' && depth === 0, { to }, level);
      if (hole.unclosed) return hole;
      if (hole.end >= to) break;
      holes.push([j + 2, hole.end]);
      j = hole.end;
    }
  }
  return { end: to, depth: 0, unclosed: { offset: i, reason: UNTERMINATED } };
}

/**
 * Walks JavaScript code from `from`, calling `visit(i, depth)` for each character outside strings,
 * template literals, comments and regex literals, and outside a `\` escape and the character after it.
 * That escape rule is BraceML's, from its text escapes such as `\'`, not JavaScript's: a `\` outside a
 * literal skips the next character, unless that is a line break, which it never skips.
 * An opener is visited with the depth outside it, its closer with the depth inside, a stray closer with 0.
 * Returns where `visit` or `literal` returned true, or `to` with the final depth. `unclosed` is set when a
 * string, template literal or comment doesn't end before `to`; `end` is then where that literal starts, and
 * `unclosed.offset` the place that is not closed, which for a template literal whose `${…}` hole holds the
 * unclosed string is the inner quote, not the backtick. Template literals nest up to MAX_NESTING levels;
 * a deeper one is `unclosed`, with the reason "Nesting is deeper than 200 levels".
 */
export function walkCode(
  code: string,
  from: number,
  visit: (i: number, depth: number) => boolean | void,
  options: WalkOptions = {},
): CodeScan {
  return walk(code, from, visit, options, 0);
}

function walk(
  code: string,
  from: number,
  visit: (i: number, depth: number) => boolean | void,
  options: WalkOptions,
  level: number,
): CodeScan {
  const to = Math.min(options.to ?? code.length, code.length);
  let depth = 0;
  let prev = -1;
  let afterLiteral = false;
  let i = from;
  while (i < to) {
    const c = code[i];
    const next = i + 1 < to ? code[i + 1] : '';
    let kind: LiteralKind | null = null;
    let end = -1;
    const holes: [number, number][] = [];
    if ((c === "'" || c === '"' || c === '`') && options.opensLiteral?.(i) === false) {
      // an ordinary character of the text
    } else if (c === "'" || c === '"') {
      kind = 'string';
      end = stringEnd(code, i, to);
      if (end === -1) return { end: i, depth, unclosed: { offset: i, reason: UNTERMINATED } };
    } else if (c === '`') {
      kind = 'template';
      const t = templateEnd(code, i, to, holes, level + 1);
      if (t.unclosed) return { end: i, depth, unclosed: t.unclosed };
      end = t.end;
    } else if (c === '/' && next === '/') {
      kind = 'comment';
      end = i + 2;
      while (end < to && code[end] !== '\n') end++;
    } else if (c === '/' && next === '*') {
      kind = 'comment';
      // looks only up to `to`: a line-bounded scan of a file with a `/*` must not read to the end of the file
      let close = i + 2;
      while (close + 1 < to && !(code[close] === '*' && code[close + 1] === '/')) close++;
      if (close + 1 >= to) return { end: i, depth, unclosed: { offset: i, reason: 'Unterminated comment' } };
      end = close + 2;
    } else if (c === '/' && regexAllowed(code, from, prev, afterLiteral)) {
      end = regexEnd(code, i, to);
      if (end !== -1) kind = 'regex';
    }
    if (kind) {
      if (options.literal?.(kind, i, end, holes)) return { end: i, depth };
      if (kind !== 'comment') {
        prev = end - 1;
        afterLiteral = true;
      }
      i = end;
      continue;
    }
    if (c === '\\' && next !== '\n' && next !== '\r') {
      i += 2;
      continue;
    }
    if (visit(i, depth)) return { end: i, depth };
    if (c === '(' || c === '[' || c === '{') depth++;
    else if ((c === ')' || c === ']' || c === '}') && depth > 0) depth--;
    if (!/\s/.test(c)) {
      prev = i;
      afterLiteral = false;
    }
    i++;
  }
  return { end: to, depth };
}

/**
 * Skips the bracket at `open` and everything up to its matching closer, counting only brackets of its
 * own kind. `code[open]` should be `(`, `[` or `{`; any other character is paired with `}`. Returns `end`
 * after the closer. `unclosed` is set when the bracket doesn't close before `to` (at `open`) or a literal
 * inside it doesn't end (at that literal).
 */
export function skipBalanced(code: string, open: number, to = code.length): CodeScan {
  const opener = code[open];
  const closer = opener === '(' ? ')' : opener === '[' ? ']' : '}';
  let n = 0;
  const r = walkCode(
    code,
    open,
    (i) => {
      if (code[i] === opener) n++;
      else if (code[i] === closer && --n === 0) return true;
    },
    { to },
  );
  if (r.unclosed) return r;
  if (r.end >= Math.min(to, code.length)) {
    return { end: r.end, depth: r.depth, unclosed: { offset: open, reason: `Unclosed '${opener}' in expression` } };
  }
  return { end: r.end + 1, depth: 0 };
}

/** The index after the `>` that closes the type arguments whose `<` is at `open`, or -1 if they don't close. */
export function typeArgumentsEnd(code: string, open: number, to = code.length): number {
  let n = 0;
  const r = walkCode(
    code,
    open,
    (i) => {
      if (code[i] === '<') n++;
      else if (code[i] === '>' && code[i - 1] !== '=' && --n === 0) return true;
    },
    { to },
  );
  return r.unclosed || r.end >= Math.min(to, code.length) ? -1 : r.end + 1;
}

/**
 * The index of the `}` that closes the `{` at `open`, or -1 if it isn't closed before `to` (or a literal
 * inside it isn't). The walk that finds it also settles every `{` it passes, which is kept in `memo` (`{`
 * index to `}` index or -1), so that a text with many unclosed braces is read once, not once per brace.
 * Use one `memo` for one `code` and `to`.
 */
export function braceClose(code: string, open: number, memo: Map<number, number>, to = code.length): number {
  const known = memo.get(open);
  if (known !== undefined) return known;
  const opened: number[] = [];
  walkCode(
    code,
    open,
    (i) => {
      if (code[i] === '{') opened.push(i);
      else if (code[i] === '}') {
        memo.set(opened.pop()!, i);
        return opened.length === 0;
      }
    },
    { to },
  );
  // the walk ended, or hit a literal that doesn't end, with these still open: a walk from any of them would too
  for (const i of opened) memo.set(i, -1);
  return memo.get(open)!;
}

const CONST_RUNE = /\s*(\$derived(?:\.by)?|\$state(?:\.raw)?)\s*/y;

/**
 * The rune (`$derived`, `$derived.by`, `$state` or `$state.raw`) that an `@const` declaration gives to one of
 * its top-level declarators as the initialiser, or null. Svelte prints such a declaration as `{const …}`, not
 * `{@const …}`. The rune may have type arguments: `$state<Item[]>([])`. `$state.snapshot(x)` is not one, and neither is a rune inside a destructuring default or a call.
 */
export function constRune(expression: string): string | null {
  let found: string | null = null;
  walkCode(expression, 0, (i, depth) => {
    if (depth !== 0 || expression[i] !== '=' || '=!<>'.includes(expression[i - 1] ?? '') || '=>'.includes(expression[i + 1] ?? '')) return;
    CONST_RUNE.lastIndex = i + 1;
    const m = CONST_RUNE.exec(expression);
    if (!m) return;
    let at = CONST_RUNE.lastIndex;
    if (expression[at] === '<') {
      const end = typeArgumentsEnd(expression, at);
      if (end === -1) return;
      at = end;
      while (/\s/.test(expression[at] ?? '')) at++;
    }
    if (expression[at] === '(') {
      found = m[1];
      return true;
    }
  });
  return found;
}

/** The error for an `@const` that uses a rune on a target that has none, or null when it doesn't. */
export function constRuneError(expression: string, target: string): string | null {
  const rune = constRune(expression);
  return rune && `'${rune}' in '@const' is not supported by the '${target}' target. Write '@const name = value' without it`;
}
