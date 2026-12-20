import { BraceMLError, constRuneError, copyAt, expressionCopier, extractLineOffsets, markCopy, markLines, quoteAttr, singleQuote, skipBalanced, sourceCursor, interpolate, splitInterpolation, splitList, splitSnippetSignature, switchToIf, VOID_ELEMENTS, voidChildrenError, walkCode } from '@braceml/core';
import type { Attribute, ElementNode, Loc, Node, Segment, SpecialTag, SnippetBlock, Template, TextNode } from '@braceml/core';

export interface JsxPrinterOptions {
  indent?: string;
  source: string;
  filename?: string;
  /** local names of the helpers the output refers to */
  names?: { Fragment?: string; Await?: string; cx?: string; Suspense?: string; Resolve?: string };
  /** print `await` with React's `Suspense` and `use()` instead of `Await` */
  suspense?: boolean;
  /** record which source node each output line came from */
  track?: boolean;
}

export interface JsxOutput {
  /** a single JavaScript expression */
  code: string;
  /** helpers the expression needs in scope; `Suspense` stands for `Resolve` too */
  uses: { Fragment: boolean; Await: boolean; cx: boolean; Suspense: boolean };
  /** the source offset of each output line; only with the track option */
  offsets?: (number | null)[];
  /** for each line, the columns where copied source starts, such as an expression; only with track */
  segments?: Segment[][];
}

/** a spread that can be read twice: a name or a member chain */
const SPREAD_NAME = /^[A-Za-z_$][\w$]*(\.[A-Za-z_$][\w$]*)*$/;

type SpreadAttribute = Extract<Attribute, { kind: 'spread' }>;

const ATTRIBUTE_NAMES: Record<string, string> = {
  accesskey: 'accessKey',
  allowfullscreen: 'allowFullScreen',
  autocapitalize: 'autoCapitalize',
  autocomplete: 'autoComplete',
  autofocus: 'autoFocus',
  autoplay: 'autoPlay',
  bgcolor: 'bgColor',
  fetchpriority: 'fetchPriority',
  cellpadding: 'cellPadding',
  cellspacing: 'cellSpacing',
  charset: 'charSet',
  colspan: 'colSpan',
  contenteditable: 'contentEditable',
  crossorigin: 'crossOrigin',
  datetime: 'dateTime',
  enctype: 'encType',
  for: 'htmlFor',
  formaction: 'formAction',
  formenctype: 'formEncType',
  formmethod: 'formMethod',
  formnovalidate: 'formNoValidate',
  formtarget: 'formTarget',
  frameborder: 'frameBorder',
  hreflang: 'hrefLang',
  inputmode: 'inputMode',
  maxlength: 'maxLength',
  minlength: 'minLength',
  nomodule: 'noModule',
  novalidate: 'noValidate',
  playsinline: 'playsInline',
  popovertarget: 'popoverTarget',
  popovertargetaction: 'popoverTargetAction',
  readonly: 'readOnly',
  referrerpolicy: 'referrerPolicy',
  rowspan: 'rowSpan',
  spellcheck: 'spellCheck',
  srcdoc: 'srcDoc',
  srclang: 'srcLang',
  srcset: 'srcSet',
  tabindex: 'tabIndex',
  usemap: 'useMap',
  'accept-charset': 'acceptCharset',
  'http-equiv': 'httpEquiv',
  'xlink:href': 'xlinkHref',
  'xml:lang': 'xmlLang',
};

const EVENT_NAMES: Record<string, string> = {
  onanimationend: 'onAnimationEnd',
  onanimationiteration: 'onAnimationIteration',
  onanimationstart: 'onAnimationStart',
  onauxclick: 'onAuxClick',
  onbeforeinput: 'onBeforeInput',
  oncanplay: 'onCanPlay',
  oncanplaythrough: 'onCanPlayThrough',
  oncompositionend: 'onCompositionEnd',
  oncompositionstart: 'onCompositionStart',
  oncompositionupdate: 'onCompositionUpdate',
  oncontextmenu: 'onContextMenu',
  ondblclick: 'onDoubleClick',
  ondragend: 'onDragEnd',
  ondragenter: 'onDragEnter',
  ondragleave: 'onDragLeave',
  ondragover: 'onDragOver',
  ondragstart: 'onDragStart',
  ondurationchange: 'onDurationChange',
  ongotpointercapture: 'onGotPointerCapture',
  onkeydown: 'onKeyDown',
  onkeypress: 'onKeyPress',
  onkeyup: 'onKeyUp',
  onloadeddata: 'onLoadedData',
  onloadedmetadata: 'onLoadedMetadata',
  onloadstart: 'onLoadStart',
  onlostpointercapture: 'onLostPointerCapture',
  onmousedown: 'onMouseDown',
  onmouseenter: 'onMouseEnter',
  onmouseleave: 'onMouseLeave',
  onmousemove: 'onMouseMove',
  onmouseout: 'onMouseOut',
  onmouseover: 'onMouseOver',
  onmouseup: 'onMouseUp',
  onpointercancel: 'onPointerCancel',
  onpointerdown: 'onPointerDown',
  onpointerenter: 'onPointerEnter',
  onpointerleave: 'onPointerLeave',
  onpointermove: 'onPointerMove',
  onpointerout: 'onPointerOut',
  onpointerover: 'onPointerOver',
  onpointerup: 'onPointerUp',
  onratechange: 'onRateChange',
  onscrollend: 'onScrollEnd',
  ontimeupdate: 'onTimeUpdate',
  ontouchcancel: 'onTouchCancel',
  ontouchend: 'onTouchEnd',
  ontouchmove: 'onTouchMove',
  ontouchstart: 'onTouchStart',
  ontransitionend: 'onTransitionEnd',
  onvolumechange: 'onVolumeChange',
};

/** Svelte directives with no JSX equivalent, and what to write instead */
const UNSUPPORTED_DIRECTIVES: Record<string, string> = {
  bind: 'Use a value prop and an onChange handler',
  use: 'Use a ref',
  on: "Use an event prop such as 'onClick'",
  transition: 'Use CSS or an animation library',
  in: 'Use CSS or an animation library',
  out: 'Use CSS or an animation library',
  animate: 'Use CSS or an animation library',
  let: 'Pass a function as a prop',
};

export const camelCase = (name: string) => name.replace(/-+([a-zA-Z0-9])/g, (_, c: string) => c.toUpperCase());

