import { parseProps } from './props.js';
import { walk } from './walk.js';
import type {
  Attribute,
  AwaitBlock,
  CommentNode,
  DeferBlock,
  DoctypeNode,
  EachBlock,
  ElementNode,
  ElementSyntax,
  IfBlock,
  KeyBlock,
  Loc,
  Node,
  SnippetBlock,
  SpecialTag,
  SwitchBlock,
  Template,
  TextNode,
} from './ast.js';
import { BraceMLError } from './errors.js';
import { findTopLevelWord, splitEachHeader, splitTopLevel } from './headers.js';
import { applyFilters, expressionRanges, splitInterpolation } from './interpolation.js';
import { markdownInline, protectMarkdownCode } from './markdown.js';
import { braceClose, MAX_NESTING, skipBalanced, typeArgumentsEnd, walkCode } from './scan.js';
import { VOID_ELEMENTS } from './printer.js';
import { isKnownTag } from './tags.js';

export interface ParseOptions {
  filename?: string;
  /**
   * accept any lower-case tag name (default false: unknown tags are errors), or only the names in the list,
   * such as the selectors of an Angular project's own components
   */
  allowUnknownTags?: boolean | readonly string[];
  /**
   * keep `//` comments, `/-` dropped nodes and `@preview` nodes in the AST, and leave filters (`x -> f`) and `md`
   * text as written: for tools that reprint the source. Without it, filters become calls and `md` text becomes nodes.
   */
  keepComments?: boolean;
  /**
   * collect errors here instead of throwing the first one: the parser skips the broken node
   * and goes on at the next line, so an editor can report every error in the file
   */
  errors?: BraceMLError[];
  /**
   * converts the Markdown in an `md` text to nodes, in place of the built-in inline parser:
   * `@braceml/markdown` supplies one. `block` is true for a multi-line text (`md'''` or a
   * backtick at the end of the line), which may hold headings, lists and other blocks.
   */
  markdown?: MarkdownConverter;
}

/** An error it throws may have an integer `offset` in the text's span (`loc`), which is where the error is reported. */
export type MarkdownConverter = (text: TextNode, block: boolean) => Node[];

/** what BraceML writes for a Svelte tag at the start of a node: `{#if x}`, `{:else}`, `{/if}`, `{@render f()}` */
function svelteBlockHint(m: RegExpExecArray | null): string | null {
  if (!m) return null;
  const [, mark, word] = m;
  const rest = m[3].trim();
  const form = `${word}${rest ? ` ${rest}` : ''}`;
  if (mark === '#' && ['if', 'each', 'await', 'key', 'snippet'].includes(word)) return `write \`${form} { }\``;
  if (mark === ':' && ['else', 'then', 'catch'].includes(word)) return `write \`} ${form} { }\`, after the \`}\` of the block before`;
  if (mark === '/' && ['if', 'each', 'await', 'key', 'snippet'].includes(word)) return 'a block ends with `}`, there is no closing tag';
  if (mark === '@' && ['render', 'html', 'const', 'debug'].includes(word)) return `write \`@${form}\`, with no braces`;
  return null;
}

/** the BraceML form of a tag of another language, added to the unknown-element error */
const OTHER_LANGUAGE_TAGS: Record<string, string> = {
  for: "Iteration is `each items as item { }`.",
  foreach: "Iteration is `each items as item { }`.",
  elif: 'Another condition is `else if c { }`.',
  elseif: 'Another condition is `else if c { }`.',
  render: 'A snippet is rendered with `@render name(x)`.',
};

const BLOCK_KEYWORDS = new Set(['if', 'each', 'await', 'key', 'snippet', 'defer']);
const DEFER_BRANCHES = ['placeholder', 'loading', 'error'] as const;
const CONTINUATION_KEYWORDS = new Set(['else', 'then', 'catch']);
const SPECIAL_KINDS = new Set(['render', 'html', 'const', 'debug', 'props', 'preview']);

