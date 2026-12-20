import type { Attribute, ElementNode, Loc, Node, SpecialTag, Template, TextNode } from './ast.js';
import { BraceMLError } from './errors.js';
import { extractLineOffsets, markColumn, markLines } from './sourcemap.js';
import { interpolate as templateLiteral, splitInterpolation } from './interpolation.js';
import { constRune } from './scan.js';
import { switchToIf } from './walk.js';
import type { LineOffsets } from './sourcemap.js';

/** Nodes a dialect prints itself: blocks, special tags and doctype. */
export type BlockNode = Exclude<Node, ElementNode | TextNode | { type: 'Comment' }>;

/** What a dialect can ask of the printer while printing. */
export interface MarkupContext {
  readonly source: string;
  readonly filename?: string;
  /** the indentation unit */
  readonly indentUnit: string;
  /** true while a subtree is printed on one line */
  readonly inline: boolean;
  /** true for an element inside `svg` (the `svg` element too) and outside `foreignObject` */
  readonly inSvg: boolean;
  fail(message: string, offset: number): never;
  /** when tracking, a mark that maps the output after it to the source at `offset`; '' otherwise */
  mark(offset: number): string;
  /**
   * `text` marked as a copy of the source where it is first found between `from` and `to`,
   * so a diagnostic inside it maps to its own column. The text unchanged when not tracking.
   */
  copy(text: string, from: number, to?: number): string;
  pad(depth: number): string;
  printNodes(nodes: Node[], depth: number): string[];
  /** a block's body: on one line when its children mix text with other nodes, as an element's are */
  printBody(nodes: Node[], depth: number): string[];
  /** prints an element, with `extra` attributes before its own */
  printElement(el: ElementNode, depth: number, extra?: string[]): string[];
}

/**
 * The per-target part of the markup printer. The html and svelte dialects are
 * built in; the angular and vue targets bring their own.
 */
export interface MarkupDialect {
  /** the target name used in error messages */
  readonly name: string;
  printBlock(node: BlockNode, depth: number, ctx: MarkupContext): string[];
  /** a text node's value as markup; the default prints it as is */
  printText?(value: string, node: TextNode, ctx: MarkupContext): string;
  /** the attributes of an element, each as `name="value"` */
  printAttributes(el: ElementNode, ctx: MarkupContext): string[];
  /** the tag name printed for an element; the default is the name as written */
  elementName?(el: ElementNode, ctx: MarkupContext): string;
  /** true if an empty element is printed as `<x />` */
  selfClosing(el: ElementNode, inSvg: boolean): boolean;
  /**
   * When set, `@html raw` as the only child of an HTML element is printed as
   * this attribute on it. The dialect reports `@html` anywhere else. Mark the expression with
   * `copyAt(ctx, expression, node.expressionLoc)` so that a source map finds it.
   */
  innerHtml?(expression: string, node: SpecialTag, ctx: MarkupContext): string;
}

/**
 * Prints an AST as HTML-like markup. Used by the html, svelte, angular and vue
 * targets, which differ in what they allow and in how they print blocks,
 * text and attributes.
 */
export interface MarkupPrinterOptions {
  target: 'html' | 'svelte' | MarkupDialect;
  indent?: string;
  source: string;
  filename?: string;
  /** record which source node each output line came from */
  track?: boolean;
}

export const VOID_ELEMENTS = new Set([
  'area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input',
  'link', 'meta', 'param', 'source', 'track', 'wbr',
]);

/** the error for a void element with children, such as `input ' Name'`, where the text was meant to follow it */
export function voidChildrenError(name: string): string {
  return `<${name}> is a void element and cannot have children. If the text should follow it, put it on its own line, as a sibling in the parent's children block`;
}

export function printMarkup(ast: Template, options: MarkupPrinterOptions): string {
  const printer = new MarkupPrinter(options);
  // like the children of an element, text next to an element is one line, with exactly its own spaces
  return printer.printBody(ast.children, 0).join('\n') + '\n';
}

/** Like printMarkup, and also reports the source offset of each output line. */
export function printMarkupTracked(ast: Template, options: MarkupPrinterOptions): LineOffsets {
  return extractLineOffsets(printMarkup(ast, { ...options, track: true }));
}

class MarkupPrinter implements MarkupContext {
  readonly indentUnit: string;
  readonly source: string;
  readonly filename?: string;
  private readonly dialect: MarkupDialect;