export { interpolate };

/**
 * JSX drops line breaks in text, so multi-line text inside pre or textarea is
 * printed as a string. Text with entities or tags stays JSX text, which reads them.
 */
export const keepsLineBreaks = (value: string) => value.includes('\n') && !/[<&]/.test(value);

/** the name `svelte:element` is printed with: a parameter of an arrow function that is called with the tag */
const DYNAMIC_TAG = '$Tag';

/** multi-line text with entities and no tags, which stays JSX text but must spell its line breaks */
const spellsLineBreaks = (value: string) => value.includes('\n') && value.includes('&') && !value.includes('<');

/** each line break outside `{…}`, with the spaces around it, as a string expression */
const spellLineBreaks = (value: string) =>
  splitInterpolation(value)
    .map((p) => (p.kind === 'expression' ? `{${p.value}}` : p.value.replace(/\s*\n\s*/g, (space) => `{${JSON.stringify(space.replace(/\r/g, ''))}}`)))
    .join('');

export const isDeclaration = (node: Node) => node.type === 'Snippet' || (node.type === 'Special' && node.kind === 'const');

/**
 * The lowest precedence of an operator outside brackets in a JavaScript expression: 0 for a comma, 1 for an
 * assignment, an arrow or `?:`, 2 for `??`, 3 for `||`, and 4 when there is none of them. A `class:` test,
 * which `&&` is put after, and an `if` test, which `?` is put after, are in parentheses when it is at most
 * the precedence of that operator, and only then.
 */
function lowestOperator(code: string): number {
  let rank = 4;
  walkCode(code, 0, (i, depth) => {
    if (depth > 0) return;
    const c = code[i];
    const prev = code[i - 1];
    const next = code[i + 1];
    if (c === ',') rank = 0;
    else if (c === '=') {
      // `=` and `=>`, not `==`, `!=`, `<=` or `>=`
      if (next !== '=' && !(prev && '=!<>'.includes(prev))) rank = Math.min(rank, 1);
    } else if (c === '?') {
      if (prev === '?') return;
      if (next === '?') rank = Math.min(rank, 2);
      // `a?.b` is an optional chain, `a?.5:1` is not
      else if (next !== '.' || /\d/.test(code[i + 2] ?? '')) rank = Math.min(rank, 1);
    } else if (c === '|' && next === '|') rank = Math.min(rank, 3);
  });
  return rank;
}

/** `marked`, the text of `code`, in parentheses when `code` has an operator of precedence `rank` or lower outside brackets */
const grouped = (code: string, marked: string, rank: number) => (lowestOperator(code) <= rank ? `(${marked})` : marked);

/**
 * Whether `code` is not an operand of `await` as it is: it has an operator outside brackets, so that
 * `await a ? b : c` is `(await a) ? b : c`. A call, a member chain, `new X()` and a name are operands.
 */
function needsAwaitParens(code: string): boolean {
  let top = '';
  walkCode(code, 0, (i, depth) => {
    if (depth === 0) top += code[i];
  });
  return /[+\-*/%<>=&|^,:~]|\?(?!\.\D)|(^|\s)(in|instanceof|as|satisfies)\s/.test(top);
}

/**
 * `[` when the whole of `code` is one array literal, `{` when it is one object literal, with or without parentheses
 * around it; null for anything else, such as `[a, b][i]` or `{ ...x }.y`.
 */
function literalKind(code: string): '[' | '{' | null {
  let text = code.trim();
  for (;;) {
    const open = text[0];
    if (open !== '(' && open !== '[' && open !== '{') return null;
    const r = skipBalanced(text, 0);
    if (r.unclosed || r.end !== text.length) return null;
    if (open !== '(') return open;
    text = text.slice(1, -1).trim();
  }
}

/** Splits a style on the `;` that end declarations, not those in `url(…)`, strings or `{…}`. */
function splitDeclarations(style: string): string[] {
  const out: string[] = [];
  let depth = 0;
  let quote = '';
  let start = 0;
  for (let i = 0; i < style.length; i++) {
    const c = style[i];
    if (quote && c === '\\') i++;
    else if (c === '{') {
      // an expression: its strings, template literals and brackets are JavaScript, not CSS
      const r = skipBalanced(style, i);
      if (r.unclosed) depth++;
      else i = r.end - 1;
    } else if (quote) {
      if (c === quote) quote = '';
    } else if (c === '"' || c === "'") quote = c;
    else if (c === '(') depth++;
    else if (c === ')' && depth > 0) depth--;
    else if (c === ';' && depth === 0) {
      out.push(style.slice(start, i));
      start = i + 1;
    }
  }
  out.push(style.slice(start));
  return out;
}

export function printJsx(ast: Template, options: JsxPrinterOptions): JsxOutput {
  const printer = new JsxPrinter(options);
  const code = printer.printValue(ast.children, 0).join('\n') + '\n';
  if (options.track) return { ...extractLineOffsets(code), uses: printer.uses };
  return { code, uses: printer.uses };
}

/**
 * Prints an AST as one JSX expression. The astro target extends it: Astro markup is
 * JSX-like, so expressions, blocks and snippets print the same way.
 */
export class JsxPrinter {
  /** JSX joins the lines of a text, so line breaks in pre are spelled out; Astro keeps them */
  protected readonly joinsLines: boolean = true;
  readonly uses = { Fragment: false, Await: false, cx: false, Suspense: false };
  /** the target name used in error messages */
  protected readonly target: string = 'react';
  /** whether `each` puts a key on what it repeats */
  protected readonly keyed: boolean = true;
  /** above 0 while printing inside pre or textarea */
  protected inPre = 0;
  /** whether the last `printAttributes` put a directive above an attribute, and so each attribute on a line of its own */
  private directed = false;
  protected readonly indentUnit: string;

  constructor(protected readonly opts: JsxPrinterOptions) {
    this.indentUnit = opts.indent ?? '  ';
  }

  protected fail(message: string, offset: number): never {
    throw new BraceMLError(message, this.opts.source, offset, this.opts.filename);
  }

  get source(): string {
    return this.opts.source;
  }

  /**
   * `text` marked as a copy of the source where it is first found between `from` and `to`, so a
   * diagnostic inside it maps to its own column. The text unchanged when not tracking. Public
   * for `sourceCursor`.
   */
  copy(text: string, from: number, to?: number): string {
    return this.opts.track ? markCopy(this.opts.source, text, from, to) : text;
  }