const TAG_START = /[A-Za-z]/;
const TAG_CHAR = /[A-Za-z0-9:_-]/;
const SELECTOR_STOP = /[\s.#{}'"()=>]/;
const VALUE_STOP = /[\s{}'"()>]/;

/** the text of `run` that holds the character at `index` of the joined, lower-cased texts `lowered` */
function textAt(run: TextNode[], lowered: string[], index: number): TextNode {
  let end = 0;
  return run[lowered.findIndex((v) => (end += v.length) > index)];
}

/**
 * Reads lower-cased script text as the HTML tokenizer does: `<!--` enters the escaped state, `<script` and then a
 * space, `/` or `>` the double-escaped one, where `</script` goes back and `-->` ends both. Returns where the `<!--` of
 * a double-escaped state still open at the end is, or -1.
 */
function doubleEscaped(text: string): number {
  const tagEnds = (i: number) => /[\t\n\f\r />]/.test(text[i] ?? '');
  let state: 'data' | 'escaped' | 'double' = 'data';
  let opened = -1;
  for (let i = 0; i < text.length; ) {
    if (state === 'data') {
      if (text.startsWith('<!--', i)) {
        state = 'escaped';
        opened = i;
        // the dashes of `<!--` are the start of `-->`: `<!-->` ends at once
        i += 2;
      } else i++;
    } else if (text.startsWith('-->', i)) {
      state = 'data';
      i += 3;
    } else if (state === 'escaped' && text.startsWith('<script', i) && tagEnds(i + 7)) {
      state = 'double';
      i += 7;
    } else if (state === 'double' && text.startsWith('</script', i) && tagEnds(i + 8)) {
      state = 'escaped';
      i += 8;
    } else i++;
  }
  return state === 'double' ? opened : -1;
}

/**
 * What may follow the closing backtick of an `md` text on its line: nothing, or a `}` or a comment and what comes after
 * it, with no other backtick. A line that starts with a code span, ``}` is a brace`, doesn't close the text. Sticky:
 * it is read from the character after the backtick.
 */
const MD_CLOSE = /[ \t]*(?:(?:\}|\/\/|\/\*|\/-)[^`\r\n]*)?\r?(?:\n|$)/y;

/** thrown inside bodyEnd where the closer is found, at any depth, to stop the parse */
class BodyEnd {
  constructor(readonly offset: number) {}
}

/**
 * The offset of the `</template>` that ends a template body starting at `from` in `text`: the
 * first one where a node could start, so one in a text, an expression or a comment is passed over.
 * -1 when the body doesn't parse up to one. For templates.ts, not exported from the package.
 */
export function templateBodyEnd(text: string, from: number): number {
  // as the formatter reads it: any tag, and an `md` text stays a text
  return new Parser(text, undefined, true, true).bodyEnd(from, '</template>');
}

export function parse(source: string, options: ParseOptions = {}): Template {
  return new Parser(
    source,
    options.filename,
    options.allowUnknownTags ?? false,
    options.keepComments ?? false,
    options.errors,
    options.markdown,
  ).parseTemplate();
}

class Parser {
  private pos = 0;
  /** where each `{` of the source closes on its line, see braceEndOnLine */
  private readonly braceCloses = new Map<number, number>();
  /** the last line end found: `src[eolFrom, eolTo)` holds no line break, and `eolTo` is a line end or the end of the source */
  private eolFrom = -1;
  private eolTo = -1;

  constructor(
    private readonly src: string,
    private readonly filename?: string,
    private readonly allowUnknownTags: boolean | readonly string[] = false,
    private readonly keepComments = false,
    private readonly errors?: BraceMLError[],
    private readonly markdown?: MarkdownConverter,
  ) {}

  /** true when `allowUnknownTags` lets `name` through */
  private allowsTag(name: string): boolean {
    return typeof this.allowUnknownTags === 'boolean' ? this.allowUnknownTags : this.allowUnknownTags.includes(name);
  }

  /** a parse for the compiler: filters and md text are rewritten, sample data is dropped (see `keepComments`) */
  private get lower(): boolean {
    return !this.keepComments;
  }

  // ---------------------------------------------------------------- helpers

  private error(message: string, offset = this.pos, end?: number): never {
    // bodyEnd needs no message, and a BraceMLError counts the lines up to its offset
    if (this.closer !== null) throw new BodyEnd(-1);
    throw new BraceMLError(message, this.src, offset, this.filename, end);
  }

  /** collects `//` comments passed over by skipSpaceAndLineComments */
  private skipped: Loc[] | null = null;
  /** comments to put at the start of the next block */
  private carried: Node[] = [];
  /** set by bodyEnd: the nodes end where this text starts */
  private closer: string | null = null;

  /** throw mode only: the offset of the first `closer` where a node could start, or -1 */
  bodyEnd(from: number, closer: string): number {
    this.pos = from;
    this.closer = closer;
    try {
      this.parseNodes(null);
    } catch (err) {
      if (err instanceof BodyEnd) return err.offset;
      if (err instanceof BraceMLError) return -1;
      throw err;
    }
    return -1;
  }

  private peek(offset = 0): string {
    return this.src[this.pos + offset] ?? '';
  }

  /** `start` to `end` without the whitespace at either end */
  private trimmedLoc(start: number, end: number): Loc {
    while (start < end && /\s/.test(this.src[start])) start++;
    while (end > start && /\s/.test(this.src[end - 1])) end--;
    return { start, end };
  }

  /** the code of each `{…}` between `from` and `to`, as splitInterpolation finds them; undefined if none or raw */
  private expressionLocs(from: number, to: number): Loc[] | undefined {
    if (this.rawTags.length) return undefined;
    const locs = expressionRanges(this.src.slice(from, to)).map((r) => ({ start: from + r.start, end: from + r.end }));
    return locs.length ? locs : undefined;
  }

  private eof(): boolean {
    return this.pos >= this.src.length;
  }

  private startsWith(s: string): boolean {
    return this.src.startsWith(s, this.pos);
  }

  private expect(ch: string): void {
    if (this.peek() !== ch) {
      this.error(this.eof() ? `Expected '${ch}' but reached end of input` : `Expected '${ch}'`);
    }
    this.pos++;
  }

  /** spaces and tabs only */
  private skipInlineSpace(): void {
    while (this.peek() === ' ' || this.peek() === '\t') this.pos++;
  }

  /** all whitespace incl. newlines */
  private skipSpace(): void {
    while (!this.eof() && /\s/.test(this.peek())) this.pos++;
  }

  /** whitespace and `//` line comments (used for look-ahead and inside groups) */
  private skipSpaceAndLineComments(): void {
    for (;;) {
      this.skipSpace();
      if (this.startsWith('//')) {
        const start = this.pos;
        while (!this.eof() && this.peek() !== '\n') this.pos++;
        this.skipped?.push({ start, end: this.pos });
        continue;
      }
      return;
    }
  }

  private readWord(): string {
    const start = this.pos;
    while (!this.eof() && /[A-Za-z0-9_]/.test(this.peek())) this.pos++;
    return this.src.slice(start, this.pos);
  }

  private peekWord(): string {
    const m = this.looking(/[A-Za-z_][A-Za-z0-9_]*/);
    return m ? m[0] : '';
  }

  /** true when the word at the cursor is `word` followed by whitespace or `{` */
  private atKeyword(word: string): boolean {
    if (!this.startsWith(word)) return false;
    const next = this.src[this.pos + word.length] ?? '';
    return next === '' || /\s/.test(next) || next === '{';
  }

  // ------------------------------------------------------- JS-aware scanning

  /** i on `{`, `(` or `[`; returns the index after the matching closer */
  private balanced(i: number): number {
    const r = skipBalanced(this.src, i);
    if (r.unclosed) this.error(r.unclosed.reason, r.unclosed.offset);
    return r.end;
  }

  /** cursor on the `<` after a component name: reads to the matching `>`, and returns both with it */
  private readTypeArguments(): string {
    const start = this.pos;
    const end = typeArgumentsEnd(this.src, start);
    if (end === -1) this.error("Unclosed '<' in type arguments", start);
    this.pos = end;
    if (!this.src.slice(start + 1, end - 1).trim()) this.error('Empty type arguments', start);
    return this.src.slice(start, end);
  }

  /** cursor on `{`: reads a balanced JS expression and returns its inner text */
  private readBracedExpression(): string {
    const start = this.pos;
    const end = this.balanced(start);
    this.pos = end;
    const inner = this.src.slice(start + 1, end - 1).trim();
    if (!inner) this.error('Empty expression', start);
    return inner;
  }

  /**
   * Reads a block header (`if <expr> {`) up to the first `{` that is not nested
   * inside (), [], a string, a comment or a regex. Leaves the cursor on that `{`.
   */
  private readHeader(keyword: string): string {
    const start = this.pos;
    const src = this.src;
    const r = walkCode(src, start, (i, depth) => {
      if (depth !== 0) return;
      if (src[i] === '}') this.error(`Unexpected '}' in '${keyword}' header`, i);
      return src[i] === '{' && !(keyword === 'each' && this.eachHeaderBraces(start, i)) && !this.awaitPatternBraces(keyword, start, i);
    });
    if (r.unclosed) this.error(r.unclosed.reason, r.unclosed.offset);
    if (r.end >= src.length) this.error(`Expected '{' after '${keyword}' header`, start);
    this.pos = r.end;
    return src.slice(start, r.end).trim();
  }

  /**
   * In an `each` header, a top-level `{` at `i` belongs to the header when it starts an
   * object pattern right after `as`, or when it starts the collection (`each { length: 3 }, i {`)
   * and the header goes on after it.
   */
  private eachHeaderBraces(start: number, i: number): boolean {
    const before = this.src.slice(start, i).trim();
    if (/(^|\s)as$/.test(before)) return true;
    if (before) return false;
    let j = this.balanced(i);
    while (this.src[j] === ' ' || this.src[j] === '\t') j++;
    const c = this.src[j];
    return c === '{' || c === ',' || (this.src.startsWith('as', j) && /\s/.test(this.src[j + 2] ?? ''));
  }

  /** A destructuring pattern after `then` or `catch` (`then { default: Map } {`), when a block's `{` follows it. */
  private awaitPatternBraces(keyword: string, start: number, i: number): boolean {
    if (keyword !== 'await' && keyword !== 'then' && keyword !== 'catch') return false;
    const before = this.src.slice(start, i).trim();
    const own = keyword === 'await' ? /(^|\s)(then|catch)$/ : /^(then|catch)?$/;
    if (!own.test(before)) return false;
    let j = this.balanced(i);
    while (this.src[j] === ' ' || this.src[j] === String.fromCharCode(9)) j++;
    return this.src[j] === '{';
  }

  /** reads an expression up to end of line, a `//` comment or an unbalanced `}` */
  private readLineExpression(): string {
    const start = this.pos;
    const src = this.src;
    let comment = false;
    const r = walkCode(src, start, (i, depth) => src[i] === '\n' || (src[i] === '}' && depth === 0), {
      literal: (kind, s) => (comment = kind === 'comment' && src[s + 1] === '/'),
    });
    if (r.unclosed) this.error(r.unclosed.reason, r.unclosed.offset);
    let end = r.end;
    // before a `//`, step back over the spaces, so that the formatter keeps the comment on this line
    if (comment) while (end > start && (src[end - 1] === ' ' || src[end - 1] === '\t')) end--;
    this.pos = end;
    return src.slice(start, end).trim();
  }

  /** `@preview`'s value: it ends at the end of a line, but not while a bracket is open */
  private readPreviewValue(tag: number): string {
    const start = this.pos;
    const src = this.src;
    const r = walkCode(src, start, (i, depth) => {
      const c = src[i];
      return (c === '\n' && depth === 0) || ((c === ')' || c === ']' || c === '}') && depth === 0);
    });
    if (r.unclosed) this.error(r.unclosed.reason, r.unclosed.offset);
    if (r.depth > 0) this.error("Unclosed bracket in '@preview'", tag);
    this.pos = r.end;
    return src.slice(start, r.end).trim();
  }

  /**
   * `@props`' list: it ends at the end of a line, but not while a bracket is open or when the line ends with a
   * comma (a comment after the comma doesn't count), and at an unbalanced closer
   */
  private readPropsValue(tag: number): string {
    const start = this.pos;
    const src = this.src;
    let comma = false;
    let commentAt = -1;
    const r = walkCode(
      src,
      start,
      (i, depth) => {
        const c = src[i];
        if (c === '\n' && depth === 0 && !comma) return true;
        if ((c === ')' || c === ']' || c === '}') && depth === 0) return true;
        if (!/\s/.test(c)) {
          comma = c === ',';
          commentAt = -1;
        }
      },
      {
        literal: (kind, s) => {
          // a string or a regex after the comment, on a line that continues, is part of the list
          if (kind !== 'comment') {
            comma = false;
            commentAt = -1;
          } else if (src[s + 1] === '/') commentAt = s;
        },
      },
    );
    if (r.unclosed) this.error(r.unclosed.reason, r.unclosed.offset);
    if (r.depth > 0) this.error("Unclosed bracket in '@props'", tag);
    // a `//` comment ends the list, and the spaces before it go too, so that the formatter keeps it on its line
    let end = commentAt === -1 ? r.end : commentAt;
    while (end > start && (src[end - 1] === ' ' || src[end - 1] === '\t')) end--;
    this.pos = end;
    return src.slice(start, end).trim();
  }

  // ------------------------------------------------------------- structure

  /** the `script` and `style` elements being parsed, the outermost first; empty outside any */
  private rawTags: string[] = [];

  parseTemplate(): Template {
    const children = this.parseNodes(null);
    const first = children.find((node) => node.type !== 'Comment');
    walk(children, (node) => {
      if (node.type !== 'Special') return;
      if (node.kind === 'props' && node !== first) {
        this.recoverable(() => this.error("'@props' must be the first node in the file", node.loc.start));
      }
      if (node.kind === 'preview' && !children.includes(node)) {
        this.recoverable(() => this.error("'@preview' is only allowed at the top level of a template", node.loc.start));
      }
    });
    // tools that reprint the source keep `->` as written
    if (this.lower && this.src.includes('->')) this.rewriteFilters(children);
    // an element's own errors, such as a repeated attribute, are found after its children's
    this.errors?.sort((a, b) => a.offset - b.offset);
    // sample data is not output: tools that reprint the source keep the nodes
    const sample = (node: Node): node is SpecialTag => node.type === 'Special' && node.kind === 'preview';
    const preview = this.lower ? children.filter(sample) : [];
    if (!preview.length) return { type: 'Template', children };
    return { type: 'Template', children: children.filter((node) => !sample(node)), preview: preview.map((node) => node.expression) };
  }

  /** writes the filters in texts and attribute values as the calls they stand for */
  private rewriteFilters(nodes: Node[]): void {
    // an error covers the expression when its span is known, else it points at `fallback`
    const rewrite = (expression: string, loc: Loc | undefined, fallback: number): string =>
      this.recoverable(() => {
        try {
          return applyFilters(expression);
        } catch (err) {
          const at = loc && this.trimmedLoc(loc.start, loc.end);
          this.error((err as Error).message, at?.start ?? fallback, at?.end);
        }
      }) ?? expression;
    const interpolated = (value: string, locs: Loc[] | undefined, fallback: number): string => {
      const parts = splitInterpolation(value);
      // the spans pair with the expressions by index, when there are as many
      const paired = locs?.length === parts.filter((part) => part.kind !== 'text').length ? locs : undefined;
      let n = 0;
      return parts.map((part) => (part.kind === 'text' ? part.value : `{${rewrite(part.value, paired?.[n++], fallback)}}`)).join('');
    };

    walk(nodes, (node) => {
      if (node.type === 'Text' && !node.raw) node.value = interpolated(node.value, node.expressionLocs, node.loc.start);
      if (node.type !== 'Element') return;
      for (const a of node.attributes) {
        if (a.kind === 'expression') a.expression = rewrite(a.expression, a.expressionLoc, a.loc.start);
        else if (a.kind === 'static' && a.value !== null) a.value = interpolated(a.value, a.expressionLocs, a.loc.start);
      }
    });
  }

  /**
   * Parses nodes until EOF (openOffset === null) or until the `}` that closes
   * the block opened at openOffset.
   */
  private parseNodes(openOffset: number | null): Node[] {
    const nodes: Node[] = [];
    for (;;) {
      this.skipSpace();
      if (this.closer !== null && this.startsWith(this.closer)) throw new BodyEnd(this.pos);
      if (this.eof()) {
        if (openOffset !== null) this.recoverable(() => this.error("Unclosed '{'", openOffset));
        return nodes;
      }
      if (this.startsWith('//')) {
        const start = this.pos;
        while (!this.eof() && this.peek() !== '\n') this.pos++;
        if (this.keepComments) nodes.push(this.lineComment({ start, end: this.pos }));
        continue;
      }
      if (this.startsWith('/*')) {
        const start = this.pos;
        const comment = this.recoverable(() => this.parseBlockComment());
        if (comment) nodes.push(comment);
        else this.skipBrokenNode(start);
        continue;
      }
      if (this.startsWith('/-')) {
        const start = this.pos;
        const comment = this.recoverable(() => this.parseNodeComment());
        if (comment) {
          if (this.keepComments) nodes.push(comment);
        } else this.skipBrokenNode(start);
        continue;
      }
      if (this.peek() === '}') {
        this.pos++;
        if (openOffset !== null) return nodes;
        this.recoverable(() => this.error("Unexpected '}'", this.pos - 1));
        continue;
      }
      const start = this.pos;
      const node = this.recoverable(() => this.parseNode());
      if (node) nodes.push(...this.expand(node));
      else this.skipBrokenNode(start);
    }
  }

  /** runs `fn`; when collecting errors, records a parse error and returns undefined instead of throwing */
  private readonly recorded = new Set<string>();

  /** where skipBrokenNode goes on after an error whose broken node goes past the end of its line, or -1 */
  private resumeAt = -1;

  private recoverable<T>(fn: () => T): T | undefined {
    if (!this.errors) return fn();
    try {
      return fn();
    } catch (err) {
      if (!(err instanceof BraceMLError)) throw err;
      // an error inside a nested block is already recorded, and reaches here only when it ends the file
      const key = `${err.offset}:${err.reason}`;
      if (!this.recorded.has(key)) {
        this.recorded.add(key);
        this.errors.push(err);
      }
      this.skipped = null;
      this.carried = [];
      return undefined;
    }
  }

  /**
   * After an error, moves the cursor from the start of the broken node to the end of its
   * line, or past its children when the line opens a block, but never past a `}` that closes
   * the enclosing block.
   */
  private skipBrokenNode(start: number): void {
    let depth = 0;
    let i = start;
    // `tag (` and its attributes on the next lines: resume after the `)`, not at the next line
    if (this.resumeAt > start) i = this.resumeAt;
    this.resumeAt = -1;
    while (i < this.src.length) {
      const c = this.src[i];
      if (c === '\n' && depth === 0) break;
      if (this.src.startsWith("'''", i) || this.src.startsWith('"""', i)) {
        const end = this.src.indexOf(this.src.slice(i, i + 3), i + 3);
        i = end === -1 ? this.src.length : end + 3;
        continue;
      }
      if (c === "'" || c === '"') {
        i++;
        while (i < this.src.length && this.src[i] !== c && this.src[i] !== '\n') i += this.src[i] === '\\' ? 2 : 1;
        if (this.src[i] === c) i++;
        continue;
      }
      if (c === '`') {
        // a backtick text may span lines when the opening backtick ends its line
        const lineEnd = this.src.indexOf('\n', i);
        const multi = lineEnd !== -1 && this.src.slice(i + 1, lineEnd).trim() === '';
        i++;
        while (i < this.src.length && this.src[i] !== '`' && (multi || this.src[i] !== '\n')) i += this.src[i] === '\\' ? 2 : 1;
        if (this.src[i] === '`') i++;
        continue;
      }
      if (c === '{') depth++;
      else if (c === '}') {
        if (depth === 0) break;
        depth--;
      }
      i++;
    }
    this.pos = Math.max(i, start + 1);
  }

  private parseBlockComment(): Node {
    const start = this.pos;
    const end = this.src.indexOf('*/', this.pos + 2);
    if (end === -1) this.error('Unterminated comment', start);
    this.pos = end + 2;
    return { type: 'Comment', value: this.src.slice(start + 2, end).trim(), style: 'block', loc: { start, end: this.pos } };
  }

  /** `/-` drops the node after it, with its children and branches */
  private parseNodeComment(): CommentNode {
    const start = this.pos;
    this.pos += 2;
    this.skipInlineSpace();
    if (this.eof() || /[\s}]/.test(this.peek())) this.error("Expected a node after '/-'", start);
    const node = this.parseNode();
    return { type: 'Comment', value: '', style: 'node', node, loc: { start, end: node.loc.end } };
  }

  private lineComment(loc: Loc): CommentNode {
    return { type: 'Comment', value: this.src.slice(loc.start + 2, loc.end).trim(), style: 'line', loc };
  }

  /** matches `re` at the cursor, whatever the length of the match */
  private looking(re: RegExp): RegExpExecArray | null {
    const sticky = new RegExp(re.source, re.flags.replace('y', '') + 'y');
    sticky.lastIndex = this.pos;
    return sticky.exec(this.src);
  }

  /** how many nodes enclose the one being parsed, itself included */
  private depth = 0;

  /** runs `fn` to parse a node one level deeper, which is an error past MAX_NESTING */
  private nested<T>(fn: () => T): T {
    if (this.depth === MAX_NESTING) this.error(`Nesting is deeper than ${MAX_NESTING} levels`);
    this.depth++;
    try {
      return fn();
    } finally {
      this.depth--;
    }
  }

  private parseNode(): Node {
    return this.nested(() => this.parseNodeHere());
  }

  private parseNodeHere(): Node {
    const c = this.peek();
    if (c === "'" || c === '"' || c === '`' || this.atTextLanguage()) return this.parseText();
    if (c === '@') return this.parseSpecial();

    const word = this.peekWord();
    if (word === 'doctype' && this.atKeyword(word)) return this.parseDoctype();
    // `switch x {` is a block; `switch {` and `switch(` are SVG's <switch>
    if (word === 'switch' && this.looking(/switch[ \t]+[^\s{]/)) return this.parseSwitch();
    if ((word === 'case' || word === 'default') && this.atKeyword(word)) {
      this.error(`'${word}' outside a 'switch' block`);
    }
    if (BLOCK_KEYWORDS.has(word) && this.atKeyword(word)) {
      switch (word) {
        case 'if':
          return this.parseIf();
        case 'each':
          return this.parseEach();
        case 'await':
          return this.parseAwait();
        case 'key':
          return this.parseKey();
        case 'snippet':
          return this.parseSnippet();
        case 'defer':
          return this.parseDefer();
      }
    }
    if (CONTINUATION_KEYWORDS.has(word) && this.atKeyword(word)) {
      const owner = word === 'else' ? "'if' or 'each'" : "'await'";
      this.error(`'${word}' without a preceding ${owner} block`);
    }
    // a `...` placeholder in a children block, as in `ul {` / `...` / `}`
    if (this.looking(/\.\.\.(?![\w$.({[])/)) this.error("Expected an expression after '...'");
    if (TAG_START.test(c) || c === '.' || c === '#') return this.parseElement();
    const comment = 'A comment is `/* … */` (kept as <!-- -->) or `//` (dropped)';
    if (c === '<') {
      if (this.startsWith('<!--')) this.error(`Unexpected character '<'. ${comment}`);
      this.error(
        "Unexpected character '<'. BraceML has no angle-bracket tags: write `div.a 'hi'` for <div class=\"a\">hi</div>. " +
          '`braceml convert` converts HTML',
      );
    }
    if (c === '{') {
      if (this.startsWith('{/*')) this.error(`Unexpected '{'. ${comment}`);
      const hint = svelteBlockHint(this.looking(/\{\s*([#:/@])\s*([\w]+)([^}\n]*)/));
      if (hint) this.error(`Unexpected '{'. This is Svelte block syntax: ${hint}`);
      this.error("Unexpected '{'. Text and expressions must be quoted, e.g. '{name}'");
    }
    if (c === '+') this.error("Unexpected character '+'. Text is joined inside one quote: write 'Total: {total}', not 'Total: ' + total");
    this.error(`Unexpected character '${c}'`);
  }

  // ------------------------------------------------------------------ text

  /** at `html`, `js` or `md` right before a quote, which names the language of the text */
  private atTextLanguage(): boolean {
    return this.looking(/(?:html|js|md)['"`]/) !== null;
  }

  /**
   * An `md` text becomes the nodes of its Markdown: through the `markdown` option if there is one,
   * else inline Markdown only. Tools that print the source again keep the text as written.
   */
  private expand(node: Node): Node[] {
    if (node.type !== 'Text' || node.lang !== 'md' || node.raw || !this.lower) return [node];
    // the levels the node's element may still nest; `this.depth` counts that element, here and in a children block
    if (!this.markdown) return markdownInline(node, MAX_NESTING - this.depth);
    const block = /^md(?:'''|"""|`)[ \t]*\r?\n/.test(this.src.slice(node.loc.start, node.loc.end));
    try {
      return this.markdown(node, block);
    } catch (e) {
      if (e instanceof BraceMLError) throw e;
      // a converter can say where in the source the problem is, with an `offset` on its error
      const offset = (e as { offset?: unknown } | null)?.offset;
      this.error(`Markdown: ${e instanceof Error ? e.message : String(e)}`, Number.isInteger(offset) && (offset as number) >= node.loc.start && (offset as number) <= node.loc.end ? (offset as number) : node.loc.start);
    }
  }

  /** `attribute`: the text is an attribute value, where `a href='/'title='t'` is read as two attributes */
  private parseText(attribute = false): TextNode {
    const start = this.pos;
    const lang = this.looking(/(html|js|md)(?=['"`])/)?.[1] as TextNode['lang'];
    if (lang) this.pos += lang.length;
    const node = this.parseQuotedText(start, attribute);
    if (lang) node.lang = lang;
    if (this.rawTags.length) {
      // HTML ends the element at the first closing tag, wherever it is
      const lowered = node.value.toLowerCase();
      for (const tag of this.rawTags) {
        if (lowered.includes(`</${tag}`)) this.error(this.closingTagMessage(tag), start);
      }
      node.raw = true;
    }
    return node;
  }

  private closingTagMessage(tag: string): string {
    return `Text inside '${tag}' can't contain '</${tag}'. Write '<\\/${tag}' in a string`;
  }

  /** `what` (`Text in 'script'`, `The value of 'href' inside 'script'`) leaves the script in the double-escaped state */
  private doubleEscapeMessage(what: string): string {
    return `${what} can't leave '<!--' and '<script' open: a browser then reads past the '</script>' that ends the element. Close the comment with '-->', or write '<\\!--' in a string`;
  }

  /**
   * An id, a class or an attribute value of an element inside `script` or `style` is printed in the raw text as it is
   * (`<a href="…">`), so it can't hold the closing tag of a raw element it is in, nor open the double-escaped state.
   */
  private checkRawHead(value: string, what: string, at: number): void {
    if (!this.rawTags.length) return;
    const lowered = value.toLowerCase();
    for (const tag of this.rawTags) {
      if (lowered.includes(`</${tag}`)) this.error(`${what} inside '${tag}' can't contain '</${tag}': HTML would end the '${tag}' there`, at);
    }
    if (this.rawTags[0] === 'script' && doubleEscaped(lowered) >= 0) this.error(this.doubleEscapeMessage(`${what} inside 'script'`), at);
  }

  /**
   * The closing tag of `script` or `style` must not be printed inside it. parseText checks each text; this checks what
   * a text can make with the ones printed next to it, in the outermost raw element and at every level below it.
   * - Texts that print next to each other (nothing, or only a node that prints nothing, between them) are joined, and
   *   the joined text must not hold the closing tag. A `//` comment, a `/-` node, `@const`, `@debug` and a snippet's
   *   declaration print nothing in some target, so they don't end the run; a block comment, a doctype and an element
   *   print markup, which starts with `<` and ends with `>`, so they do.
   * - A block, `@render`, `@html` and a component print something that can't be told here (a block's body may run any
   *   number of times, in any branch; `@render` and a component print what another file says). A closing tag made
   *   across one of those needs the text before it to end with the start of the tag, so a run that ends there, or at the
   *   end of a block's body, is an error if it does. The end of the raw element itself is followed by the real closing
   *   tag, and needs no check. Neither does the end of a branch of an `if` or a `switch`, of a `key` or of the fallback
   *   of an `each` that is the last thing in the list: it runs once, and what follows it is what follows the list. The body
   *   of an `each`, `await` or `defer`, a snippet and a component's children can run again or be followed by anything.
   */
  private checkRawText(nodes: Node[], tags: string[], endsInBlock: boolean): void {
    let run: TextNode[] = [];
    const flush = (unknown: boolean) => {
      for (const tag of tags) this.recoverable(() => this.checkRawRun(run, tag, unknown));
      // the outermost element decides how a browser reads the text: a script in a style is style text
      if (tags[0] === 'script') this.recoverable(() => this.checkDoubleEscape(run));
      run = [];
    };
    const inside = (list: Node[] | null | undefined, inner = tags, block = true) => list && this.checkRawText(list, inner, block);
    // a node that prints nothing, in every target, doesn't make a block that comes before it "not the last"
    const prints = (node: Node) => !((node.type === 'Comment' && node.style !== 'block') || node.type === 'Snippet' || (node.type === 'Special' && (node.kind === 'const' || node.kind === 'debug')));
    let lastPrinting = nodes.length - 1;
    while (lastPrinting >= 0 && !prints(nodes[lastPrinting])) lastPrinting--;

    for (const [i, node] of nodes.entries()) {
      // a branch that runs once and is the last thing in the list is followed by what follows the list
      const once = i >= lastPrinting ? endsInBlock : true;
      switch (node.type) {
        case 'Text':
          run.push(node);
          break;
        case 'Comment':
          if (node.style === 'block') {
            flush(false);
            // printed as `<!-- … -->`, as it is but for `-->`
            const lowered = node.value.toLowerCase();
            for (const tag of tags) {
              if (lowered.includes(`</${tag}`)) {
                this.recoverable(() =>
                  this.error(`A comment inside '${tag}' can't contain '</${tag}': it is printed as <!-- … -->. Write '<\\/${tag}', or use a // comment, which is not printed`, node.loc.start),
                );
              }
            }
          }
          break;
        case 'Doctype':
          flush(false);
          break;
        case 'Special':
          if (node.kind === 'render' || node.kind === 'html') flush(true);
          break;
        case 'Snippet':
          inside(node.children);
          break;
        case 'Element': {
          const raw = !node.component && (node.name === 'script' || node.name === 'style');
          const inner = raw && !tags.includes(node.name) ? [...tags, node.name] : tags;
          // `Script` with children prints `<Script>…</Script>` in a target that keeps the name, and a browser reads that closing tag as the script's
          if (node.component && node.children?.length && tags.includes(node.name.toLowerCase())) {
            this.recoverable(() => this.error(`A component named '${node.name}' with children can't be inside '${node.name.toLowerCase()}': its closing tag ends the '${node.name.toLowerCase()}' in HTML`, node.loc.start));
          }
          flush(node.component);
          inside(node.children, inner, node.component);
          break;
        }
        case 'If':
          flush(true);
          for (const branch of node.branches) inside(branch.children, tags, once);
          break;
        case 'Switch':
          flush(true);
          for (const c of node.cases) inside(c.children, tags, once);
          break;
        case 'Each':
          flush(true);
          inside(node.children);
          inside(node.fallback, tags, once);
          break;
        case 'Await':
          flush(true);
          inside(node.pending);
          inside(node.then);
          inside(node.catch);
          break;
        case 'Key':
          flush(true);
          inside(node.children, tags, once);
          break;
        case 'Defer':
          flush(true);
          inside(node.children);
          for (const branch of [node.placeholder, node.loading, node.error]) inside(branch?.children);
          break;
      }
    }
    flush(endsInBlock);
  }

  /**
   * `<!--` and then `<script` in a script put a browser in the double-escaped state, where `</script>` doesn't end the
   * element. A block comment, printed `<!-- … -->`, ends the state; the run is the texts printed next to each other.
   */
  private checkDoubleEscape(run: TextNode[]): void {
    const lowered = run.map((t) => t.value.toLowerCase());
    const open = doubleEscaped(lowered.join(''));
    if (open >= 0) this.error(this.doubleEscapeMessage("Text in 'script'"), textAt(run, lowered, open).loc.start);
  }

  /** `run` is texts printed next to each other; `unknown`: what follows it is not known, as after a block */
  private checkRawRun(run: TextNode[], tag: string, unknown: boolean): void {
    const closing = `</${tag}`;
    const lowered = run.map((t) => t.value.toLowerCase());
    const joined = lowered.join('');
    const at = (index: number): TextNode => textAt(run, lowered, index);
    const found = joined.indexOf(closing);
    if (found >= 0) this.error(this.closingTagMessage(tag), at(found).loc.start);
    if (!unknown) return;
    for (let length = closing.length - 1; length > 0; length--) {
      if (!joined.endsWith(closing.slice(0, length))) continue;
      const start = joined.length - length;
      this.error(
        `Text in '${tag}' can't end with the start of '${closing}' ('${closing.slice(0, length)}') before a block or at the end of one: ` +
          `the tag could be made across it. Write the '<' and what follows it in one text, or '<\\/${tag}' for the tag`,
        at(start).loc.start,
      );
    }
  }

  /** parses the body of `el`: inside `script` and `style`, text is raw */
  private body<T>(el: ElementNode, parse: () => T): T {
    // the name is lower case here: a mixed-case `sCRIPT` is an error in parseElement, `Script` is a component
    const raw = !el.component && (el.name === 'script' || el.name === 'style');
    const outermost = raw && !this.rawTags.length;
    if (raw) this.rawTags.push(el.name);
    try {
      const result = parse();
      // an element inside is checked by the outermost one
      if (outermost && Array.isArray(result)) this.checkRawText(result as Node[], [el.name], false);
      return result;
    } finally {
      if (raw) this.rawTags.pop();
    }
  }

  /** the cursor is on a backtick that is the last character of its line, ignoring spaces */
  private opensBlock(): boolean {
    let i = this.pos + 1;
    while (this.src[i] === ' ' || this.src[i] === '\t') i++;
    return this.src[i] === '\n' || (this.src[i] === '\r' && this.src[i + 1] === '\n');
  }

  private parseQuotedText(start: number, attribute: boolean): TextNode {
    const quote = this.peek();
    if (quote === '`' && this.opensBlock()) {
      return this.parseBacktickBlock(start);
    }
    if (quote !== '`' && this.startsWith(quote.repeat(3))) return this.parseTripleText(start);
    const open = this.pos;
    this.pos++;
    let value = '';
    while (!this.eof()) {
      const c = this.peek();
      if (c === '\\') {
        const n = this.peek(1);
        if (n === quote || n === '\\') {
          value += n;
          this.pos += 2;
          continue;
        }
        value += c;
        this.pos++;
        continue;
      }
      if (c === quote) {
        // `'It's fine'` ends at the second `'`, and `s` would be read as an element
        if (quote !== '`' && !attribute && /[\p{L}\p{N}]/u.test(this.peek(1))) {
          const other = quote === "'" ? 'double' : 'single';
          this.error(`A ${quote} inside ${quote}…${quote} text ends it. Write \\${quote} or use a backtick or ${other}-quoted text`);
        }
        this.pos++;
        if (quote === '`') this.checkDollarBrace(value, start);
        const expressionLocs = this.expressionLocs(open + 1, this.pos - 1);
        return { type: 'Text', value, loc: { start, end: this.pos }, ...(expressionLocs && { expressionLocs }) };
      }
      // quotes inside a balanced `{…}` on this line are JavaScript's, so they don't end the text
      const braceEnd = c === '{' ? this.braceEndOnLine(this.pos) : -1;
      if (braceEnd !== -1) {
        // the same escapes as outside the braces
        value += this.src.slice(this.pos, braceEnd).replace(/\\(.)/g, (m, e) => (e === quote || e === '\\' ? e : m));
        this.pos = braceEnd;
        continue;
      }
      value += c;
      this.pos++;
    }
    this.error('Unterminated string', start);
  }

  /** i on `{`; index after its matching `}`, skipping JS strings, or -1 if it isn't closed on this line */
  private braceEndOnLine(i: number): number {
    let close = this.braceCloses.get(i);
    if (close === undefined) {
      if (!(i >= this.eolFrom && i <= this.eolTo)) {
        let to = i;
        while (to < this.src.length && this.src[to] !== '\n' && this.src[to] !== '\r') to++;
        this.eolFrom = i;
        this.eolTo = to;
      }
      close = braceClose(this.src, i, this.braceCloses, this.eolTo);
    }
    return close === -1 ? -1 : close + 1;
  }

  /**
   * `'''…'''` or `"""…"""`. On one line it is plain text in which the quote
   * needs no escape. Across lines, the text starts on the line after the
   * opening quotes and the indentation of the closing quotes is removed from
   * every line.
   */
  private parseTripleText(start: number): TextNode {
    const delimiter = this.peek().repeat(3);
    this.pos += 3;
    const bodyStart = this.pos;
    let end = -1;
    for (let i = bodyStart; i < this.src.length; i++) {
      if (this.src[i] === '\\') i++;
      else if (this.src.startsWith(delimiter, i)) {
        end = i;
        break;
      }
    }
    if (end === -1) this.error('Unterminated string', start);
    this.pos = end + 3;
    const raw = this.src.slice(bodyStart, end);
    const quote = delimiter[0];
    const unescape = (s: string) => s.replace(/\\([\\'"])/g, (m, c) => (c === '\\' || c === quote ? c : m));
    const expressionLocs = this.expressionLocs(bodyStart, end);
    if (!raw.includes('\n')) return { type: 'Text', value: unescape(raw), loc: { start, end: this.pos }, ...(expressionLocs && { expressionLocs }) };

    return { type: 'Text', value: unescape(this.dedent(raw, bodyStart, end, delimiter)), loc: { start, end: this.pos }, ...(expressionLocs && { expressionLocs }) };
  }

  /** The lines of a multi-line text without the indentation of the closing delimiter, which is on its own line. */
  private dedent(raw: string, bodyStart: number, end: number, delimiter: string): string {
    const lines = raw.split('\n');
    if (lines[0].trim()) this.error(`Text after ${delimiter} must start on the next line`, bodyStart);
    const indent = lines[lines.length - 1];
    if (indent.trim()) this.error(`The closing ${delimiter} must be on its own line`, end);
    let offset = bodyStart + lines[0].length + 1;
    const body = lines.slice(1, -1).map((full) => {
      const lineStart = offset;
      offset += full.length + 1;
      // a Windows line ending is a line break like any other
      const line = full.endsWith('\r') ? full.slice(0, -1) : full;
      if (!line.trim()) return '';
      if (!line.startsWith(indent)) this.error(`This line is indented less than the closing ${delimiter}`, lineStart);
      return line.slice(indent.length);
    });
    return body.join('\n');
  }

  /**
   * A backtick at the end of a line opens a multi-line text, as in `'''`. It is closed by the first
   * backtick that is alone on its line; any other backtick needs a `\` or is part of the text.
   */
  private parseBacktickBlock(start: number): TextNode {
    this.pos++;
    const bodyStart = this.pos;
    // in Markdown a line can start with a code fence or a code span, so the closing backtick
    // of an `md` text has nothing after it but a `}` or a comment
    const md = this.src.startsWith('md`', start);
    const closes = (i: number) => {
      if (!md) return true;
      MD_CLOSE.lastIndex = i + 1;
      return MD_CLOSE.test(this.src);
    };
    let end = -1;
    // whether only spaces and tabs come before `i` on its line, kept as the text is read, not searched for at each backtick
    let blank = /^[ \t]*$/.test(this.src.slice(this.src.lastIndexOf('\n', bodyStart - 1) + 1, bodyStart));
    for (let i = bodyStart; i < this.src.length; i++) {
      const c = this.src[i];
      if (c === '`' && blank && closes(i)) {
        end = i;
        break;
      }
      // a backslash takes the next character with it, a line break too
      if (c === '\\') i++;
      blank = c === '\n' || (c === '\\' ? this.src[i] === '\n' : blank && (c === ' ' || c === '\t'));
    }
    if (end === -1) this.error('Unterminated string', start);
    this.pos = end + 1;
    const value = this.dedent(this.src.slice(bodyStart, end), bodyStart, end, '`').replace(/\\([\\`])/g, '$1');
    this.checkDollarBrace(value, start);
    const expressionLocs = this.expressionLocs(bodyStart, end);
    return { type: 'Text', value, loc: { start, end: this.pos }, ...(expressionLocs && { expressionLocs }) };
  }

  /** `${x}` in a backtick text is a habit from JavaScript: it would print a `$` and then the value */
  private checkDollarBrace(value: string, start: number): void {
    // in a script, `${x}` is JavaScript's own
    if (this.rawTags.length) return;
    // in an `md` text, the braces of code are literal
    const parts = splitInterpolation(this.src.startsWith('md`', start) ? protectMarkdownCode(value, true) : value);
    parts.forEach((part, i) => {
      if (part.kind === 'text' && part.value.endsWith('$') && parts[i + 1]?.kind === 'expression') {
        this.error(`Use '{${parts[i + 1].value}}' instead of '\${${parts[i + 1].value}}'. Backtick text has no \${…}`, start);
      }
    });
  }

  // --------------------------------------------------------------- doctype

  private parseDoctype(): DoctypeNode {
    const start = this.pos;
    this.pos += 'doctype'.length;
    this.skipInlineSpace();
    const value = this.readLineExpression();
    if (!value) this.error("'doctype' requires a value, e.g. 'doctype html'", start);
    return { type: 'Doctype', value, loc: { start, end: this.pos } };
  }

  // --------------------------------------------------------------- special

  private parseSpecial(): SpecialTag {
    const start = this.pos;
    this.pos++; // @
    const kind = this.readWord();
    if (!SPECIAL_KINDS.has(kind)) {
      this.error(`Unknown special tag '@${kind}'. Expected @render, @html, @const, @debug, @props or @preview`, start);
    }
    this.skipInlineSpace();
    const at = this.pos;
    const expression = kind === 'preview' ? this.readPreviewValue(start) : kind === 'props' ? this.readPropsValue(start) : this.readLineExpression();
    const expressionLoc = this.trimmedLoc(at, this.pos);
    if (!expression && kind !== 'debug') this.error(`'@${kind}' requires an expression`, start);
    if (kind === 'preview' && !/^[{[]/.test(expression)) {
      this.error("'@preview' takes an object or an array, such as @preview { title: 'Laptop' }", start);
    }
    if (kind === 'props') {
      try {
        parseProps(expression);
      } catch (err) {
        this.error((err as Error).message, expressionLoc.start, expressionLoc.end);
      }
    }
    return { type: 'Special', kind: kind as SpecialTag['kind'], expression, ...(expression && { expressionLoc }), loc: { start, end: this.pos } };
  }

  // ---------------------------------------------------------------- blocks

  private parseBlockBody(): Node[] {
    const open = this.pos;
    this.expect('{');
    const carried = this.carried;
    this.carried = [];
    return [...carried, ...this.parseNodes(open)];
  }

  /** look ahead (across whitespace/comments) for a continuation keyword */
  private lookaheadKeyword(word: string): boolean {
    const save = this.pos;
    const comments: Loc[] = [];
    this.skipped = comments;
    this.skipSpaceAndLineComments();
    this.skipped = null;
    if (this.atKeyword(word)) {
      this.pos += word.length;
      // a comment before the keyword moves into the block after it
      if (this.keepComments) this.carried = comments.map((loc) => this.lineComment(loc));
      return true;
    }
    this.pos = save;
    return false;
  }

  private parseIf(): IfBlock {
    const start = this.pos;
    this.pos += 2;
    const branches: IfBlock['branches'] = [];
    let at = this.pos;
    let test = this.readHeader('if');
    if (!test) this.error("'if' requires a condition", start);
    let testLoc = this.trimmedLoc(at, this.pos);
    branches.push({ test, testLoc, children: this.parseBlockBody() });

    while (this.lookaheadKeyword('else')) {
      this.skipSpace();
      if (this.atKeyword('if')) {
        const kw = this.pos;
        this.pos += 2;
        at = this.pos;
        test = this.readHeader('else if');
        if (!test) this.error("'else if' requires a condition", kw);
        testLoc = this.trimmedLoc(at, this.pos);
        branches.push({ test, testLoc, children: this.parseBlockBody() });
        continue;
      }
      branches.push({ test: null, children: this.parseBlockBody() });
      break;
    }
    return { type: 'If', branches, loc: { start, end: this.pos } };
  }

  private parseSwitch(): SwitchBlock {
    const start = this.pos;
    this.pos += 'switch'.length;
    const subjectAt = this.pos;
    const subject = this.readHeader('switch');
    const subjectLoc = this.trimmedLoc(subjectAt, this.pos);
    const open = this.pos;
    this.expect('{');
    const cases: SwitchBlock['cases'] = [];
    for (;;) {
      if (this.lookaheadKeyword('case')) {
        const at = this.pos;
        const header = this.readHeader('case');
        const tests = splitTopLevel(header);
        if (!header || tests.some((t) => !t)) this.error("'case' requires one or more values, e.g. case 'a', 'b'", at);
        if (cases.at(-1)?.tests === null) this.error("'default' must be the last case", at);
        const testsLoc = this.trimmedLoc(at, this.pos);
        // each value is a trimmed piece of the header, in order
        let from = 0;
        const testLocs = tests.map((t) => {
          const i = header.indexOf(t, from);
          from = i + t.length;
          return { start: testsLoc.start + i, end: testsLoc.start + from };
        });
        cases.push({ tests, testsLoc, testLocs, children: this.parseBlockBody() });
        continue;
      }
      if (this.lookaheadKeyword('default')) {
        const at = this.pos;
        if (this.readHeader('default')) this.error("'default' takes no value", at);
        if (cases.at(-1)?.tests === null) this.error("A 'switch' can have only one 'default'", at);
        cases.push({ tests: null, children: this.parseBlockBody() });
        continue;
      }
      // a comment after the last case stays in it
      const comments: Loc[] = [];
      this.skipped = comments;
      this.skipSpaceAndLineComments();
      this.skipped = null;
      if (this.keepComments && cases.length) cases[cases.length - 1].children.push(...comments.map((loc) => this.lineComment(loc)));
      if (this.eof()) this.error("Unclosed '{'", open);
      if (this.peek() !== '}') this.error("Expected 'case', 'default' or '}' in a 'switch' block");
      this.pos++;
      break;
    }
    if (cases.length === 0) this.error("A 'switch' needs at least one 'case' or 'default'", start);
    return { type: 'Switch', subject, subjectLoc, cases, loc: { start, end: this.pos } };
  }

  private parseEach(): EachBlock {
    const start = this.pos;
    this.pos += 4;
    const headerAt = this.pos;
    const header = this.readHeader('each');
    if (!header) this.error("'each' requires an expression", start);
    const headerLoc = this.trimmedLoc(headerAt, this.pos);
    // `each item in items` is the habit of other languages, and would print `item in items` as the collection
    if (findTopLevelWord(header, 'as') === -1 && /^(?:\([\w$,\s]*\)|[\w$]+(?:\s*,\s*[\w$]+)?)\s+(?:in|of)\s/.test(header)) {
      this.error('Write `each items as item`', headerLoc.start, headerLoc.end);
    }
    const parts = splitEachHeader(header);
    const children = this.parseBlockBody();
    let fallback: Node[] | null = null;
    if (this.lookaheadKeyword('else')) {
      this.skipSpace();
      fallback = this.parseBlockBody();
    }
    return { type: 'Each', header, headerLoc, ...parts, children, fallback, loc: { start, end: this.pos } };
  }

  private parseAwait(): AwaitBlock {
    const start = this.pos;
    this.pos += 5;
    const headerAt = this.pos;
    const header = this.readHeader('await');
    const h = this.trimmedLoc(headerAt, this.pos);
    const node: AwaitBlock = {
      type: 'Await',
      expression: header,
      pending: null,
      thenValue: null,
      then: null,
      catchError: null,
      catch: null,
      loc: { start, end: start },
    };

    const thenAt = findTopLevelWord(header, 'then');
    const catchAt = findTopLevelWord(header, 'catch');
    if (thenAt !== -1) {
      node.expression = header.slice(0, thenAt).trim();
      node.expressionLoc = this.trimmedLoc(h.start, h.start + thenAt);
      node.thenValue = header.slice(thenAt + 4).trim() || null;
      if (node.thenValue) node.thenValueLoc = this.trimmedLoc(h.start + thenAt + 4, h.end);
      node.then = this.parseBlockBody();
    } else if (catchAt !== -1) {
      node.expression = header.slice(0, catchAt).trim();
      node.expressionLoc = this.trimmedLoc(h.start, h.start + catchAt);
      node.catchError = header.slice(catchAt + 5).trim() || null;
      if (node.catchError) node.catchErrorLoc = this.trimmedLoc(h.start + catchAt + 5, h.end);
      node.catch = this.parseBlockBody();
    } else {
      node.expressionLoc = h;
      node.pending = this.parseBlockBody();
    }
    if (!node.expression) this.error("'await' requires an expression", start);

    if (node.then === null && node.catch === null && this.lookaheadKeyword('then')) {
      this.skipInlineSpace();
      const at = this.pos;
      node.thenValue = this.readHeader('then') || null;
      if (node.thenValue) node.thenValueLoc = this.trimmedLoc(at, this.pos);
      node.then = this.parseBlockBody();
    }
    if (node.catch === null && this.lookaheadKeyword('catch')) {
      this.skipInlineSpace();
      const at = this.pos;
      node.catchError = this.readHeader('catch') || null;
      if (node.catchError) node.catchErrorLoc = this.trimmedLoc(at, this.pos);
      node.catch = this.parseBlockBody();
    }
    node.loc.end = this.pos;
    return node;
  }

  private parseKey(): KeyBlock {
    const start = this.pos;
    this.pos += 3;
    const at = this.pos;
    const expression = this.readHeader('key');
    if (!expression) this.error("'key' requires an expression", start);
    return { type: 'Key', expression, expressionLoc: this.trimmedLoc(at, this.pos), children: this.parseBlockBody(), loc: { start, end: this.pos } };
  }

  private parseSnippet(): SnippetBlock {
    const start = this.pos;
    this.pos += 7;
    const at = this.pos;
    const signature = this.readHeader('snippet');
    const signatureLoc = this.trimmedLoc(at, this.pos);
    const name = /^[A-Za-z_$][\w$]*\s*/.exec(signature);
    let after = name ? name[0].length : -1;
    if (name && signature[after] === '<') after = typeArgumentsEnd(signature, after);
    while (after !== -1 && /\s/.test(signature[after] ?? '')) after++;
    if (after === -1 || signature[after] !== '(') {
      this.error("'snippet' requires a signature like name(args) or name<T>(args)", start);
    }
    return { type: 'Snippet', signature, signatureLoc, children: this.parseBlockBody(), loc: { start, end: this.pos } };
  }

  private parseDefer(): DeferBlock {
    const start = this.pos;
    this.pos += 'defer'.length;
    const triggerAt = this.pos;
    const trigger = this.readHeader('defer') || null;
    const triggerLoc = this.trimmedLoc(triggerAt, this.pos);
    const node: DeferBlock = {
      type: 'Defer',
      trigger,
      ...(trigger && { triggerLoc }),
      children: this.parseBlockBody(),
      placeholder: null,
      loading: null,
      error: null,
      loc: { start, end: start },
    };
    // these words are branches only here, after the `}` of a `defer` block or of its branches
    for (;;) {
      const word = DEFER_BRANCHES.find((w) => this.lookaheadKeyword(w));
      if (!word) break;
      const at = this.pos - word.length;
      if (node[word]) this.error(`A 'defer' block can have one '${word}' branch`, at);
      this.skipInlineSpace();
      const paramsAt = this.pos;
      const params = this.readHeader(word) || null;
      if (word === 'error' && params) this.error("'error' takes no parameters", at);
      const paramsLoc = this.trimmedLoc(paramsAt, this.pos);
      node[word] = { params, ...(params && { paramsLoc }), children: this.parseBlockBody() };
    }
    node.loc.end = this.pos;
    return node;
  }

  // -------------------------------------------------------------- elements

  private parseElement(): ElementNode {
    const start = this.pos;
    let name = 'div';
    if (TAG_START.test(this.peek())) {
      const s = this.pos;
      while (!this.eof() && TAG_CHAR.test(this.peek())) this.pos++;
      // a member component: `Tabs.Root`, `Select.Item`
      if (/[A-Z]/.test(this.src[s])) {
        while (this.peek() === '.' && /[A-Z]/.test(this.peek(1))) {
          this.pos++;
          while (!this.eof() && TAG_CHAR.test(this.peek())) this.pos++;
        }
      }
      name = this.src.slice(s, this.pos);
      // a browser reads the tag in any case, so `sCRIPT` is a script whose text is raw, which a target would not know
      const lower = name.toLowerCase();
      if ((lower === 'script' || lower === 'style') && name !== lower && /^[a-z]/.test(name)) {
        this.error(`Write '${lower}' in lower case`, s, this.pos);
      }
      // the closing tag of the inner one would end the outer one
      if ((name === 'script' || name === 'style') && this.rawTags.includes(name)) {
        this.error(`A '${name}' can't be inside a '${name}': HTML ends the outer one at the closing tag of the inner one`, s, this.pos);
      }
      if (/^[A-Z]/.test(name) && name.includes(':')) this.error("A component name can't contain ':'", s);
      if (!isKnownTag(name) && !this.allowsTag(name)) {
        const habit = Object.hasOwn(OTHER_LANGUAGE_TAGS, name) ? ` ${OTHER_LANGUAGE_TAGS[name]}` : '';
        this.error(
          `Unknown element '${name}'. Text and expressions must be quoted, e.g. '{${name}}'. ` +
            `(Custom elements need a hyphen; disable this check with allowUnknownTags.)${habit}`,
          s,
        );
      }
    }
    const component = /^[A-Z]/.test(name);
    let typeArguments: string | undefined;
    if (this.peek() === '<') {
      if (!component) this.error('Only a component takes type arguments, as in List<T>');
      typeArguments = this.readTypeArguments();
    }
    const el: ElementNode = {
      type: 'Element',
      name,
      component,
      ...(typeArguments && { typeArguments }),
      id: null,
      classes: [],
      attributes: [],
      children: null,
      loc: { start, end: start },
    };
    const syntax: ElementSyntax = { selectorEnd: start, multilineGroup: false, groupComments: [], body: null };
    el.syntax = syntax;

    // selector: #id and .class
    while (this.peek() === '.' || this.peek() === '#') {
      const marker = this.peek();
      const at = this.pos;
      this.pos++;
      const s = this.pos;
      while (!this.eof() && !SELECTOR_STOP.test(this.peek())) this.pos++;
      const value = this.src.slice(s, this.pos);
      if (!value) this.error(marker === '.' ? 'Expected a class name after .' : 'Expected an id after #', at);
      this.checkRawHead(value, `The ${marker === '.' ? 'class' : 'id'} '${value}'`, s);
      if (marker === '#') {
        if (el.id !== null) this.error('An element can only have one #id', at);
        el.id = value;
      } else {
        el.classes.push(value);
      }
    }

    // optional grouped attributes: the `(` must directly follow the selector
    syntax.selectorEnd = this.pos;
    let grouped = false;
    let groupOpen = -1;
    const groupComments: Loc[] = [];
    if (this.peek() === '(') {
      grouped = true;
      groupOpen = this.pos;
      this.pos++;
    }

    for (;;) {
      if (grouped) {
        this.skipped = groupComments;
        this.skipSpaceAndLineComments();
        while (this.startsWith('/*')) {
          const end = this.src.indexOf('*/', this.pos + 2);
          if (end < 0) this.error('Unterminated comment', this.pos);
          groupComments.push({ start: this.pos, end: end + 2 });
          this.pos = end + 2;
          this.skipSpaceAndLineComments();
        }
        this.skipped = null;
      } else {
        this.skipInlineSpace();
      }

      const c = this.peek();
      if (this.eof()) {
        if (grouped) this.error("Unclosed '(' in element attributes", groupOpen);
        break;
      }
      if (grouped && c === ')') {
        syntax.multilineGroup = this.src.slice(groupOpen, this.pos).includes('\n');
        this.pos++;
        grouped = false;
        continue;
      }
      if (!grouped && (c === '\n' || c === '\r')) break;
      if (!grouped && (this.startsWith('//') || this.startsWith('/*'))) break;
      if (c === '}') {
        if (grouped) this.error("Unclosed '(' in element attributes", groupOpen);
        break;
      }
      if (c === '{' && this.looking(/\{[ \t]*\.\.\./)) {
        // Svelte-style spread `{...props}`: `...` on the `{` line can't start a children block
        const start = this.pos;
        const dots = start + this.looking(/\{[ \t]*\.\.\./)![0].length;
        const inner = this.readBracedExpression().replace(/^\.\.\./, '').trim();
        if (!inner) this.error("Expected an expression after '...'", start);
        el.attributes.push({ kind: 'spread', expression: inner, expressionLoc: this.trimmedLoc(dots, this.pos - 1), loc: { start, end: this.pos } });
        continue;
      }
      if (c === '{' && this.looking(/\{\s*@attach(?![\w$])/)) {
        // Svelte attachment `{@attach fn}`: a children block can never start with `@attach`
        const start = this.pos;
        const keyword = start + this.looking(/\{\s*@attach/)![0].length;
        const expression = this.readBracedExpression().replace(/^@attach/, '').trim();
        if (!expression) this.error("Expected an expression after '@attach'", start);
        el.attributes.push({ kind: 'attach', expression, expressionLoc: this.trimmedLoc(keyword, this.pos - 1), loc: { start, end: this.pos } });
        continue;
      }
      if (c === '{' && grouped) {
        // `{src}` is `src={src}` inside a group, where a `{` can't open the children
        const m = this.looking(/\{\s*([A-Za-z_$][\w$]*)\s*\}/);
        if (!m) {
          this.error("Missing ')' before the children block. Inside 'tag(' … ')', '{…}' can only hold a name, as in {src}", groupOpen);
        }
        const start = this.pos;
        this.pos += m[0].length;
        const expressionLoc = this.trimmedLoc(start + 1, this.pos - 1);
        el.attributes.push({ kind: 'expression', name: m[1], expression: m[1], shorthand: true, expressionLoc, loc: { start, end: this.pos } });
        continue;
      }
      if (c === '{') {
        this.checkAttributeShorthand(el);
        el.children = this.body(el, () => this.parseBlockBody());
        syntax.body = 'block';
        break;
      }
      if (c === "'" || c === '"' || c === '`' || this.atTextLanguage()) {
        if (grouped) this.error("Missing ')' before the text", groupOpen);
        el.children = this.body(el, () => this.expand(this.parseText()));
        syntax.body = 'text';
        break;
      }
      if (c === '>') {
        if (grouped) this.error("Missing ')' before '>'", groupOpen);
        this.pos++;
        this.skipInlineSpace();
        const n = this.peek();
        if (n === "'" || n === '"' || n === '`' || this.atTextLanguage()) el.children = this.body(el, () => this.expand(this.parseText()));
        else if (TAG_START.test(n) || n === '.' || n === '#') el.children = this.body(el, () => [this.nested(() => this.parseElement())]);
        else if (this.looking(/@(render|html)(?![\w$])/)) el.children = [this.parseSpecial()];
        else this.error("Expected an element, text, '@render' or '@html' after '>'");
        syntax.body = 'chain';
        break;
      }
      el.attributes.push(this.parseAttribute(grouped));
    }

    if (syntax.body !== null) {
      let i = this.pos;
      while (this.src[i] === ' ' || this.src[i] === '\t') i++;
      if (this.src[i] === '{') {
        this.error("An element has one body: a '{ }' block, a quoted text or '> element'. Put the second body in the block, e.g. p { 'a' em 'b' }", i);
      }
    }

    // as in XML, a name appears once; Svelte runs every on: and use: directive, so those may repeat
    const seen = new Set(el.id === null ? [] : ['id']);
    for (const a of el.attributes) {
      if ((a.kind !== 'static' && a.kind !== 'expression') || /^(on|use):/.test(a.name)) continue;
      if (seen.has(a.name)) {
        this.error(
          a.name === 'id' && el.id !== null
            ? `Duplicate attribute 'id': the element already has #${el.id}.`
            : `Duplicate attribute '${a.name}'. An element can have each attribute only once.`,
          a.loc.start,
          a.kind === 'expression' && a.shorthand ? a.loc.end : a.loc.start + a.name.length,
        );
      }
      seen.add(a.name);
    }

    if (this.keepComments) syntax.groupComments = groupComments.map((loc) => this.src.slice(loc.start, loc.end).trimEnd());
    el.loc.end = this.pos;
    return el;
  }

  /**
   * `Field {field} value={v}` is Svelte's attribute shorthand, but here `{` opens the
   * children, so `field` would be reported as an unknown element. Say how to write it.
   */
  private checkAttributeShorthand(el: ElementNode): void {
    const m = this.looking(/\{[ \t]*([a-z_$][\w$]*)[ \t]*\}([^\n]*)/);
    if (!m || isKnownTag(m[1])) return;
    const moreHead = m[2].trim() !== '' && !m[2].trim().startsWith('//');
    if (this.allowsTag(m[1]) && !moreHead && !VOID_ELEMENTS.has(el.name.toLowerCase())) return;
    const isVoid = !el.component && VOID_ELEMENTS.has(el.name.toLowerCase());
    if (!moreHead && !el.attributes.length && !el.component && !isVoid) return;
    const name = m[1];
    const tag = this.src.slice(el.loc.start, el.syntax!.selectorEnd);
    this.error(
      `'{${name}}' opens a children block, so it can't be an attribute. Write ${name}={${name}}, ` +
        `or ${tag}({${name}}) in a group, or quote it for text: '{${name}}'`,
    );
  }

  private parseAttribute(grouped: boolean): Attribute {
    const start = this.pos;

    if (this.startsWith('...')) {
      this.pos += 3;
      let expression: string;
      const at = this.pos;
      if (this.peek() === '{') {
        expression = this.readBracedExpression();
      } else {
        // a member chain with calls and indexes: `form.fields.title.as('text')`, `xs[0]?.props`
        const s = this.pos;
        while (!this.eof()) {
          const c = this.peek();
          if (/[\w$.]/.test(c) || (c === '?' && this.peek(1) === '.')) this.pos++;
          else if ((c === '(' || c === '[') && this.pos > s) this.pos = this.balanced(this.pos);
          else break;
        }
        expression = this.src.slice(s, this.pos);
        if (!expression) this.error("Expected an expression after '...'", start);
      }
      const braced = this.src[at] === '{';
      return { kind: 'spread', expression, expressionLoc: this.trimmedLoc(braced ? at + 1 : at, braced ? this.pos - 1 : this.pos), loc: { start, end: this.pos } };
    }

    const name = this.readAttributeName();
    if (!name) {
      const hint = this.peek() === '=' ? ". Text is the body of the element: write p '{name}', not p= name" : '';
      this.error(`Unexpected character '${this.peek()}' in element head${hint}`);
    }
    if (grouped && (name.startsWith(',') || name.endsWith(','))) this.error('Attributes are separated by spaces, not commas', start, start + name.length);
    // `input (` and a newline: the group is written `input(`, and the next line would be read as elements
    if (!grouped && name === '(' && /^[ \t]*(?:\r?\n|$)/.test(this.src.slice(this.pos, this.pos + 200))) {
      const group = skipBalanced(this.src, start);
      if (!group.unclosed) this.resumeAt = group.end;
      this.error("No space before '('. Write the group as `tag(`", start, this.pos);
    }

    if (this.peek() !== '=') {
      // `class:x` and `style:x` without a value read a variable called x
      const directive = /^(?:class|style):([^|]*)(?:\|.*)?$/.exec(name);
      if (directive && !/^[A-Za-z_$][\w$]*$/.test(directive[1])) {
        this.error(`The shorthand '${name}' is not a name: it reads a variable called '${directive[1]}'. Write ${name}={…}`, start, this.pos);
      }
      return { kind: 'static', name, value: null, loc: { start, end: this.pos } };
    }
    this.pos++; // =
    const c = this.peek();
    if (c === '{') {
      const open = this.pos;
      const expression = this.readBracedExpression();
      return { kind: 'expression', name, expression, expressionLoc: this.trimmedLoc(open + 1, this.pos - 1), loc: { start, end: this.pos } };
    }
    if (c === '"' || c === "'") {
      const at = this.pos;
      const text = this.parseText(true);
      // parseText has looked for the closing tag
      this.checkRawHead(text.value, `The value of '${name}'`, at);
      return { kind: 'static', name, value: text.value, ...(text.expressionLocs && { expressionLocs: text.expressionLocs }), loc: { start, end: this.pos } };
    }
    const s = this.pos;
    while (!this.eof() && !VALUE_STOP.test(this.peek())) this.pos++;
    const value = this.src.slice(s, this.pos);
    if (!value) this.error(`Expected a value for attribute '${name}'`, s);
    this.checkRawHead(value, `The value of '${name}'`, s);
    // `a(href=/, title=x)`: the comma would be part of the value
    if (grouped && value.endsWith(',')) this.error('Attributes are separated by spaces, not commas', this.pos - 1, this.pos);
    return { kind: 'static', name, value, loc: { start, end: this.pos } };
  }

  /**
   * Attribute names are permissive so framework syntax passes through:
   * `bind:value`, `on:click|once`, `@click`, `:title`, `[value]`, `(click)`,
   * `[(ngModel)]`, `*ngIf`, `#ref`, `v-on:click.prevent`.
   */
  private readAttributeName(): string {
    const start = this.pos;
    let bracket = 0;
    let paren = 0;
    while (!this.eof()) {
      const c = this.peek();
      if (c === '<') this.error("'<' is not allowed in an attribute name", this.pos);
      if (c === '[') bracket++;
      else if (c === ']') {
        if (bracket > 0) bracket--;
      }
      else if (c === '(') {
        if (this.pos === start || bracket > 0 || paren > 0) paren++;
        else break;
      } else if (c === ')') {
        if (paren > 0) paren--;
        else break;
      } else if (bracket === 0 && paren === 0 && /[\s={}'">]/.test(c)) break;
      else if (/\s/.test(c)) break;
      this.pos++;
    }
    return this.src.slice(start, this.pos);
  }
}
