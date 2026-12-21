import type { Attribute, ElementNode, Loc, Node, TextNode } from './ast.js';
import { splitInterpolation } from './interpolation.js';
import { braceClose, MAX_NESTING } from './scan.js';

/** A piece of inline Markdown: text, or an element with its children. */
type Inline = string | { code: string } | { tag: string; attrs: [string, string][]; kids: Inline[] };

const ESCAPABLE = '\\`*_[]()~';
const LINK = /^\[((?:[^\[\]\\]|\\.)*)\]\(\s*([^()\s]*)(?:\s+"([^"]*)")?\s*\)/;
const OPEN = '\uE000';
const CLOSE = '\uE001';
/** stand for the braces of code, which are literal and so never part of an `{expr}` */
const CODE_OPEN = '\uE002';
const CODE_CLOSE = '\uE003';
/**
 * The text can hold the characters above too, such as the glyphs of an icon font. `markdownInline` writes each
 * one, and `ESCAPE` itself, as `ESCAPE` and a noncharacter before it reads the text, and back after, so that
 * a mark is never one the text wrote. `protectMarkdownCode` does not, as `@braceml/markdown` reads its result, where
 * an escape would be percent-encoded in a URL: that converter passes it `markdownCodeMarks` of the text instead.
 */
const ESCAPE = '\uFDD0';
const ESCAPED = [ESCAPE, OPEN, CLOSE, CODE_OPEN, CODE_CLOSE];
const TO_ESCAPE = new RegExp(`[${ESCAPED.join('')}]`, 'g');
const FROM_ESCAPE = new RegExp(`${ESCAPE}([\\uFDD1-\\uFDD5])`, 'g');
const escapeMarks = (s: string) => s.replace(TO_ESCAPE, (c) => ESCAPE + String.fromCharCode(0xfdd1 + ESCAPED.indexOf(c)));
const unescapeMarks = (s: string) => s.replace(FROM_ESCAPE, (_m, c: string) => ESCAPED[c.charCodeAt(0) - 0xfdd1]);

/** the two characters `protectMarkdownCode` writes for the braces of code, and `unprotectMarkdownCode` reads */
export type MarkdownCodeMarks = readonly [open: string, close: string];
const CODE_MARKS: MarkdownCodeMarks = [CODE_OPEN, CODE_CLOSE];

/**
 * Two private-use characters that `text` does not hold, for `protectMarkdownCode` and `unprotectMarkdownCode` on a
 * text that is not escaped, such as the glyphs of an icon font: `CODE_OPEN` and `CODE_CLOSE` when it holds neither.
 */