  /** `copy` where the parser read the text, `loc`; the text unchanged without a span */
  protected within(text: string, loc: Loc | undefined): string {
    return copyAt(this, text, loc);
  }

  /** each call copies the next part of a field written at `loc`, searching on from the one before */
  protected cursor(loc: Loc | undefined): (text: string) => string {
    return loc ? sourceCursor(this, loc.start, loc.end) : (text) => text;
  }

  /** a text or quoted value with the expression in each `{…}` marked, when tracking; `locs` are its `expressionLocs` */
  protected marked(value: string, locs: Loc[] | undefined): string {
    if (!this.opts.track || !value.includes('{')) return value;
    const copy = expressionCopier(this, value, locs);
    return splitInterpolation(value)
      .map((part) => {
        if (part.kind !== 'expression') return part.value;
        // the spaces around the expression stay outside the mark: interpolate() trims them
        const [, before, expression, after] = /^(\s*)([\s\S]*?)(\s*)$/.exec(part.value)!;
        return `{${before}${copy(expression)}${after}}`;
      })
      .join('');
  }

  protected mark(lines: string[], node: Node): string[] {
    return this.opts.track ? markLines(lines, node.loc.start) : lines;
  }

  protected pad(depth: number): string {
    return this.indentUnit.repeat(depth);
  }

  protected fragment(): string {
    this.uses.Fragment = true;
    return this.opts.names?.Fragment ?? 'Fragment';
  }

  protected await(): string {
    this.uses.Await = true;
    return this.opts.names?.Await ?? 'Await';
  }

  protected cx(): string {
    this.uses.cx = true;
    return this.opts.names?.cx ?? 'cx';
  }

  /** nodes as one expression */
  printValue(nodes: Node[], depth: number): string[] {
    if (nodes.some(isDeclaration)) {
      const pad = this.pad(depth);
      return [`${pad}(() => {`, ...this.printStatements(nodes, depth + 1, null), `${pad}})()`];
    }
    return this.printExpression(nodes, depth);
  }

  protected printExpression(nodes: Node[], depth: number): string[] {
    const pad = this.pad(depth);
    if (nodes.length === 0) return [`${pad}null`];
    if (nodes.length === 1) {
      const node = nodes[0];
      if (node.type === 'Element') return this.mark(this.printElement(node, depth), node);
      if (node.type === 'If') return this.mark(this.printIf(node, depth, '', ''), node);
      if (node.type === 'Switch') return this.mark(this.printIf(switchToIf(node, (t, loc) => this.within(t, loc)), depth, '', ''), node);
      if (node.type === 'Each') return this.mark(this.printEach(node, depth, '', ''), node);
      if (node.type === 'Await' || node.type === 'Key') return this.printNode(node, depth);
      if (node.type === 'Special' && node.kind === 'render') return [`${pad}${this.renderExpression(node)}`];
    }
    return [`${pad}<>`, ...this.printSiblings(nodes, depth + 1), `${pad}</>`];
  }

  /** `const` declarations followed by `return`; key goes on the returned root */
  protected printStatements(nodes: Node[], depth: number, key: string | null): string[] {
    const pad = this.pad(depth);
    const out: string[] = [];
    const rest = nodes.filter((n) => !isDeclaration(n));
    for (const node of nodes) {
      if (node.type === 'Snippet') out.push(...this.printSnippet(node, depth));
      else if (node.type === 'Special' && node.kind === 'const') out.push(this.printConst(node, pad));
    }
    const value = key === null ? this.printExpression(rest, depth + 1) : this.printKeyed(rest, depth + 1, key);
    out.push(`${pad}return (`, ...value, `${pad});`);
    return out;
  }

  /** `marked`, the text of the expression `code`, as the operand of `await`: `await a ? b : c` would await `a` */
  protected awaitOperand(code: string, marked: string): string {
    return needsAwaitParens(code) ? `(${marked})` : marked;
  }

  protected printConst(node: SpecialTag, pad: string): string {
    const rune = constRuneError(node.expression, this.target);
    if (rune) this.fail(rune, node.loc.start);
    return `${pad}const ${this.within(node.expression, node.expressionLoc)};`;
  }

  /**
   * A component's snippets are props, which are outside the function that holds the `@const`s next to them
   * as its children, so they would not see them. Such a component is printed inside a function that declares
   * the `@const`s, around the component without them. `null` for any other element.
   */
  protected printWithConsts(el: ElementNode, depth: number, print: (inner: ElementNode, depth: number) => string[]): string[] | null {
    const children = el.children ?? [];
    const isConst = (n: Node): n is SpecialTag => n.type === 'Special' && n.kind === 'const';
    if (!el.component || !children.some((n) => n.type === 'Snippet') || !children.some(isConst)) return null;
    const pad = this.pad(depth);
    const inner = this.pad(depth + 1);
    const rest: ElementNode = { ...el, children: children.filter((n) => !isConst(n)) };
    return [
      `${pad}(() => {`,
      ...children.filter(isConst).map((n) => this.printConst(n, inner)),
      `${inner}return (`,
      ...print(rest, depth + 2),
      `${inner});`,
      `${pad}})()`,
    ];
  }

  /** the name, and the arrow function's start: `<T,>` for a generic snippet, which a `.tsx` file needs */
  protected snippetParts(node: SnippetBlock): [string, string, string] {
    const { name, generics, params } = splitSnippetSignature(node.signature);
    // `<T,>` is how a `.tsx` file tells a generic arrow function from a tag; one written with the comma has it
    return [name, params, generics === null ? '' : `<${generics.replace(/,\s*$/, '')},>`];
  }

  protected printArrow(prefix: string, params: string, nodes: Node[], depth: number, suffix: string, key: string | null = null): string[] {
    const pad = this.pad(depth);
    if (nodes.some(isDeclaration)) {
      return [`${pad}${prefix}(${params}) => {`, ...this.printStatements(nodes, depth + 1, key), `${pad}}${suffix}`];
    }
    const value = key === null ? this.printExpression(nodes, depth + 1) : this.printKeyed(nodes, depth + 1, key);
    return [`${pad}${prefix}(${params}) => (`, ...value, `${pad})${suffix}`];
  }

  /** `snippetParts`, with the name and the parameters marked */
  protected markedSnippet(node: SnippetBlock): [string, string, string] {
    const [name, params, generics] = this.snippetParts(node);
    const copy = this.cursor(node.signatureLoc);
    return [copy(name), copy(params), generics];
  }

