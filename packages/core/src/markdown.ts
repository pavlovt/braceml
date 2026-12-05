import type { Attribute, ElementNode, Node, TextNode } from './ast.js';
import { splitInterpolation } from './interpolation.js';

/** A piece of inline Markdown: text, or an element with its children. */
type Inline = string | { code: string } | { tag: string; attrs: [string, string][]; kids: Inline[] };

const ESCAPABLE = '\\`*_[]()~';
const LINK = /^\[((?:[^\[\]\\]|\\.)*)\]\(\s*([^()\s]*)(?:\s+"([^"]*)")?\s*\)/;
const OPEN = '\uE000';
const CLOSE = '\uE001';

const isWord = (c: string | undefined) => c !== undefined && /[\p{L}\p{N}]/u.test(c);
const isSpace = (c: string | undefined) => c === undefined || /\s/.test(c);

/** End of the code span that starts at `i`, as [content start, content end, index after it], or null. */
function codeSpan(s: string, i: number): [number, number, number] | null {
  let n = 1;
  while (s[i + n] === '`') n++;
  for (let j = i + n; (j = s.indexOf('`', j)) !== -1; ) {
    let m = 1;
    while (s[j + m] === '`') m++;
    if (m === n) return [i + n, j, j + n];
    j += m;
  }
  return null;
}

/** The index of the marker that closes the one opened before `from`, or -1. */
function findClose(s: string, marker: string, from: number): number {
  for (let j = from; j < s.length; ) {
    if (s[j] === '\\') j += 2;
    else if (s[j] === '`') j = codeSpan(s, j)?.[2] ?? j + 1;
    else if (s.startsWith(marker, j) && j > from && !isSpace(s[j - 1])) {
      const single = marker.length === 1;
      const doubled = single && marker === '*' && (s[j + 1] === '*' || s[j - 1] === '*');
      const insideWord = marker === '_' && isWord(s[j + marker.length]);
      if (!doubled && !insideWord) return j;
      j += marker.length;
    } else j++;
  }
  return -1;
}

function parseInline(s: string): Inline[] {
  const out: Inline[] = [];
  let text = '';
  const flush = () => {
    if (text) out.push(text);
    text = '';
  };
  const wrap = (tag: string, inner: string): void => {
    flush();
    out.push({ tag, attrs: [], kids: parseInline(inner) });
  };

  for (let i = 0; i < s.length; ) {
    const c = s[i];
    if (c === '\\' && i + 1 < s.length && ESCAPABLE.includes(s[i + 1])) {
      text += s[i + 1];
      i += 2;
    } else if (c === '`') {
      const span = codeSpan(s, i);
      if (!span) {
        text += c;
        i++;
        continue;
      }
      let code = s.slice(span[0], span[1]);
      if (code.length > 2 && code.startsWith(' ') && code.endsWith(' ')) code = code.slice(1, -1);
      flush();
      out.push({ code });
      i = span[2];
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
      out.push({ tag: 'a', attrs, kids: parseInline(m[1]) });
      i += m[0].length;
    } else if ((c === '*' || c === '_' || c === '~') && s[i + 1] === c && !isSpace(s[i + 2]) && (c !== '_' || !isWord(s[i - 1]))) {
      const close = findClose(s, c + c, i + 2);
      if (close === -1) {
        text += c + c;
        i += 2;
        continue;
      }
      wrap(c === '~' ? 'del' : 'strong', s.slice(i + 2, close));
      i = close + 2;
    } else if ((c === '*' || c === '_') && !isSpace(s[i + 1]) && (c !== '_' || !isWord(s[i - 1]))) {
      const close = findClose(s, c, i + 1);
      if (close === -1) {
        text += c;
        i++;
        continue;
      }
      wrap('em', s.slice(i + 1, close));
      i = close + 1;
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
 * left as written. A text without any Markdown comes back as one text node.
 */
export function markdownInline(node: TextNode): Node[] {
  const expressions: string[] = [];
  const masked = splitInterpolation(node.value)
    .map((part) => (part.kind === 'text' ? part.value : `${OPEN}${expressions.push(part.value) - 1}${CLOSE}`))
    .join('');
  const restore = (value: string, code = false): string =>
    value.replace(new RegExp(`${OPEN}(\\d+)${CLOSE}`, 'g'), (_m, n: string) => (code ? `&#123;${expressions[+n]}&#125;` : `{${expressions[+n]}}`));
  const { loc } = node;

  const text = (value: string): Node => ({ type: 'Text', value, loc });
  const build = (items: Inline[]): Node[] =>
    items.map((item): Node => {
      if (typeof item === 'string') return text(restore(item));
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
      const attributes: Attribute[] = item.attrs.map(([name, value]) => ({ kind: 'static', name, value: restore(value), loc }));
      return element(item.tag, attributes, build(item.kids));
    });
  const nodes = build(parseInline(masked));

  if (nodes.length === 1 && nodes[0].type === 'Text') return [{ ...node, value: nodes[0].value }];
  return nodes;
}
