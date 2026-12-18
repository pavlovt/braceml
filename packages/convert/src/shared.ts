/** A construct that has no BraceML form, or that a converter doesn't read yet. */
export class UnsupportedError extends Error {
  constructor(
    message: string,
    readonly offset: number,
  ) {
    super(message);
    this.name = 'UnsupportedError';
  }
}

/** A text as a quoted BraceML text, with the quote that needs the fewest escapes. */
export function quoteText(body: string): string {
  if (!body.includes("'")) return `'${body}'`;
  if (!body.includes('"')) return `"${body}"`;
  return `'${body.replace(/'/g, "\\'")}'`;
}

/**
 * True for a text in `pre` or `textarea` whose whitespace a quoted text can't keep: BraceML text collapses
 * a run of whitespace to one space, and a line break is a space.
 */
export const losesWhitespace = (text: string): boolean => /[^\S ]|  /.test(text);

/** a word that goes on with the expression after a line break, so that no statement ends before it */
const CONTINUES = /^(?:else|catch|finally|in|of|instanceof|as|satisfies|extends)\b/;

/**
 * An expression with each run of whitespace as one space, except a line break that may end a statement: JavaScript
 * inserts a `;` there when what follows can't go on with what precedes, as in `a = 1` and `b = true` on two lines.
 * That break stays a line break, so that an expression that needs it is told from one that doesn't. A line break
 * that is not seen as one is a false alarm at worst: the expression is then not joined.
 */
export function normalizeExpression(expression: string): string {
  return expression.trim().replace(/\s+/g, (run, offset: number, whole: string) => {
    if (!/[\r\n]/.test(run)) return ' ';
    const before = whole.slice(0, offset);
    const after = whole.slice(offset + run.length);
    const ends = /[\w$)\]}'"`]$/.test(before);
    const starts = /^(?:[\w$'"`{!~]|\+\+|--)/.test(after) && !CONTINUES.test(after);
    return ends && starts ? '\n' : ' ';
  });
}

const STATEMENTS = 'An expression over several lines where a line break separates statements is not supported';

/**
 * An expression that was written over several lines, joined into one for a place that is one line. A string
 * or a comment in it can't be joined without changing it, and neither can a line break that separates two
 * statements, so `fail` reports those.
 */
export function oneLine(expression: string, fail: (message: string) => never): string {
  if (!/[\r\n]/.test(expression)) return expression.trim();
  if (/['"`]|\/\//.test(expression)) fail('An expression over several lines with a string or a comment is not supported');
  const joined = normalizeExpression(expression);
  if (joined.includes('\n')) fail(STATEMENTS);
  return joined;
}

/**
 * The items with each run between two barriers (a spread) sorted by `key`. A converter and its target may print
 * attributes in different orders, but never across a spread, which a later attribute overrides.
 */
export function sortBetween<T>(items: T[], isBarrier: (item: T) => boolean, key: (item: T) => string): T[] {
  const out: T[] = [];
  let run: T[] = [];
  const flush = () => {
    out.push(...run.sort((a, b) => key(a).localeCompare(key(b))));
    run = [];
  };
  for (const item of items) {
    if (isBarrier(item)) {
      flush();
      out.push(item);
    } else run.push(item);
  }
  flush();
  return out;
}

const MAX_ONE_LINE = 80;

/**
 * A quoted text for a run of text and `{expr}` pieces, or '' when it is only layout. `inline` is true inside an element
 * BraceML prints on one line, where a line break between two nodes is a space.
 */
export function textLine(parts: string[], atStart: boolean, atEnd: boolean, raw: string, inline = false): string {
  // whitespace-only runs between nodes are layout when they contain a line break, and a space otherwise
  if (!raw.trim() && !raw.includes('{')) return atStart || atEnd || (/\n/.test(raw) && !inline) ? '' : quoteText(' ');
  let body = parts.map((p) => p.replace(/\s+/g, (m) => (/^[ \t\r\n\f]+$/.test(m) ? ' ' : m))).join('');
  if (atStart) body = body.trimStart();
  if (atEnd) body = body.trimEnd();
  return body ? quoteText(body) : '';
}

/**
 * The lines of an element from its head and the lines of its children, as the formatter writes them:
 * `p 'Hello'` for one text, `p { 'a ' b '.' }` for a short run of text and inline elements, and a block otherwise.
 * `bodyless` collects heads that have no body, which a text on the same line would become the body of.
 */
export function elementLines(attributes: string[], name: string, groups: string[][], mixed: boolean, bodyless: WeakSet<string[]>): string[] {
  const grouped = attributes.some((a) => a.includes('\n'));
  const head = grouped ? [`${name}(`, ...attributes.map((a) => `  ${a}`), ')'] : [[name, ...attributes].join(' ')];
  const lines = groups.flat();
  const last = head.length - 1;
  if (lines.length === 0) {
    bodyless.add(head);
    return head;
  }
  // one text: `p 'Hello'`
  if (lines.length === 1 && /^['"`]/.test(lines[0])) return [...head.slice(0, last), `${head[last]} ${lines[0]}`];
  // text next to elements stays on one line when it is short
  const oneLine = `${head[last]} { ${lines.join(' ')} }`;
  if (!grouped && mixed && groups.every((g, i) => g.length === 1 && !g[0].startsWith('@') && !(bodyless.has(g) && i < groups.length - 1)) && oneLine.length <= MAX_ONE_LINE) return [oneLine];
  return [...head.slice(0, last), `${head[last]} {`, ...lines.map((l) => (l ? `  ${l}` : l)), '}'];
}