  protected printSnippet(node: SnippetBlock, depth: number): string[] {
    const [name, params, generics] = this.markedSnippet(node);
    return this.printArrow(`const ${name} = ${generics}`, params, node.children, depth, ';');
  }

  protected printKeyed(nodes: Node[], depth: number, key: string): string[] {
    if (nodes.length === 1 && nodes[0].type === 'Element') return this.mark(this.printElement(nodes[0], depth, key), nodes[0]);
    const pad = this.pad(depth);
    const tag = this.fragment();
    return [`${pad}<${tag} key={${key}}>`, ...this.printSiblings(nodes, depth + 1), `${pad}</${tag}>`];
  }

  /** nodes as JSX children */
  protected printSiblings(nodes: Node[], depth: number): string[] {
    if (nodes.some(isDeclaration)) {
      const pad = this.pad(depth);
      return [`${pad}{(() => {`, ...this.printStatements(nodes, depth + 1, null), `${pad}})()}`];
    }
    return nodes.flatMap((node) => this.printNode(node, depth));
  }

  protected printNode(node: Node, depth: number): string[] {
    return this.mark(this.printNodeLines(node, depth), node);
  }

  protected printNodeLines(node: Node, depth: number): string[] {
    const pad = this.pad(depth);
    switch (node.type) {
      case 'Text':
        if (node.raw) return [pad + this.printRaw(node.value)];
        if (this.inPre && keepsLineBreaks(node.value)) return [`${pad}{${interpolate(this.marked(node.value, node.expressionLocs))}}`];
        if (this.inPre && this.joinsLines && spellsLineBreaks(node.value)) return [pad + spellLineBreaks(this.marked(node.value, node.expressionLocs))];
        return [pad + this.printText(this.marked(node.value, node.expressionLocs))];
      case 'Comment':
        return [`${pad}{/* ${node.value} */}`];
      case 'Doctype':
        return this.fail(`'doctype' is not supported by the '${this.target}' target`, node.loc.start);
      case 'Element': {
        const lines = this.printElement(node, depth);
        if (!lines[0].trimStart().startsWith('(')) return lines;
        // a dynamic tag, or a component with @const and snippets, is an expression, which a child needs in braces
        return [`${pad}{${lines[0].slice(pad.length)}`, ...lines.slice(1, -1), `${lines[lines.length - 1]}}`];
      }
      case 'Special':
        return [pad + this.printSpecial(node)];
      case 'If':
        return this.printIf(node, depth, '{', '}');
      case 'Switch':
        return this.printIf(switchToIf(node, (t, loc) => this.within(t, loc)), depth, '{', '}');
      case 'Each':
        return this.printEach(node, depth, '{', '}');
      case 'Await': {
        if (this.opts.suspense) return this.printSuspense(node, depth);
        const tag = this.await();
        const out = [`${pad}<${tag}`, `${pad}${this.indentUnit}promise={${this.within(node.expression, node.expressionLoc)}}`];
        const inner = depth + 1;
        if (node.pending) {
          out.push(`${this.pad(inner)}pending={`, ...this.printValue(node.pending, inner + 1), `${this.pad(inner)}}`);
        }
        if (node.then) out.push(...this.printArrow('resolved={', this.within(node.thenValue ?? '', node.thenValueLoc), node.then, inner, '}'));
        if (node.catch) out.push(...this.printArrow('rejected={', this.within(node.catchError ?? '', node.catchErrorLoc), node.catch, inner, '}'));
        out.push(`${pad}/>`);
        return out;
      }
      case 'Key': {
        const tag = this.fragment();
        return [`${pad}<${tag} key={${this.within(node.expression, node.expressionLoc)}}>`, ...this.printSiblings(node.children, depth + 1), `${pad}</${tag}>`];
      }
      case 'Defer':
        return this.fail(`'defer' block is not supported by the '${this.target}' target. It is Angular's`, node.loc.start);
      case 'Snippet':
        return this.fail("'snippet' block is misplaced", node.loc.start);
    }
  }

  /** `await` for the `suspense` option: the pending branch is the fallback */
  protected printSuspense(node: Extract<Node, { type: 'Await' }>, depth: number): string[] {
    if (node.catch) {
      this.fail("With suspense, a 'catch' branch is an error: a rejected promise goes to the nearest error boundary", node.loc.start);
    }
    this.uses.Suspense = true;
    const suspense = this.opts.names?.Suspense ?? 'Suspense';
    const resolve = this.opts.names?.Resolve ?? 'Resolve';
    const pad = this.pad(depth);
    const inner = depth + 1;
    const expression = this.within(node.expression, node.expressionLoc);
    const out = node.pending
      ? [`${pad}<${suspense}`, `${this.pad(inner)}fallback={`, ...this.printValue(node.pending, inner + 1), `${this.pad(inner)}}`, `${pad}>`]
      : [`${pad}<${suspense} fallback={null}>`];
    out.push(`${this.pad(inner)}<${resolve} promise={${expression}}>`);
    out.push(...this.printArrow('{', this.within(node.thenValue ?? '', node.thenValueLoc), node.then ?? [], inner + 1, '}'));
    out.push(`${this.pad(inner)}</${resolve}>`, `${pad}</${suspense}>`);
    return out;
  }

  /** the text of `script` and `style`, as a string, where braces and `<` are not JSX */
  protected printRaw(value: string): string {
    return `{${JSON.stringify(value)}}`;
  }

  /**
   * JSX drops whitespace at the ends of a line, so make it explicit. React gets a string with
   * such whitespace as `{'All '}`, which is one child: `All{' '}` would be two.
   */
  protected printText(value: string): string {
    // astro keeps the whitespace, and a line break at an end is not part of a string
    if (this.joinsLines && !/^\s*\n|\n\s*$/.test(value)) {
      const parts = splitInterpolation(value);
      return parts
        .map((part, i) => {
          if (part.kind === 'expression') return `{${part.value}}`;
          const start = i === 0 && /^\s/.test(part.value);
          const end = i === parts.length - 1 && /\s$/.test(part.value);
          if (!start && !end) return part.value;
          if (!/[&<\n]/.test(part.value)) return `{${singleQuote(part.value)}}`;
          // JSX reads entities and tags in text, not in a string. `{}` is no child, and keeps the spaces next to it
          return `${start ? '{}' : ''}${part.value}${end ? '{}' : ''}`;
        })
        .join('');
    }
    const [, before, text, after] = /^(\s*)([\s\S]*?)(\s*)$/.exec(value)!;
    return `${before ? "{' '}" : ''}${text}${after && text ? "{' '}" : ''}`;
  }

