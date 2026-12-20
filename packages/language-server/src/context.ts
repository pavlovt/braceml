import { skipBalanced, typeArgumentsEnd, walkCode } from '@braceml/core';

/** What the text before the cursor means. Works on incomplete source, so it can't use the parser. */
export type Context =
  /** a new node is expected; `chained` means it follows `>`, where blocks aren't allowed */
  | { kind: 'node'; prefix: string; chained: boolean }
  | { kind: 'special'; prefix: string }
  | { kind: 'render'; prefix: string }
  | { kind: 'attribute'; tag: string; prefix: string }
  | { kind: 'value'; tag: string; attribute: string; prefix: string }
  /** inside text, a comment or a JS expression */
  | { kind: 'none' };

const NONE: Context = { kind: 'none' };
const HEADER_KEYWORDS = new Set(['if', 'each', 'await', 'key', 'snippet', 'switch', 'case', 'else', 'then', 'catch', 'defer', 'placeholder', 'loading', 'error']);
const TAG = /[A-Za-z0-9:_-]*/y;
/** a member component, `Tabs.Root.Item`, after an upper-case tag */
const MEMBERS = /(?:\.[A-Z][A-Za-z0-9:_-]*)*/y;
const CLASSES = /(?:[.#][^\s.#{}'"()=>]*)*/y;
const VALUE_STOP = /[\s{}'"()>]/;
/** what may follow the closing backtick of an `md` text: the end of the line, a `}` or a comment */
const MARKDOWN_CLOSE = /[ \t]*(?:\r?\n|\}|\/[/*-]|$)/y;

export function contextAt(source: string, offset: number): Context {
  return new Scanner(source, offset).scan();
}

class Scanner {
  private i = 0;
  /** the text before the cursor, which is all that is scanned */
  private readonly s: string;
  /** where each `{` of a text closes on its line, or -1; see braceClose */
  private readonly closes = new Map<number, number>();
  /** `full[eolFrom, eolTo)` holds no line break, and `eolTo` is a line end or the end of the source */
  private eolFrom = -1;
  private eolTo = -1;
  /** the characters the walks of braceClose have read */
  private work = 0;

  /**
   * `full` is the whole source and `limit` the cursor. Only the text before the cursor is read, but a `{` in a text is
   * JavaScript when its `}` is on the same line, wherever the cursor is, as the parser reads it.
   */
  constructor(
    private readonly full: string,
    private readonly limit: number,
  ) {
    this.s = full.slice(0, limit);
  }

  private get done(): boolean {
    return this.i >= this.s.length;
  }

  private skipSpace(inline = false): void {
    while (!this.done && (inline ? /[ \t]/ : /\s/).test(this.s[this.i])) this.i++;
  }

  /**
   * The index of the `}` that closes the `{` at `open` on its line, or -1. The parser reads a `{` in a quoted text this
   * way (braceEndOnLine): the code in it can hold quotes, and a `{` that doesn't close on its line is an ordinary
   * character. As in `braceClose` in @braceml/core, one walk settles every `{` it passes, so a line with many `{` is read once.
   */
  private braceClose(open: number): number {
    const known = this.closes.get(open);
    if (known !== undefined) return known;
    const { full } = this;
    if (!(open >= this.eolFrom && open <= this.eolTo)) {
      let to = open;
      while (to < full.length && full[to] !== '\n' && full[to] !== '\r') to++;
      this.eolFrom = open;
      this.eolTo = to;
    }
    // a walk that meets a quote or a comment that never ends starts over at the next `{`, and so can read a line again
    // and again: a line of `{/*` is read once for each `{`. The characters the walks read are counted, and past a
    // few times the length of the text a `{` is an ordinary character, so that a keystroke stays linear.
    if (this.work > 16 * full.length + 4096) return -1;
    const opened: number[] = [];
    const r = walkCode(
      full,
      open,
      (j) => {
        if (full[j] === '{') opened.push(j);
        else if (full[j] === '}') {
          this.closes.set(opened.pop()!, j);
          return opened.length === 0;
        }
      },
      { to: this.eolTo },
    );
    this.work += (opened.length === 0 && !r.unclosed ? r.end : this.eolTo) - open;
    for (const j of opened) this.closes.set(j, -1);
    return this.closes.get(open)!;
  }

  /**
   * i on a quote; false when the string doesn't end before the cursor. As in the parser, a `{…}` that closes on its
   * line is JavaScript, in which a quote doesn't end the text, and a `\` before anything but the quote or a `\` is
   * an ordinary character.
   */
  private skipString(): boolean {
    const single = this.s[this.i];
    // a `'''` string ends at the next `'''`, and has no code in it
    if (this.s.startsWith(single.repeat(3), this.i)) {
      const quote = single.repeat(3);
      this.i += 3;
      while (!this.done) {
        if (this.s[this.i] === '\\') this.i += 2;
        else if (this.s.startsWith(quote, this.i)) {
          this.i += 3;
          return true;
        } else this.i++;
      }
      return false;
    }
    this.i++;
    while (!this.done) {
      const c = this.s[this.i];
      if (c === '\\') {
        const n = this.s[this.i + 1];
        this.i += n === single || n === '\\' ? 2 : 1;
      } else if (c === single) {
        this.i++;
        return true;
      } else if (c === '{' && this.skipCode()) {
        if (this.done) return false;
      } else this.i++;
    }
    return false;
  }

  /**
   * i on a `{` in a text. When it closes on its line, moves i past the `}` and returns true; when the cursor is
   * before the `}`, moves i to the end. Returns false, and stays, for a `{` that is an ordinary character.
   */
  private skipCode(): boolean {
    const close = this.braceClose(this.i);
    if (close === -1) return false;
    this.i = Math.min(close + 1, this.s.length);
    return true;
  }

  /**
   * i on the backtick that opens a text; false when the text doesn't end before the cursor. As in the parser,
   * a backtick that ends its line opens a block, which only a backtick alone on its line closes; any other
   * backtick text ends at the backtick or, when that is missing, at the end of the line.
   */
  private skipBacktickText(): boolean {
    const { s } = this;
    const open = this.i;
    // the rest of the line is blank, up to a line break before the cursor; looked at by hand, as a search for the line
    // break would read to the end of the text for each backtick
    let after = open + 1;
    while (s[after] === ' ' || s[after] === '\t' || s[after] === '\r') after++;
    const block = s[after] === '\n';
    // in Markdown a line can start with a code fence or a code span, so the closing backtick of an `md` text
    // has nothing after it but a `}` or a comment
    const md = s.startsWith('md', open - 2);
    for (let j = open + 1; j < s.length; j++) {
      const c = s[j];
      if (c === '\\') {
        if (block || s[j + 1] === '`' || s[j + 1] === '\\') j++;
      } else if (c === '`') {
        let before = j - 1;
        while (s[before] === ' ' || s[before] === '\t') before--;
        const alone = before < 0 || s[before] === '\n';
        MARKDOWN_CLOSE.lastIndex = j + 1;
        if (!block || (alone && (!md || MARKDOWN_CLOSE.test(s)))) {
          this.i = j + 1;
          return true;
        }
      } else if (c === '\n' && !block) {
        this.i = j;
        return true;
      } else if (c === '{' && !block) {
        // a one-line text reads `{…}` as JavaScript, like any other quoted text
        const close = this.braceClose(j);
        if (close !== -1) {
          if (close >= s.length) return false;
          j = close;
        }
      }
    }
    return false;
  }

  /** the end of a special tag that starts at i: -1 when it runs to the end of the text, null when the cursor is inside it */
  private specialEnd(): number | null {
    const { s } = this;
    if (/^@props(?![\w$])/.test(s.slice(this.i, this.i + 7))) {
      // `@props` goes over lines while a bracket is open, and after a line that ends with a comma
      let comma = false;
      const r = walkCode(
        s,
        this.i,
        (j, depth) => {
          if ((s[j] === '\n' && depth === 0 && !comma) || (depth === 0 && (s[j] === ')' || s[j] === ']' || s[j] === '}'))) return true;
          if (!/\s/.test(s[j])) comma = s[j] === ',';
        },
        {
          literal: (kind) => {
            if (kind !== 'comment') comma = false;
          },
        },
      );
      if (r.unclosed || r.depth > 0 || (comma && r.end >= s.length)) return null;
      return r.end >= s.length ? -1 : r.end;
    }
    if (!/^@preview(?![\w$])/.test(s.slice(this.i, this.i + 9))) return s.indexOf('\n', this.i);
    // `@preview` goes over lines while a bracket is open
    const r = walkCode(s, this.i, (j, depth) => depth === 0 && (s[j] === '\n' || s[j] === ')' || s[j] === ']' || s[j] === '}'));
    if (r.unclosed || r.depth > 0) return null;
    return r.end >= s.length ? -1 : r.end;
  }

  /** i on `{`; false when the braces don't close before the cursor */
  private skipBraces(): boolean {
    const r = skipBalanced(this.s, this.i);
    if (r.unclosed) return false;
    this.i = r.end;
    return true;
  }

  /** moves to the end of the line, or the `}` that ends the block, as the parser reads a line; false when the cursor is on it */
  private skipLine(): boolean {
    const { s } = this;
    const r = walkCode(s, this.i, (j, depth) => s[j] === '\n' || (s[j] === '}' && depth === 0));
    if (r.unclosed || r.end >= s.length) return false;
    this.i = r.end;
    return true;
  }

  /** moves past the `{` that ends a block header; false when the cursor is in the header */
  private skipHeader(): boolean {
    const { s } = this;
    const r = walkCode(s, this.i, (j, depth) => s[j] === '{' && depth === 0);
    if (r.unclosed || r.end >= s.length) return false;
    this.i = r.end + 1;
    return true;
  }

  scan(chained = false): Context {
    for (;;) {
      this.skipSpace();
      if (this.done) return { kind: 'node', prefix: '', chained };
      const { s } = this;
      const c = s[this.i];

      if (s.startsWith('//', this.i)) {
        const end = s.indexOf('\n', this.i);
        if (end === -1) return NONE;
        this.i = end;
      } else if (s.startsWith('/*', this.i)) {
        const end = s.indexOf('*/', this.i);
        if (end === -1) return NONE;
        this.i = end + 2;
      } else if (c === "'" || c === '"' || c === '`') {
        if (!(c === '`' ? this.skipBacktickText() : this.skipString())) return NONE;
      } else if (s.startsWith('/-', this.i)) {
        // `/-` drops the node after it, which is read like any other node
        this.i += 2;
        this.skipSpace(true);
        continue;
      } else if (c === '{' || c === '}') {
        this.i++;
      } else if (c === '@') {
        const end = this.specialEnd();
        if (end === null) return NONE;
        if (end === -1) return special(s.slice(this.i));
        this.i = end;
      } else {
        const word = /^[A-Za-z_]\w*/.exec(s.slice(this.i, this.i + 32))?.[0] ?? '';
        const next = s[this.i + word.length];
        if (word && next === undefined) return { kind: 'node', prefix: word, chained };
        // `doctype html` is a node of its own: its value runs to the end of the line, and is no element head
        if (word === 'doctype' && /[ \t]/.test(next)) {
          this.i += word.length;
          if (!this.skipLine()) return NONE;
          continue;
        }
        if (HEADER_KEYWORDS.has(word) && /[\s{]/.test(next)) {
          this.i += word.length;
          if (!this.skipHeader()) return NONE;
          continue;
        }
        const context = this.scanElement(chained);
        if (context) return context;
      }
      chained = false;
    }
  }

  /** Reads one element head. Returns a context when the cursor is inside it. */
  private scanElement(chained: boolean): Context | null {
    const { s } = this;
    const start = this.i;
    TAG.lastIndex = start;
    let tag = TAG.exec(s)?.[0] ?? '';
    if (/^[A-Z]/.test(tag)) {
      MEMBERS.lastIndex = start + tag.length;
      tag += MEMBERS.exec(s)?.[0] ?? '';
    }
    this.i = start + tag.length;
    // a component's type arguments go right after its name: `List<User> items={users}`
    if (/^[A-Z]/.test(tag) && s[this.i] === '<') {
      const end = typeArgumentsEnd(s, this.i);
      if (end === -1) return NONE;
      this.i = end;
    }
    CLASSES.lastIndex = this.i;
    this.i += CLASSES.exec(s)?.[0].length ?? 0;
    if (this.i === start) {
      this.i++; // not an element: the parser reports it, so step over it
      return null;
    }
    if (this.done) return this.i > start + tag.length ? NONE : { kind: 'node', prefix: tag, chained };
    tag ||= 'div';

    let grouped = s[this.i] === '(';
    if (grouped) this.i++;
    for (;;) {
      this.skipSpace(!grouped);
      if (this.done) return { kind: 'attribute', tag, prefix: '' };
      const c = s[this.i];
      if (grouped && c === ')') {
        grouped = false;
        this.i++;
      } else if (c === '\n' || c === '\r' || c === '}') {
        return null;
      } else if (c === '{') {
        // `{...props}`, `{@attach fn}` and, in a group, `{name}` belong to the head; any other `{` opens the children
        if (!grouped && !/^\{\s*(?:\.\.\.|@attach(?![\w$]))/.test(s.slice(this.i, this.i + 16))) {
          this.i++;
          return null;
        }
        if (!this.skipBraces()) return NONE;
      } else if (c === "'" || c === '"' || c === '`') {
        return (c === '`' ? this.skipBacktickText() : this.skipString()) ? null : NONE;
      } else if (c === '>') {
        this.i++;
        this.skipSpace(true);
        return this.scan(true);
      } else if (s.startsWith('//', this.i) || s.startsWith('/*', this.i)) {
        return null;
      } else {
        const context = this.scanAttribute(tag);
        if (context) return context;
      }
    }
  }

  private scanAttribute(tag: string): Context | null {
    const { s } = this;
    const start = this.i;
    // a name reads brackets and parentheses as the parser does, so that `[(ngModel)]` and `(click)` are one name, and a
    // `)` that closes a group ends the name
    let bracket = 0;
    let paren = 0;
    while (!this.done) {
      const c = s[this.i];
      if (c === '[') bracket++;
      else if (c === ']') {
        if (bracket > 0) bracket--;
      } else if (c === '(') {
        if (this.i === start || bracket > 0 || paren > 0) paren++;
        else break;
      } else if (c === ')') {
        if (paren > 0) paren--;
        else break;
      } else if (bracket === 0 && paren === 0 && /[=>{}'"`]/.test(c)) break;
      else if (/\s/.test(c)) break;
      this.i++;
    }
    const attribute = s.slice(start, this.i);
    if (this.done) return { kind: 'attribute', tag, prefix: attribute };
    if (s[this.i] !== '=') {
      if (this.i === start) this.i++;
      return null;
    }
    this.i++;
    if (this.done) return { kind: 'value', tag, attribute, prefix: '' };
    const c = s[this.i];
    if (c === '{') return this.skipBraces() ? null : NONE;
    if (c === '"' || c === "'") {
      const open = this.i;
      if (this.skipString()) return null;
      const prefix = s.slice(open + 1);
      return /^[\w-]*$/.test(prefix) ? { kind: 'value', tag, attribute, prefix } : NONE;
    }
    const value = this.i;
    while (!this.done && !VALUE_STOP.test(s[this.i])) this.i++;
    return this.done ? { kind: 'value', tag, attribute, prefix: s.slice(value) } : null;
  }
}

function special(text: string): Context {
  const name = /^@(\w*)$/.exec(text);
  if (name) return { kind: 'special', prefix: name[1] };
  const target = /^@render\s+([\w$]*)$/.exec(text);
  return target ? { kind: 'render', prefix: target[1] } : NONE;
}