export function markdownCodeMarks(text: string): MarkdownCodeMarks {
  const free: string[] = [];
  for (let c = 0xe002; free.length < 2; c++) {
    // past the private-use area of the first plane, the one of plane 15, which takes two code units
    const mark = String.fromCodePoint(c <= 0xf8ff ? c : 0xf0000 + c - 0xf900);
    if (!text.includes(mark)) free.push(mark);
  }
  return [free[0], free[1]];
}
/** an HTML tag with its attributes, whose values are not Markdown */
const TAG = /^<\/?[A-Za-z][\w:-]*(?:\s+[^\s"'<>\/=]+(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s"'=<>`]+))?)*\s*\/?>/;

const isWord = (c: string | undefined) => c !== undefined && /[\p{L}\p{N}]/u.test(c);
const isSpace = (c: string | undefined) => c === undefined || /\s/.test(c);

/** The index after the backtick run that starts at `i`. */
function runEnd(s: string, i: number): number {
  while (s[i] === '`') i++;
  return i;
}

/** The code span that starts at `i`, as [content start, content end, index after it], or null. */
type CodeSpan = (i: number) => [number, number, number] | null;

/**
 * The code spans of `s`, as CommonMark reads them: the backtick run that starts at `i` opens a code span
 * that the next run of the same length closes. With no such run the span is null, and the whole run is
 * text: the caller goes on after it, at `runEnd`. The runs of `s` are listed once, by length, so that
 * many runs that never close don't each read to the end.
 */
function codeSpans(s: string): CodeSpan {
  let runs: Map<number, number[]> | undefined;
  return (i) => {
    if (!runs) {
      runs = new Map();
      for (let j = s.indexOf('`'); j !== -1; j = s.indexOf('`', j)) {
        const end = runEnd(s, j);
        let list = runs.get(end - j);
        if (!list) runs.set(end - j, (list = []));
        list.push(j);
        j = end;
      }
    }
    const n = runEnd(s, i) - i;
    // the first run of length n after this one; any run that starts after it is a whole run
    const list = runs.get(n) ?? [];
    let [lo, hi] = [0, list.length];
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (list[mid] < i + n) lo = mid + 1;
      else hi = mid;
    }
    return lo < list.length ? [i + n, list[lo], list[lo] + n] : null;
  };
}

/**
 * `value` with the braces in its code spans, and with `full` in its fenced code blocks, hidden, so that
 * they are not read as `{expr}`: `` `{` to open and `}` to close `` has no expression. An expression that
 * starts first keeps its backticks. With `full` a line is read on its own, as an expression must close on it.
 * `unprotectMarkdownCode` writes the hidden braces as entities.
 */
export function protectMarkdownCode(value: string, full = false, [open, close]: MarkdownCodeMarks = CODE_MARKS): string {
  const hide = (s: string) => s.replace(/\{/g, open).replace(/\}/g, close);
  const prose = (s: string): string => {
    const closes = new Map<number, number>();
    const codeSpan = codeSpans(s);
    let out = '';
    let from = 0;
    for (let i = 0; i < s.length; ) {
      if (s[i] === '\\' && i + 1 < s.length && ESCAPABLE.includes(s[i + 1])) i += 2;
      else if (s[i] === '{') {
        const end = braceClose(s, i, closes);
        i = end === -1 ? i + 1 : end + 1;
      } else if (s[i] === '`') {
        const span = codeSpan(i);
        if (!span) i = runEnd(s, i);
        else {
          out += s.slice(from, i) + hide(s.slice(i, span[2]));
          from = i = span[2];
        }
      } else i++;
    }
    return out + s.slice(from);
  };
  if (!full) return prose(value);
  let fence = '';
  return value
    .split('\n')
    .map((line) => {
      const open = /^ {0,3}(`{3,}|~{3,})/.exec(line);
      if (fence) {
        if (open && open[1][0] === fence[0] && open[1].length >= fence.length && !line.slice(open[0].length).trim()) fence = '';
        return hide(line);
      }
      // a backtick fence has no backtick in its info string; that is a code span
      if (open && !(open[1][0] === '`' && line.slice(open[0].length).includes('`'))) {
        fence = open[1];
        return hide(line);
      }
      return prose(line);
    })
    .join('\n');
}

/** the braces `protectMarkdownCode` hid, as `&#123;` and `&#125;`, or with `raw` as `{` and `}` */
export function unprotectMarkdownCode(value: string, [open, close]: MarkdownCodeMarks = CODE_MARKS, raw = false): string {
  return value.split(open).join(raw ? '{' : '&#123;').split(close).join(raw ? '}' : '&#125;');
}

/**
 * The index of the marker that closes the one opened before `from`, or -1. `known` holds the answer for
 * each position this search or an earlier one passed (after `from`, which is judged differently), so that
 * many openers that never close don't each read to the end.
 */
function findClose(s: string, marker: string, from: number, known: Map<number, number>, codeSpan: CodeSpan): number {
  const passed: number[] = [];
  let found = -1;
  for (let j = from; j < s.length; ) {
    if (j > from) {
      const answer = known.get(j);
      if (answer !== undefined) {
        found = answer;
        break;
      }
      passed.push(j);
    }
    if (s[j] === '\\') j += 2;
    else if (s[j] === '`') j = codeSpan(j)?.[2] ?? runEnd(s, j);
    else if (s[j] === '<') j += TAG.exec(s.slice(j))?.[0].length ?? 1;
    else if (s.startsWith(marker, j) && j > from && !isSpace(s[j - 1])) {
      const single = marker.length === 1;
      const doubled = single && marker === '*' && (s[j + 1] === '*' || s[j - 1] === '*');
      const insideWord = marker === '_' && isWord(s[j + marker.length]);
      if (!doubled && !insideWord) {
        found = j;
        break;
      }
      j += marker.length;
    } else j++;
  }
  for (const j of passed) known.set(j, found);
  return found;
}

/**
 * The inline Markdown of `s`, in at most `room` levels of elements. The text of an element is read again on its
 * own, and there a marker the outer search skipped (in a code span whose closing run is outside) can open, so
 * the levels are counted instead of argued: with no room left the text stays text, as written.
 */
function parseInline(s: string, room: number): Inline[] {
  if (room <= 0) return s ? [s] : [];
  const out: Inline[] = [];
  /** what findClose knows, for each marker */
  const searched = new Map<string, Map<number, number>>();
  const codeSpan = codeSpans(s);
  const close = (marker: string, from: number): number => {
    if (!searched.has(marker)) searched.set(marker, new Map());
    return findClose(s, marker, from, searched.get(marker)!, codeSpan);
  };
  let text = '';
  const flush = () => {
    if (text) out.push(text);
    text = '';
  };
  const wrap = (tag: string, inner: string): void => {
    flush();
    out.push({ tag, attrs: [], kids: parseInline(inner, room - 1) });
  };

  for (let i = 0; i < s.length; ) {
    const c = s[i];
    if (c === '\\' && i + 1 < s.length && ESCAPABLE.includes(s[i + 1])) {
      text += s[i + 1];
      i += 2;
    } else if (c === '`') {
      const span = codeSpan(i);
      if (!span) {
        // a run that no run of its length closes is text, all of it
        const end = runEnd(s, i);
        text += s.slice(i, end);
        i = end;
        continue;
      }
      let code = s.slice(span[0], span[1]);
      if (code.length > 2 && code.startsWith(' ') && code.endsWith(' ')) code = code.slice(1, -1);
      flush();
      out.push({ code });
      i = span[2];
    } else if (c === '<' && TAG.test(s.slice(i))) {
      const tag = TAG.exec(s.slice(i))![0];
      text += tag;
      i += tag.length;
    } else if (c === '[') {
      const m = LINK.exec(s.slice(i));
      if (!m) {
        text += c;
        i++;
        continue;
      }
      flush();
      const attrs: [string, string][] = [['href', m[2]]];
      if (m[3] !== undefined) attrs.push(['title', m[3]]);
      out.push({ tag: 'a', attrs, kids: parseInline(m[1], room - 1) });
      i += m[0].length;
    } else if ((c === '*' || c === '_' || c === '~') && s[i + 1] === c && !isSpace(s[i + 2]) && (c !== '_' || !isWord(s[i - 1]))) {
      const end = close(c + c, i + 2);
      if (end === -1) {
        text += c + c;
        i += 2;
        continue;
      }
      wrap(c === '~' ? 'del' : 'strong', s.slice(i + 2, end));
      i = end + 2;
    } else if ((c === '*' || c === '_') && !isSpace(s[i + 1]) && (c !== '_' || !isWord(s[i - 1]))) {
      const end = close(c, i + 1);
      if (end === -1) {
        text += c;
        i++;
        continue;
      }
      wrap('em', s.slice(i + 1, end));
      i = end + 1;
    } else {
      text += c;
      i++;
    }
  }
  flush();
  return out;
}

/**
 * The inline Markdown in an `md` text as nodes: `**strong**`, `*em*` and `_em_`, `` `code` ``,
 * `[text](url "title")` and `~~del~~`, with `\` escapes for the markers. `{expr}` stays an
 * expression, also in a link URL, and is literal text inside a code span. HTML in the text is
 * left as written. A text without any Markdown comes back as one text node. The elements nest at most
 * `limit` levels; below that the text is kept as written.
 */
export function markdownInline(node: TextNode, limit = MAX_NESTING): Node[] {
  const expressions: string[] = [];
  const masked = splitInterpolation(protectMarkdownCode(escapeMarks(node.value)))
    .map((part) => (part.kind === 'text' ? part.value : `${OPEN}${expressions.push(part.value) - 1}${CLOSE}`))
    .join('');
  // the spans of the node's `{…}` codes, when they are the ones masked above
  const locs = node.expressionLocs?.length === expressions.length ? node.expressionLocs : undefined;
  const restore = (value: string, code = false, used?: number[]): string =>
    unescapeMarks(
      unprotectMarkdownCode(
        value.replace(new RegExp(`${OPEN}(\\d+)${CLOSE}`, 'g'), (_m, n: string) => {
          used?.push(+n);
          return code ? `&#123;${expressions[+n]}&#125;` : `{${expressions[+n]}}`;
        }),
      ),
    );
  /** a restored value with the spans of its expressions, when each one still is an expression */
  const part = (value: string): { value: string; expressionLocs?: Loc[] } => {
    const used: number[] = [];
    const restored = restore(value, false, used);
    const count = splitInterpolation(restored).filter((p) => p.kind === 'expression').length;
    return locs && used.length && count === used.length ? { value: restored, expressionLocs: used.map((n) => locs[n]) } : { value: restored };
  };
  const { loc } = node;

  const text = (value: string | { value: string; expressionLocs?: Loc[] }): Node => (typeof value === 'string' ? { type: 'Text', value, loc } : { type: 'Text', ...value, loc });
  const build = (items: Inline[]): Node[] =>
    items.map((item): Node => {
      if (typeof item === 'string') return text(part(item));
      const element = (name: string, attributes: Attribute[], children: Node[]): ElementNode => ({
        type: 'Element',
        name,
        component: false,
        id: null,
        classes: [],
        attributes,
        children,
        loc,
      });
      // braces in code are literal, and so are `<` and `&`
      if ('code' in item) return element('code', [], [text(restore(item.code.replace(/&/g, '&amp;').replace(/</g, '&lt;'), true))]);
      const attributes: Attribute[] = item.attrs.map(([name, value]) => ({ kind: 'static', name, ...part(value), loc }));
      return element(item.tag, attributes, build(item.kids));
    });
  const nodes = build(parseInline(masked, limit));

  if (nodes.length === 1 && nodes[0].type === 'Text') return [{ ...node, value: nodes[0].value }];
  return nodes;
}