  protected renderExpression(node: SpecialTag): string {
    // children is a value in React, not a function
    if (/^children\s*(\?\.)?\s*\(\s*\)$/.test(node.expression)) return 'children';
    return this.within(node.expression, node.expressionLoc);
  }

  /** where the target declares props, for the error about `@props` */
  protected get propsHint(): string {
    return "Declare them as the component's parameters";
  }

  protected printSpecial(node: SpecialTag): string {
    switch (node.kind) {
      case 'render':
        return `{${this.renderExpression(node)}}`;
      case 'debug': {
        // `void` makes the call `undefined`, which is a ReactNode; a name is a shorthand property, any other expression a string key
        if (!node.expression) return '{void (() => { debugger; })()}';
        const copy = this.cursor(node.expressionLoc);
        const items = splitList(node.expression).map((item) => (/^[A-Za-z_$][\w$]*$/.test(item) ? copy(item) : `${singleQuote(item)}: ${copy(item)}`));
        return `{void console.log({ ${items.join(', ')} })}`;
      }
      case 'html':
        return this.fail(`'@html' must be the only child of an HTML element in the '${this.target}' target`, node.loc.start);
      case 'const':
        return this.fail("'@const' is misplaced", node.loc.start);
      case 'props':
        return this.fail(`'@props' is not supported by the '${this.target}' target. ${this.propsHint}`, node.loc.start);
      // the parser leaves `@preview` out of the AST
      case 'preview':
        return '';
    }
  }

  protected printIf(node: Extract<Node, { type: 'If' }>, depth: number, open: string, close: string): string[] {
    const pad = this.pad(depth);
    const out: string[] = [];
    let hasElse = false;
    node.branches.forEach((b, i) => {
      if (i === 0) out.push(`${pad}${open}${grouped(b.test!, this.within(b.test!, b.testLoc), 1)} ? (`);
      else if (b.test !== null) out.push(`${pad}) : ${grouped(b.test, this.within(b.test, b.testLoc), 1)} ? (`);
      else {
        out.push(`${pad}) : (`);
        hasElse = true;
      }
      out.push(...this.printBranch(b.children, depth + 1));
    });
    out.push(`${pad}${hasElse ? ')' : ') : null'}${close}`);
    return out;
  }

  /**
   * What one branch of a condition renders. A branch that is only `'{x}'` is `x` itself and not a fragment
   * around it, which a component that reads its child, such as Radix's `asChild`, would see instead of `x`.
   */
  private printBranch(nodes: Node[], depth: number): string[] {
    const [only] = nodes;
    if (nodes.length === 1 && only.type === 'Text' && !only.raw && !this.inPre && /^\{[^{}]*\}$/.test(only.value)) {
      return [`${this.pad(depth)}${interpolate(this.marked(only.value, only.expressionLocs))}`];
    }
    return this.printValue(nodes, depth);
  }

  protected printEach(node: Extract<Node, { type: 'Each' }>, depth: number, open: string, close: string): string[] {
    const pad = this.pad(depth);
    const copy = this.cursor(node.headerLoc);
    const source = copy(node.collection);
    const collection = /^[\w$.]+$/.test(node.collection) ? source : `(${source})`;
    const pattern = node.pattern ? copy(node.pattern) : '$item';
    // like Svelte, an each block without a key is keyed by position
    const index = node.index !== null ? copy(node.index) : this.keyed && node.key === null ? '$index' : null;
    const params = [pattern, index].filter(Boolean).join(', ');
    const key = this.keyed ? (node.key !== null ? copy(node.key) : index!) : null;
    // Svelte also loops over iterables, such as a Map or a Set, and null, which is empty; an array
    // literal is the one case that surely has .map. An object literal, such as `{ length: 3 }`, is an
    // array-like, which only Array.from reads, and is never null
    const kind = literalKind(node.collection);
    const literal = kind === '[';
    const arrayLike = kind === '{';
    // React: [...(x ?? [])] reads every iterable and lets TypeScript type the items of a union of arrays
    // or an any, which Array.from(x, fn) can't; Astro keeps Array.from
    const spread = this.target === 'react';
    const items = arrayLike ? source : `${collection} ?? []`;
    const array = literal ? collection : arrayLike || !spread ? null : `[...(${items})]`;
    if (!node.fallback) {
      const map = array ? `${array}.map(` : `Array.from(${items}, `;
      return this.printArrow(`${open}${map}`, params, node.children, depth, `)${close}`, key);
    }
    // the collection is read once, since it may be an iterator or a call
    const list = array ?? `Array.from(${items})`;
    return [
      ...this.printArrow(`${open}(($list) => $list.length > 0 ? $list.map(`, params, node.children, depth, ') : (', key),
      ...this.printValue(node.fallback, depth + 1),
      `${pad}))(${list})${close}`,
    ];
  }

  protected attributeName(el: ElementNode, a: Extract<Attribute, { name: string }>): string {
    const { name } = a;
    const colon = name.indexOf(':');
    const known = Object.hasOwn(ATTRIBUTE_NAMES, name);
    if (colon !== -1 && !known) {
      const prefix = name.slice(0, colon);
      const hint = Object.hasOwn(UNSUPPORTED_DIRECTIVES, prefix) ? UNSUPPORTED_DIRECTIVES[prefix] : undefined;
      if (hint) this.fail(`'${name}' is not supported by the '${this.target}' target. ${hint}`, a.loc.start);
    }
    if (el.component) return name;
    if (known) return ATTRIBUTE_NAMES[name];
    if (/^on[a-z]+$/.test(name)) {
      return Object.hasOwn(EVENT_NAMES, name) ? EVENT_NAMES[name] : `on${name[2].toUpperCase()}${name.slice(3)}`;
    }
    // custom elements keep their attribute names
    if (name.includes('-') && !el.name.includes('-') && !/^(data|aria)-/.test(name)) return camelCase(name);
    return name;
  }