  constructor(private readonly opts: MarkupPrinterOptions) {
    this.indentUnit = opts.indent ?? '  ';
    this.source = opts.source;
    this.filename = opts.filename;
    this.dialect = typeof opts.target === 'string' ? (opts.target === 'html' ? htmlDialect : svelteDialect) : opts.target;
  }

  fail(message: string, offset: number): never {
    throw new BraceMLError(message, this.opts.source, offset, this.opts.filename);
  }

  mark(offset: number): string {
    return this.opts.track ? markColumn(offset) : '';
  }

  copy(text: string, from: number, to?: number): string {
    return this.opts.track ? markCopy(this.source, text, from, to) : text;
  }

  /** above 0 while printing a subtree on one line, which adds no whitespace */
  private inlineDepth = 0;

  get inline(): boolean {
    return this.inlineDepth > 0;
  }

  inSvg = false;

  printNodes(nodes: Node[], depth: number): string[] {
    const lines: string[] = [];
    for (const node of nodes) {
      const printed = this.printNode(node, depth);
      lines.push(...(this.opts.track && !this.inline ? markLines(printed, node.loc.start) : printed));
    }
    return lines;
  }

  pad(depth: number): string {
    return this.inline ? '' : this.indentUnit.repeat(depth);
  }

  printBody(nodes: Node[], depth: number): string[] {
    if (this.inline || !mixedContent(nodes)) return this.printNodes(nodes, depth);
    const line = this.pad(depth) + this.printInline(nodes, depth);
    return this.opts.track ? markLines([line], nodes[0].loc.start) : [line];
  }

  /** children printed on one line, with exactly the whitespace their text contains */
  private printInline(nodes: Node[], depth: number): string {
    this.inlineDepth++;
    try {
      return this.printNodes(nodes, depth).join('');
    } finally {
      this.inlineDepth--;
    }
  }

  private text(node: TextNode): string {
    if (node.raw) return node.value;
    return this.dialect.printText ? this.dialect.printText(node.value, node, this) : node.value;
  }

  private printNode(node: Node, depth: number): string[] {
    const pad = this.pad(depth);
    switch (node.type) {
      case 'Text':
        return [pad + this.text(node)];
      case 'Comment':
        return [`${pad}<!-- ${commentText(node.value)} -->`];
      case 'Element':
        return this.printElement(node, depth);
      default:
        return this.dialect.printBlock(node, depth, this);
    }
  }

  printElement(el: ElementNode, depth: number, extra: string[] = []): string[] {
    const outer = this.inSvg;
    const svg = outer || el.name === 'svg';
    this.inSvg = svg && el.name !== 'foreignObject';
    try {
      return this.printElementIn(el, depth, svg, extra);
    } finally {
      this.inSvg = outer;
    }
  }

  private printElementIn(el: ElementNode, depth: number, svg: boolean, extra: string[]): string[] {
    if (el.typeArguments) this.fail(TYPE_ARGUMENTS_ERROR, el.loc.start);
    if (this.dialect.name !== 'svelte') {
      for (const a of el.attributes) {
        if ('name' in a && /^style:[^|]*\|important$/.test(a.name)) this.fail(`The '|important' modifier of '${a.name}' is only supported by the svelte target`, a.loc.start);
      }
    }
    const pad = this.pad(depth);
    const name = this.dialect.elementName ? this.dialect.elementName(el, this) : el.name;
    let children = el.children ?? [];

    const attrs = [...extra];
    const isVoid = !el.component && VOID_ELEMENTS.has(el.name.toLowerCase());
    // a void element has no content, so its `@html` stays a child, which is the error below
    if (this.dialect.innerHtml && !el.component && !isVoid) {
      const only = children.filter((n) => n.type !== 'Comment');
      if (only.length === 1 && only[0].type === 'Special' && only[0].kind === 'html') {
        children = [];
        attrs.push(...this.dialect.printAttributes(el, this), this.dialect.innerHtml(only[0].expression, only[0], this));
      } else attrs.push(...this.dialect.printAttributes(el, this));
    } else attrs.push(...this.dialect.printAttributes(el, this));

    const open = `<${this.mark(el.loc.start)}${name}${attrs.length ? ' ' + attrs.join(' ') : ''}`;

    if (children.length === 0) {
      if (this.dialect.selfClosing(el, svg)) return [`${pad}${open} />`];
      if (isVoid) return [`${pad}${open}>`];
      return [`${pad}${open}></${name}>`];
    }

    if (isVoid) {
      this.fail(voidChildrenError(el.name), el.loc.start);
    }

    // whitespace inside pre and textarea is content, and text next to other nodes has exactly
    // the spaces its quotes contain, so nothing may be added there
    if (this.inline || /^(pre|textarea)$/i.test(el.name) || mixedContent(children)) {
      return [`${pad}${open}>${this.printInline(children, depth + 1)}</${name}>`];
    }
    if (children.length === 1 && children[0].type === 'Text' && !children[0].value.includes('\n')) {
      return [`${pad}${open}>${this.text(children[0])}</${name}>`];
    }

    return [`${pad}${open}>`, ...this.printNodes(children, depth + 1), `${pad}</${name}>`];
  }
}

