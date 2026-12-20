import { walkCode } from '@braceml/core';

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

/**
 * The whitespace of HTML, and of Svelte, Vue and Angular when they trim and collapse text: a space, a tab, a line break
 * and a form feed. A no-break space is not one of them, and is content: `trim()` and `\s` would take it for a space.
 */
export const trimAscii = (s: string): string => s.replace(/^[ \t\r\n\f]+|[ \t\r\n\f]+$/g, '');
export const trimStartAscii = (s: string): string => s.replace(/^[ \t\r\n\f]+/, '');
export const trimEndAscii = (s: string): string => s.replace(/[ \t\r\n\f]+$/, '');
export const collapseAscii = (s: string): string => s.replace(/[ \t\r\n\f]+/g, ' ');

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
  const text = expression.trim();
  const { literals } = scanLiterals(text);
  return text.replace(/\s+/g, (run, offset: number, whole: string) => {
    // the whitespace of a string, a template literal or a regex is part of it; a comment's is not
    if (literals.some((l) => l.kind !== 'comment' && l.start <= offset && offset < l.end)) return run;
    if (!/[\r\n]/.test(run) || literals.some((l) => l.kind === 'comment' && l.start <= offset && offset < l.end)) return ' ';
    // a line comment ends at the line break, so the break stays
    if (literals.some((l) => l.kind === 'comment' && l.end === offset && whole.startsWith('//', l.start))) return '\n';
    // a block comment before or after the break doesn't change whether it ends a statement
    let from = offset;
    let to = offset + run.length;
    const block = (l: { kind: string; start: number }) => l.kind === 'comment' && whole.startsWith('/*', l.start);
    for (let moved = true; moved; ) {
      moved = false;
      const before = literals.find((l) => block(l) && l.end === from);
      if (before) from = whole.slice(0, before.start).trimEnd().length;
      const after = literals.find((l) => block(l) && l.start === to);
      if (after) to = after.end + (/^\s*/.exec(whole.slice(after.end))![0].length);
      moved = !!(before || after);
    }
    const before = whole.slice(0, from);
    const after = whole.slice(to);
    const ends = /(?:[\w$)\]}'"`]|\+\+|--)$/.test(before);
    const starts = /^(?:[\w$'"`{!~]|\+\+|--)/.test(after) && !CONTINUES.test(after);
    return ends && starts ? '\n' : ' ';
  });
}

/** the strings, template literals, regexes and comments of an expression; `unclosed` when a string has a line break in it */
function scanLiterals(text: string): { literals: { kind: string; start: number; end: number }[]; unclosed: boolean } {
  const literals: { kind: string; start: number; end: number }[] = [];
  const scan = walkCode(text, 0, () => {}, { literal: (kind, start, end) => void literals.push({ kind, start, end }) });
  // what follows a literal that doesn't end is left as it is
  if (scan.unclosed) literals.push({ kind: 'string', start: scan.end, end: text.length });
  return { literals, unclosed: !!scan.unclosed };
}

const STATEMENTS = 'An expression over several lines where a line break separates statements is not supported';

/**
 * An expression that was written over several lines, joined into one for a place that is one line: each run of
 * whitespace outside a string becomes one space. A template literal or a string with a line break in it, a `//`
 * comment and (unless `joinBlockComments`) a block comment over lines are not joined: they would change, and neither can a line break
 * that separates two statements, so `fail` reports those. A `//` inside a string is text.
 */
export function oneLine(expression: string, fail: (message: string) => never, joinBlockComments = false): string {
  if (!/[\r\n]/.test(expression)) return expression.trim();
  const text = expression.trim();
  const { literals, unclosed } = scanLiterals(text);
  const lineBreak = (l: { start: number; end: number }) => /[\r\n]/.test(text.slice(l.start, l.end));
  // a `//` comment would swallow what follows it, and a block comment over lines is not joined
  if (literals.some((l) => l.kind === 'comment' && (text.startsWith('//', l.start) || (!joinBlockComments && lineBreak(l))))) {
    fail('A comment in an expression over several lines is not supported');
  }
  if (unclosed || literals.some((l) => (l.kind === 'template' || l.kind === 'string') && lineBreak(l))) {
    fail('A string or a template literal over several lines in an expression is not supported');
  }
  const joined = normalizeExpression(text);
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
 * BraceML prints on one line, where a line break between two nodes is a space. `keepEdges` is true for the body of a
 * block that sits in a line with text: the body is printed there with no space added, so a space at its edge is content.
 */
export function textLine(parts: string[], atStart: boolean, atEnd: boolean, raw: string, inline = false, keepEdges = false): string {
  // whitespace-only runs between nodes are layout when they contain a line break, and a space otherwise
  if (!trimAscii(raw) && !raw.includes('{')) return atStart || atEnd || (/\n/.test(raw) && !inline) ? '' : quoteText(' ');
  // an `{expr}` part keeps its spaces, which may be inside a string; a line break in it is still a space
  const collapse = (p: string) => p.replace(/\s+/g, (m) => (/^[ \t\r\n\f]+$/.test(m) && !(p.startsWith('{') && !/[\r\n]/.test(m)) ? ' ' : m));
  let body = parts.map(collapse).join('');
  if (atStart && !keepEdges) body = trimStartAscii(body);
  if (atEnd && !keepEdges) body = trimEndAscii(body);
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