  /** what a `class:name` directive tests: `{expr}`, the name when there is no value, one `{expr}` in quotes as that expression, any other text as a string */
  protected directiveTest(a: Attribute & { name: string }, name: string, rank = 3): string {
    // `&&` goes after the test (rank 3, `||` and below in parentheses); an object value needs none but for a comma (rank 0)
    if (a.kind === 'expression') return grouped(a.expression, this.within(a.expression, a.expressionLoc), rank);
    if (a.kind !== 'static' || a.value === null) return name;
    const parts = splitInterpolation(a.value);
    if (parts.length === 1 && parts[0].kind === 'expression') return grouped(parts[0].value, this.within(parts[0].value, a.expressionLocs?.[0]), rank);
    return a.value.includes('{') ? interpolate(this.marked(a.value, a.expressionLocs)) : singleQuote(a.value);
  }

  protected printClass(el: ElementNode, attrs: Attribute[], spreads: SpreadAttribute[] | null = null): string | null {
    const items: string[] = [];
    // the same, split into what `class=` gives and what the `class:` directives give
    const own: string[] = [];
    const directives: string[] = [];
    let statics = el.classes.join(' ');
    // an interpolated class='a {b}', which is a string already
    let text: string | null = null;
    for (const a of attrs) {
      if (!('name' in a)) continue;
      if (a.name === 'class') {
        let item: string | null = null;
        if (a.kind === 'expression') item = this.within(a.expression, a.expressionLoc);
        else if (a.value?.includes('{')) item = text = interpolate(this.marked(a.value, a.expressionLocs));
        else if (a.value) statics = statics ? `${statics} ${a.value}` : a.value;
        if (item !== null) {
          items.push(item);
          own.push(item);
        }
      } else if (a.name.startsWith('class:')) {
        const name = a.name.slice('class:'.length);
        const test = this.directiveTest(a, name);
        const directive = `${test} && ${singleQuote(name)}`;
        items.push(directive);
        directives.push(directive);
      }
    }
    if (spreads) {
      // what the element has of its own is used where no spread after it has a className
      const base = statics ? [singleQuote(statics), ...own] : own;
      const value = this.spreadValue(spreads, 'className', base.length > 1 ? `[${base.join(', ')}]` : (base[0] ?? null));
      return `className={${this.cx()}(${[value, ...directives].join(', ')})}`;
    }
    if (items.length === 0) {
      // `class=""` on a component is a prop it receives as '' (an element renders the same without it)
      const empty = el.component && attrs.some((a) => 'name' in a && a.name === 'class' && a.kind === 'static' && a.value === '');
      return statics ? `className=${quoteAttr(statics)}` : empty ? 'className=""' : null;
    }
    if (text !== null && items.length === 1 && !statics) return `className={${text}}`;
    // cx applies strings, arrays and objects as clsx does, like class={…} in the other targets
    if (statics) items.unshift(singleQuote(statics));
    return `className={${this.cx()}(${items.join(', ')})}`;
  }

  protected printStyle(el: ElementNode, attrs: Attribute[], spreads: SpreadAttribute[] | null = null): string | null {
    // what `style=` gives, and what the `style:` directives give, which win over it wherever they are written
    const declarations: string[] = [];
    const directives: string[] = [];
    const property = (name: string) => {
      if (name.startsWith('--')) return singleQuote(name);
      const camel = camelCase(name);
      return /^-/.test(name) ? singleQuote(camel) : camel;
    };
    const literal = (value: string) => (value.includes('{') ? interpolate(value) : singleQuote(value));
    let whole: string | null = null;
    let found = false;

    for (const a of attrs) {
      if (!('name' in a)) continue;
      if (a.name === 'style') {
        found = true;
        if (a.kind === 'expression') whole = this.within(a.expression, a.expressionLoc);
        else {
          for (const decl of splitDeclarations(this.marked(a.value ?? '', a.expressionLocs))) {
            const colon = decl.indexOf(':');
            if (colon === -1) continue;
            declarations.push(`${property(decl.slice(0, colon).trim())}: ${literal(decl.slice(colon + 1).trim())}`);
          }
        }
      } else if (a.name.startsWith('style:')) {
        found = true;
        const name = a.name.slice('style:'.length);
        if (name.includes('|')) this.fail(`The '|${name.split('|')[1]}' modifier of '${a.name}' is only supported by the svelte target`, a.loc.start);
        const value = a.kind === 'expression' ? this.within(a.expression, a.expressionLoc) : a.value === null ? camelCase(name) : literal(this.marked(a.value, a.expressionLocs));
        directives.push(`${property(name)}: ${value}`);
      }
    }
    if (!found) return null;
    if (spreads) {
      const base = whole ?? (declarations.length ? `{ ${declarations.join(', ')} }` : null);
      const value = this.spreadValue(spreads, 'style', base);
      return directives.length ? this.mergedStyle(value, directives) : `style={${value}}`;
    }
    if (whole !== null && directives.length === 0) return `style={${whole}}`;
    const entries = whole !== null ? [`...${whole}`, ...directives] : [...declarations, ...directives];
    return `style={{ ${entries.join(', ')} }}`;
  }

  /** the spreads after the element's own `class=` or `style=`, or all of them without one */
  protected spreadsAfterOwn(attrs: Attribute[], merged: 'class' | 'style'): SpreadAttribute[] {
    const ownAt = attrs.findIndex((a) => 'name' in a && a.name === merged);
    return attrs.filter((a, i): a is SpreadAttribute => a.kind === 'spread' && i > ownAt);
  }

  /**
   * The spreads a `class` or `style` needs to be merged with, which are those after the element's
   * own `class=` or `style=`: a spread before it is overridden, one after it overrides. With
   * `always` that is every element with such a spread; otherwise only one with a `class:` or
   * `style:` directive, whose result depends on the spread's value. A spread that can't be read
   * twice is an error then. `null` when nothing needs merging.
   */
  protected mergeSpreads(attrs: Attribute[], merged: 'class' | 'style', always = false): SpreadAttribute[] | null {
    const spreads = this.spreadsAfterOwn(attrs, merged);
    const directive = attrs.some((a) => 'name' in a && a.name.startsWith(`${merged}:`) && a.name !== 'class:list');
    if (!spreads.length || (!always && !directive)) return null;
    const unreadable = spreads.find((a) => !SPREAD_NAME.test(a.expression.trim()));
    if (!unreadable) return spreads;
    if (directive) {
      this.fail(`A spread next to '${merged}:' must be a name or a member chain, to read its '${merged}' from, in the '${this.target}' target. Spread a name: use @const attrs = … and {...attrs}`, unreadable.loc.start);
    }
    return null;
  }