/** what every target but react says about `List<T>` */
export const TYPE_ARGUMENTS_ERROR = 'Type arguments on a tag, such as <T>, are only for the react target';

/** The html and svelte dialects: Svelte syntax, which the html target rejects. */
function svelteLike(target: 'html' | 'svelte'): MarkupDialect {
  const svelteOnly = (ctx: MarkupContext, what: string, offset: number) => {
    if (target !== 'svelte') ctx.fail(`${what} is not supported by the '${target}' target`, offset);
  };

  return {
    name: target,

    selfClosing: (el, inSvg) => (el.component || inSvg) && target === 'svelte',

    printText: (value, node, ctx) => interpolate(value, ctx, node.expressionLocs),

    printBlock(node, depth, ctx) {
      const pad = ctx.pad(depth);
      switch (node.type) {
        case 'Doctype':
          if (target !== 'html') {
            ctx.fail(`'doctype' is not supported by the '${target}' target. Put it in app.html.`, node.loc.start);
          }
          return [pad + doctype(node.value)];
        // the parser keeps `@preview` only for tools that reprint the source; no target prints it
        case 'Special':
          if (node.kind === 'preview') return [];
          if (node.kind === 'props') {
            const hint = target === 'svelte' ? 'Declare props with $props() in <script>' : 'It needs a render function: use compileHtmlFunction or --module';
            ctx.fail(`'@props' is not supported by the '${target}' target. ${hint}`, node.loc.start);
          }
          svelteOnly(ctx, `'@${node.kind}'`, node.loc.start);
          // Svelte 5.56 declares a rune with a declaration tag: `{const x = $derived(…)}`, not `{@const …}`
          return [`${pad}{${node.kind === 'const' && node.expression && constRune(node.expression) ? '' : '@'}${node.kind}${node.expression ? ' ' + copyAt(ctx, node.expression, node.expressionLoc) : ''}}`];
        case 'Switch':
          svelteOnly(ctx, "'switch' block", node.loc.start);
          return this.printBlock(switchToIf(node, (t, loc) => copyAt(ctx, t, loc)), depth, ctx);
        case 'If': {
          svelteOnly(ctx, "'if' block", node.loc.start);
          const out: string[] = [];
          node.branches.forEach((b, i) => {
            if (i === 0) out.push(`${pad}{#if ${copyAt(ctx, b.test!, b.testLoc)}}`);
            else if (b.test !== null) out.push(`${pad}{:else if ${copyAt(ctx, b.test, b.testLoc)}}`);
            else out.push(`${pad}{:else}`);
            out.push(...ctx.printBody(b.children, depth + 1));
          });
          out.push(`${pad}{/if}`);
          return out;
        }
        case 'Each': {
          svelteOnly(ctx, "'each' block", node.loc.start);
          const out = [`${pad}{#each ${copyAt(ctx, node.header, node.headerLoc)}}`, ...ctx.printBody(node.children, depth + 1)];
          if (node.fallback) out.push(`${pad}{:else}`, ...ctx.printBody(node.fallback, depth + 1));
          out.push(`${pad}{/each}`);
          return out;
        }
        case 'Await': {
          svelteOnly(ctx, "'await' block", node.loc.start);
          const out: string[] = [];
          if (node.pending) {
            out.push(`${pad}{#await ${copyAt(ctx, node.expression, node.expressionLoc)}}`, ...ctx.printBody(node.pending, depth + 1));
            if (node.then) out.push(`${pad}{:then${node.thenValue ? ' ' + copyAt(ctx, node.thenValue, node.thenValueLoc) : ''}}`);
          } else if (node.then) {
            out.push(`${pad}{#await ${copyAt(ctx, node.expression, node.expressionLoc)} then${node.thenValue ? ' ' + copyAt(ctx, node.thenValue, node.thenValueLoc) : ''}}`);
          } else {
            out.push(`${pad}{#await ${copyAt(ctx, node.expression, node.expressionLoc)} catch${node.catchError ? ' ' + copyAt(ctx, node.catchError, node.catchErrorLoc) : ''}}`);
          }
          if (node.then) out.push(...ctx.printBody(node.then, depth + 1));
          if (node.catch) {
            if (node.pending || node.then) out.push(`${pad}{:catch${node.catchError ? ' ' + copyAt(ctx, node.catchError, node.catchErrorLoc) : ''}}`);
            out.push(...ctx.printBody(node.catch, depth + 1));
          }
          out.push(`${pad}{/await}`);
          return out;
        }
        case 'Key':
          svelteOnly(ctx, "'key' block", node.loc.start);
          return [`${pad}{#key ${copyAt(ctx, node.expression, node.expressionLoc)}}`, ...ctx.printBody(node.children, depth + 1), `${pad}{/key}`];
        case 'Defer':
          return ctx.fail(`'defer' block is not supported by the '${target}' target. It is Angular's`, node.loc.start);
        case 'Snippet':
          svelteOnly(ctx, "'snippet' block", node.loc.start);
          return [`${pad}{#snippet ${copyAt(ctx, node.signature, node.signatureLoc)}}`, ...ctx.printBody(node.children, depth + 1), `${pad}{/snippet}`];
      }
    },

    printAttributes(el, ctx) {
      const parts: string[] = [];
      const attrs: Attribute[] = [...el.attributes];

      if (el.id !== null) parts.push(`id="${escapeAttr(el.id)}"`);
      const copy = (text: string, a: Attribute) => copyAt(ctx, text, a.kind === 'static' ? undefined : a.expressionLoc);

      // merge selector classes with a `class` attribute; in Svelte `"` is escaped only outside
      // `{…}`, where Svelte reads JavaScript. The html target has no expressions: it escapes all
      // Svelte reads `class:w-1/2` as `class:w-1` and fails, so such a directive goes into a `class={[…]}` array
      const rejected: { name: string; expression: string }[] = [];
      if (target === 'svelte') {
        const hasSpread = attrs.some((a) => a.kind === 'spread');
        for (const a of attrs.splice(0)) {
          const bad = 'name' in a && a.name.startsWith('class:') && /[\s"'=/>]/.test(a.name);
          const quoted = bad && a.kind === 'static' && a.value !== null ? a.value : null;
          if (bad && (a.kind === 'expression' || quoted !== null)) {
            // the spread may hold a `class` that replaces the array this is printed into, and Svelte can't read it
            if (hasSpread) ctx.fail(`Svelte can't read '${a.name}' next to a spread. Write it in class={…}`, a.loc.start);
            // a quoted value that is one `{expression}` is the same directive; other text is a string
            const parts = quoted !== null ? splitInterpolation(quoted) : [];
            const expression =
              a.kind === 'expression'
                ? copy(a.expression, a)
                : parts.length === 1 && parts[0].kind === 'expression'
                  ? copyAt(ctx, parts[0].value, a.expressionLocs?.[0])
                  : quoted!.includes('{')
                    ? templateLiteral(quoted!)
                    : singleQuote(quoted!);
            rejected.push({ name: a.name, expression });
          } else attrs.push(a);
        }
      }
      const classIdx = attrs.findIndex((a) => 'name' in a && a.name === 'class');
      const afterId = parts.length;
      if (el.classes.length || classIdx !== -1 || rejected.length) {
        const merged = el.classes.map(escapeAttr);
        const directives = rejected.map((a) => `${singleQuote(a.name.slice(6))}: ${a.expression}`).join(', ');
        let staticValue = '';
        let arrayPrinted = false;
        // `class=""` on a component is a prop it receives as '' (an element prints the same without it)
        let emptyProp = false;
        if (classIdx !== -1) {
          const attr = attrs[classIdx];
          attrs.splice(classIdx, 1);
          if (attr.kind === 'static' && attr.value) {
            const value = interpolate(attr.value, ctx, attr.expressionLocs);
            merged.push(target === 'svelte' ? escapeOutsideExpressions(value) : escapeAttr(value));
            staticValue = value;
          } else if (attr.kind === 'static' && attr.value === '' && el.component) emptyProp = true;
          else if (attr.kind === 'expression') {
            svelteOnly(ctx, 'An {expression} attribute value', attr.loc.start);
            const expression = copy(attr.expression, attr);
            if (el.component && !directives) {
              // a prop: the component decides what its class may be
              if (!merged.length) parts.push(`class={${expression}}`);
              else merged.push(`{${expression}}`);
            } else {
              // always in an array: Svelte applies clsx to arrays and objects, but prints a
              // bare `false` as the class "false"
              const statics = el.classes.length ? `'${el.classes.join(' ').replace(/[\\']/g, '\\$&')}', ` : '';
              parts.push(`class={[${statics}${expression}${directives ? `, { ${directives} }` : ''}]}`);
              merged.length = 0;
              arrayPrinted = true;
            }
          }
        }
        if (directives && !arrayPrinted) {
          const text = [...el.classes, staticValue].filter(Boolean).join(' ');
          parts.push(`class={[${text ? classLiteral(text) + ', ' : ''}{ ${directives} }]}`);
        } else if (merged.length) parts.push(`class="${merged.join(' ')}"`);
        else if (emptyProp) parts.push('class=""');
      }
      // a `class` written after a spread stays after it, where it overrides the spread's own
      const classParts = parts.splice(afterId);
      const classAfterSpread = classIdx !== -1 && attrs.slice(0, classIdx).some((a) => a.kind === 'spread');
      if (!classAfterSpread) parts.push(...classParts);

      for (const [index, a] of attrs.entries()) {
        if (classAfterSpread && index === classIdx) parts.push(...classParts);
        const at = ctx.mark(a.loc.start);
        if (a.kind === 'spread') {
          svelteOnly(ctx, 'A spread attribute', a.loc.start);
          parts.push(`{...${copy(a.expression, a)}}`);
        } else if (a.kind === 'attach') {
          svelteOnly(ctx, "'{@attach}'", a.loc.start);
          parts.push(`{@attach ${copy(a.expression, a)}}`);
        } else if (a.kind === 'expression') {
          svelteOnly(ctx, 'An {expression} attribute value', a.loc.start);
          parts.push(at + (a.shorthand ? `{${a.name}}` : `${a.name}={${copy(a.expression, a)}}`));
        } else if (a.value === null) {
          parts.push(at + a.name);
        } else if (target === 'svelte' && a.name.startsWith('class:') && !isOneExpression(a.value)) {
          // Svelte reads a directive's value as an expression: the text is a string, as in the other targets
          parts.push(`${at}${a.name}={${a.value.includes('{') ? templateLiteral(a.value) : singleQuote(a.value)}}`);
        } else {
          const value = interpolate(a.value, ctx, a.expressionLocs);
          // in Svelte, `{…}` is JavaScript, where &quot; would be a syntax error
          const quoted = target === 'svelte' && a.value.includes('{') ? `"${escapeOutsideExpressions(value)}"` : quoteAttr(value);
          parts.push(`${at}${a.name}=${quoted}`);
        }
      }
      if (classAfterSpread && classIdx >= attrs.length) parts.push(...classParts);
      return parts;
    },
  };
}

/**
 * `text` between marks that map it to where it is first found in the source between `from`
 * and `to`, for `extractLineOffsets`; the text unchanged when it isn't there.
 */
export function markCopy(source: string, text: string, from: number, to = source.length): string {
  if (!text) return text;
  const at = findInSource(source, text, from, to);
  if (at === -1) return text;
  // on each further line of the copy, a mark at its end and one after its indentation, so every line maps to its own
  const body = text.replace(/\n([ \t]*)/g, (_m, indent: string, i: number) => `${markColumn(at + i)}\n${indent}${markColumn(at + i + 1 + indent.length)}`);
  return markColumn(at) + body + markColumn(at + text.length);
}

/** each call copies the next expression of a node, searching on from the one before */
export function sourceCursor(ctx: Pick<MarkupContext, 'source' | 'copy'>, from: number, to: number): (text: string) => string {
  return (text) => {
    const at = findInSource(ctx.source, text, from, to);
    if (at === -1) return text;
    from = at + text.length;
    return ctx.copy(text, at, from);
  };
}

const WORD = /[\w$]/;

/** where `text` first occurs between `from` and `to`, not inside a longer name (`x` is not in `xs`), or -1 */
function findInSource(source: string, text: string, from: number, to: number): number {
  for (let at = source.indexOf(text, from); at !== -1 && at + text.length <= to; at = source.indexOf(text, at + 1)) {
    const before = WORD.test(text[0]) && WORD.test(source[at - 1] ?? '');
    const after = WORD.test(text[text.length - 1]) && WORD.test(source[at + text.length] ?? '');
    if (!before && !after) return at;
  }
  return -1;
}

/** `text` marked as a copy of the source at `loc`; `text` unchanged without one */
export function copyAt(ctx: Pick<MarkupContext, 'copy'>, text: string, loc: Loc | undefined): string {
  return loc ? ctx.copy(text, loc.start, loc.end) : text;
}

/**
 * A function that copies the `{…}` codes of `value` from where the parser found them (`locs`, the
 * node's `expressionLocs`): call it once per `{…}`, in order. Without spans, or when their count
 * differs from the codes (a `'` escaped inside braces, markdown code), it returns the text unchanged.
 */
export function expressionCopier(ctx: Pick<MarkupContext, 'copy'>, value: string, locs: Loc[] | undefined): (text: string) => string {
  const count = splitInterpolation(value).filter((p) => p.kind === 'expression').length;
  if (!locs || locs.length !== count) return (text) => text;
  let n = 0;
  return (text) => copyAt(ctx, text, locs[n++]);
}

/** a quoted value that is one `{expression}` */
function isOneExpression(value: string): boolean {
  const parts = splitInterpolation(value);
  return parts.length === 1 && parts[0].kind === 'expression';
}

/** text with each `{expr}` marked as a copy of the source, when tracking */
function interpolate(value: string, ctx: MarkupContext, locs: Loc[] | undefined): string {
  if (!ctx.mark(0) || !value.includes('{')) return value;
  const copy = expressionCopier(ctx, value, locs);
  return splitInterpolation(value)
    .map((p) => (p.kind === 'expression' ? `{${copy(p.value)}}` : p.value))
    .join('');
}

const htmlDialect = svelteLike('html');
const svelteDialect = svelteLike('svelte');

/** text with sibling nodes: the markup targets print such children on one line */
export function mixedContent(children: Node[]): boolean {
  return children.length > 1 && children.some((c) => c.type === 'Text');
}

/** `doctype html` prints `<!DOCTYPE html>`; other values are printed as written. */
export function doctype(value: string): string {
  return `<!DOCTYPE ${value.toLowerCase() === 'html' ? 'html' : value}>`;
}

export function escapeAttr(value: string): string {
  return value.replace(/"/g, '&quot;');
}

function escapeOutsideExpressions(value: string): string {
  return splitInterpolation(value)
    .map((p) => (p.kind === 'expression' ? `{${p.value}}` : escapeAttr(p.value)))
    .join('');
}

/** a JavaScript string literal in single quotes: escapes backslashes, quotes and line breaks */
export function singleQuote(value: string): string {
  return `'${value.replace(/\\/g, '\\\\').replace(/'/g, "\\'").replace(/\n/g, '\\n').replace(/\r/g, '\\r')}'`;
}

/** a JavaScript string for the class names in `text`: a template literal when it holds a `{expr}` */
function classLiteral(text: string): string {
  if (!text.includes('{')) return singleQuote(text);
  const body = splitInterpolation(text)
    .map((p) => (p.kind === 'expression' ? `\${${p.value}}` : p.value.replace(/[\\`]|\$(?=\{)/g, '\\$&')))
    .join('');
  return `\`${body}\``;
}

/** a value in double quotes, or in single quotes when it contains only double ones */
export function quoteAttr(value: string): string {
  if (value.includes('"') && !value.includes("'")) return `'${value}'`;
  return `"${escapeAttr(value)}"`;
}

/** A comment's text for `<!-- -->`: `-->` and `--!>` would end the comment early. The space after `<!--` keeps a leading `>` or `->` harmless. */
export function commentText(value: string): string {
  return value.replace(/--(!?)>/g, '--$1&gt;');
}