  /**
   * The `key` of the last of `spreads` that has one of its own (even undefined, as in Svelte),
   * else `base`. The spread's text is read again, so it is not marked as a copy of the source.
   */
  protected spreadValue(spreads: SpreadAttribute[], key: string, base: string | null): string {
    const found = [...spreads].reverse().map((a) => `Object.getOwnPropertyDescriptor(${a.expression.trim()} ?? {}, '${key}')`);
    if (base !== null) return `(${found.join(' ?? ')} ?? { value: ${base} }).value`;
    return found.length === 1 ? `${found[0]}?.value` : `(${found.join(' ?? ')})?.value`;
  }

  /** `style` of a spread and the `style:` directives, which win over it */
  protected mergedStyle(value: string, directives: string[]): string {
    return `style={{ ...${value}, ${directives.join(', ')} }}`;
  }

  /**
   * `{@attach fn}` and `bind:this={x}` as one `ref`. A React 19 ref callback gets the element
   * and may return a cleanup, as an attachment does, so one attachment is the ref itself.
   * Several, or one next to bind:this, become a callback that runs each and cleans each up.
   */
  protected printRef(attrs: Attribute[]): { at: Attribute; code: string } | null {
    const attachments: string[] = [];
    let bound: string | null = null;
    let at: Attribute | null = null;
    for (const a of attrs) {
      if (a.kind === 'attach') attachments.push(this.within(a.expression, a.expressionLoc));
      else if ('name' in a && a.name === 'bind:this') {
        if (a.kind !== 'expression') this.fail("'bind:this' needs an {expression}", a.loc.start);
        bound = this.within(a.expression, a.expressionLoc);
      } else continue;
      at ??= a;
    }
    if (!at) return null;
    const own = attrs.find((a) => 'name' in a && a.name === 'ref');
    if (own) this.fail(`An element has one ref in the '${this.target}' target. Use 'ref', 'bind:this' or '{@attach}', not both`, own.loc.start);
    if (attachments.length === 0) return { at, code: `ref={${bound}}` };
    if (attachments.length === 1 && bound === null) return { at, code: `ref={${attachments[0]}}` };
    // bind:this takes a ref object or a callback ref; its expression is read once
    const set = (value: string) => `typeof $bound === 'function' ? $bound(${value}) : ($bound.current = ${value})`;
    const body = [
      ...(bound === null ? [] : [`const $bound = ${bound};`]),
      `const $cleanups = [${attachments.join(', ')}].map(($attach) => $attach($node));`,
      ...(bound === null ? [] : [`${set('$node')};`]),
      'return () => {',
      "for (const $cleanup of $cleanups) if (typeof $cleanup === 'function') $cleanup();",
      ...(bound === null ? [] : [`${set('null')};`]),
      '};',
    ];
    return { at, code: `ref={($node) => { ${body.join(' ')} }}` };
  }

  /**
   * The merged `class` or `style` is printed first, but one written after a spread stays after it,
   * where it overrides the spread's own, as in Svelte. Returns the attribute it is then printed at.
   */
  protected afterSpread(attrs: Attribute[], merged: 'class' | 'style'): Attribute | null {
    const own = (a: Attribute) => 'name' in a && (a.name === merged || a.name.startsWith(`${merged}:`));
    const last = [...attrs].reverse().find(own);
    return last && attrs.slice(0, attrs.indexOf(last)).some((a) => a.kind === 'spread') ? last : null;
  }

  /**
   * The `@ts-expect-error` and `@ts-ignore` comments in the group before an attribute, as written and marked as a
   * copy. The type checker reads them in the compiled copy `braceml check` makes, where they cover the next
   * line, so each is printed on a line of its own above the attribute, which is on a line of its own.
   */
  private directivesBefore(el: ElementNode, i: number): string[] {
    if (!el.syntax) return [];
    const from = i ? el.attributes[i - 1].loc.end : el.syntax.selectorEnd;
    const gap = /^(?:[\s(]|\/\/.*|\/\*[\s\S]*?\*\/)*/.exec(this.opts.source.slice(from))![0];
    const found: string[] = [];
    for (const comment of gap.matchAll(/\/\/.*|\/\*[\s\S]*?\*\//g)) {
      if (!/^\/[/*][/*]*\s*@ts-(expect-error|ignore)/.test(comment[0])) continue;
      if (comment[0].includes('\n')) this.fail("A @ts-expect-error or @ts-ignore comment can't be on more than one line", from + comment.index);
      const at = from + comment.index;
      found.push(this.copy(comment[0].trimEnd(), at, at + comment[0].length));
    }
    return found;
  }

  protected printAttributes(el: ElementNode, key: string | null, html: string | null, depth = 0): string {
    const parts: string[] = [];
    /** the directive printed above the part at an index of `parts` */
    const directives = new Map<number, string[]>();
    const attrs = el.attributes;
    const ref = this.printRef(attrs);
    const hasKey = attrs.some((a) => 'name' in a && a.name === 'key');
    if (key !== null && !hasKey) parts.push(`key={${key}}`);
    if (el.id !== null) parts.push(`id=${quoteAttr(el.id)}`);

    // merged with a spread's, the class and the style are printed after the last spread
    const classSpreads = this.mergeSpreads(attrs, 'class');
    const styleSpreads = this.mergeSpreads(attrs, 'style');
    const lastSpread = [...attrs].reverse().find((a) => a.kind === 'spread');
    const className = this.printClass(el, attrs, classSpreads);
    const classAt = classSpreads ? null : this.afterSpread(attrs, 'class');
    if (className && !classAt && !classSpreads) parts.push(className);
    const style = this.printStyle(el, attrs, styleSpreads);
    const styleAt = styleSpreads ? null : this.afterSpread(attrs, 'style');
    if (style && !styleAt && !styleSpreads) parts.push(style);

    for (const [i, a] of attrs.entries()) {
      const above = this.directivesBefore(el, i);
      const isTag = el.name === DYNAMIC_TAG && a.kind !== 'spread' && a.kind !== 'attach' && a.name === 'this';
      if (above.length) {
        // these are printed at another place, or not at all, so the comment would cover other code
        const name = a.kind === 'spread' || a.kind === 'attach' ? null : a.name;
        if (a.kind === 'attach' || isTag || (name !== null && /^(class|style)(:|$)|^bind:this$/.test(name))) {
          this.fail(`A @ts-expect-error or @ts-ignore comment can't be above '${name ?? '{@attach}'}' in the '${this.target}' target: it is printed somewhere else`, a.loc.start);
        }
        directives.set(parts.length, above);
      }
      if (className && a === classAt) parts.push(className);
      if (style && a === styleAt) parts.push(style);
      if (isTag) continue;
      if (a.kind === 'spread') {
        parts.push(`{...${this.within(a.expression, a.expressionLoc)}}`);
        if (a === lastSpread && className && classSpreads) parts.push(className);
        if (a === lastSpread && style && styleSpreads) parts.push(style);
        continue;
      }
      // attachments and bind:this make one ref, printed where the first of them is
      if (a === ref?.at) parts.push(ref.code);
      if (a.kind === 'attach') continue;
      if (a.name === 'class' || a.name.startsWith('class:')) continue;
      if (a.name === 'style' || a.name.startsWith('style:')) continue;
      if (a.name === 'bind:this') {
        continue;
      }
      const name = this.attributeName(el, a);
      if (!/^[A-Za-z_$][\w$-]*$/.test(name)) {
        this.fail(`'${name}' is not a valid attribute in the '${this.target}' target`, a.loc.start);
      }
      if (a.kind === 'expression') parts.push(`${name}={${this.within(a.expression, a.expressionLoc)}}`);
      else if (a.value === null) parts.push(name);
      else if (a.value.includes('{')) parts.push(`${name}={${interpolate(this.marked(a.value, a.expressionLocs))}}`);
      else parts.push(`${name}=${quoteAttr(a.value)}`);
    }
    if (html !== null) parts.push(`dangerouslySetInnerHTML={{ __html: ${html} }}`);
    this.directed = directives.size > 0;
    if (directives.size) {
      // one attribute on each line: a comment covers the line below it
      const inner = this.pad(depth + 1);
      return parts.map((part, at) => `\n${inner}${(directives.get(at) ?? []).map((d) => `${d}\n${inner}`).join('')}${part}`).join('');
    }
    return parts.length ? ' ' + parts.join(' ') : '';
  }

  /**
   * `svelte:element this={tag}`: JSX needs a capitalized name for a dynamic tag, so the element is
   * printed with the parameter of an arrow function that is called with the tag.
   */
  private printDynamicElement(el: ElementNode, depth: number, key: string | null): string[] {
    const at = el.attributes.find((a) => a.kind !== 'spread' && a.kind !== 'attach' && a.name === 'this');
    if (!at || at.kind !== 'expression') this.fail("'svelte:element' needs this={tag}", el.loc.start);
    const pad = this.pad(depth);
    // `this` stays in the attributes, so each comment before an attribute is still found at the attribute's own place; it is not printed
    const rest: ElementNode = { ...el, name: DYNAMIC_TAG };
    return [`${pad}(($Tag) => (`, ...this.printElement(rest, depth + 1, key), `${pad}))(${this.within(at.expression, at.expressionLoc)})`];
  }

  protected printElement(el: ElementNode, depth: number, key: string | null = null): string[] {
    const pad = this.pad(depth);
    if (el.name === 'svelte:element') return this.printDynamicElement(el, depth, key);
    if (el.name.includes(':')) this.fail(`<${el.name}> is not supported by the '${this.target}' target`, el.loc.start);
    const scoped = this.printWithConsts(el, depth, (inner, at) => this.printElement(inner, at, key));
    if (scoped) return scoped;

    let children = el.children ?? [];
    // a component named like a void element, such as `Input`, is still a component
    const isVoid = !el.component && VOID_ELEMENTS.has(el.name.toLowerCase());

    // snippets inside a component become props
    const snippets = el.component ? children.filter((n): n is SnippetBlock => n.type === 'Snippet') : [];
    if (snippets.length) children = children.filter((n) => n.type !== 'Snippet');

    let html: string | null = null;
    const only = children.filter((n) => n.type !== 'Comment');
    // a void element has no content, so its `@html` is left a child, which is the error below
    if (!el.component && !isVoid && only.length === 1 && only[0].type === 'Special' && only[0].kind === 'html') {
      html = this.within(only[0].expression, only[0].expressionLoc);
      children = [];
    }

    const types = el.typeArguments ? this.within(el.typeArguments, el.loc) : '';
    const open = `<${el.name}${types}${this.printAttributes(el, key, html, depth)}`;
    // with a directive in the head the text child goes on a line of its own, below the last attribute, where it is not covered
    const directed = this.directed;
    const props = snippets.flatMap((s) => {
      const [name, params, generics] = this.markedSnippet(s);
      return this.printArrow(`${name}={${generics}`, params, s.children, depth + 1, '}');
    });

    if (children.length === 0) {
      if (props.length) return [`${pad}${open}`, ...props, `${pad}/>`];
      if (el.component || el.name === DYNAMIC_TAG || isVoid || html !== null) return [`${pad}${open} />`];
      return [`${pad}${open}></${el.name}>`];
    }

    if (isVoid) this.fail(voidChildrenError(el.name), el.loc.start);

    const preserve = this.inPre > 0 || /^(pre|textarea)$/i.test(el.name);
    if (preserve) this.inPre++;
    const lines = this.printSiblings(children, depth + 1);
    if (preserve) this.inPre--;
    if (props.length) return [`${pad}${open}`, ...props, `${pad}>`, ...lines, `${pad}</${el.name}>`];
    // where line breaks are content, as in astro, nothing may come between the children
    if (preserve && !this.joinsLines) return [`${pad}${open}>${lines.join('')}</${el.name}>`];

    if (!directed && children.length === 1 && children[0].type === 'Text' && (preserve || !children[0].value.includes('\n'))) {
      const text = children[0] as TextNode;
      if (text.raw) return [`${pad}${open}>${this.printRaw(text.value)}</${el.name}>`];
      const value = this.marked(text.value, text.expressionLocs);
      if (preserve && keepsLineBreaks(text.value)) return [`${pad}${open}>{${interpolate(value)}}</${el.name}>`];
      return [`${pad}${open}>${preserve && spellsLineBreaks(text.value) ? spellLineBreaks(value) : value}</${el.name}>`];
    }
    return [`${pad}${open}>`, ...lines, `${pad}</${el.name}>`];
  }
}
