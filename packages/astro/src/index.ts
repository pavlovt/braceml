import { commentText, doctype, extractLineOffsets, parse, quoteAttr, singleQuote, splitList, splitSnippetSignature, TYPE_ARGUMENTS_ERROR, walk } from '@braceml/core';
import type { Attribute, ElementNode, LineOffsets, MarkdownConverter, Node, SpecialTag, Template } from '@braceml/core';
import { interpolate, JsxPrinter } from '@braceml/react/compiler';
import type { JsxPrinterOptions } from '@braceml/react/compiler';
import type { BraceMLAstroOptions } from './vite.js';

export type { BraceMLAstroOptions };

type SpreadAttribute = Extract<Attribute, { kind: 'spread' }>;

export interface CompileAstroOptions {
  filename?: string;
  /** indentation unit, default two spaces */
  indent?: string;
  /** accept any lower-case tag name (default false) */
  allowUnknownTags?: boolean;
  /** reads `md` texts as full Markdown: `markdown()` from `@braceml/markdown` */
  markdown?: MarkdownConverter;
}

/**
 * The Astro integration: compiles `<template lang="braceml">` in .astro files before Astro's
 * compiler sees them.
 *
 * ```js
 * // astro.config.mjs
 * import { defineConfig } from 'astro/config';
 * import braceml from '@braceml/astro';
 * export default defineConfig({ integrations: [braceml()] });
 * ```
 */
export default function braceml(options: BraceMLAstroOptions = {}) {
  return {
    name: '@braceml/astro',
    hooks: {
      // The plugin reads files, so it is loaded here and not at the top: compileAstro can then be
      // imported in a browser, where there is no node:path.
      'astro:config:setup': async ({ updateConfig }: { updateConfig: (config: { vite: { plugins: unknown[] } }) => void }) => {
        const { braceml: vitePlugin } = await import('./vite.js');
        updateConfig({ vite: { plugins: [vitePlugin(options)] } });
      },
    },
  };
}

/** Compiles BraceML to the markup of an `.astro` component, the part after the frontmatter. */
export function compileAstro(source: string, options: CompileAstroOptions = {}): string {
  const ast = parse(source, { filename: options.filename, allowUnknownTags: options.allowUnknownTags, markdown: options.markdown });
  return printAstro(ast, { source, filename: options.filename, indent: options.indent }).code;
}

/** Prints an AST as Astro markup; with `track`, also the source offset of each line. */
export function printAstro(ast: Template, options: JsxPrinterOptions): LineOffsets {
  const printer = new AstroPrinter(ast, options);
  const code = printer.printRoot(ast.children) + '\n';
  return options.track ? extractLineOffsets(code) : { code, offsets: [] };
}

/** Astro's own attributes, which pass through: `client:load`, `set:html`, `is:raw`, `transition:name`… */
const ASTRO_ATTRIBUTE = /^(client|server|set|is|transition):|^(define:vars|class:list|slot)$/;

/** Svelte directives with no Astro equivalent, and what to write instead */
const UNSUPPORTED: Record<string, string> = {
  bind: 'Astro markup is rendered on the server only. Use an island for two-way binding',
  use: 'Astro markup is rendered on the server only. Use a <script> or an island',
  on: 'Astro markup is rendered on the server only. Use a <script> or an island',
  in: 'Use transition:name for view transitions',
  out: 'Use transition:name for view transitions',
  animate: 'Use transition:name for view transitions',
  let: 'Pass a function as a slot',
};

const NAME = 'astro';

const isClassList = (a: Attribute): a is Attribute & { name: string } => 'name' in a && a.name === 'class:list';

/** the lines of an expression as a JSX child */
function braced(lines: string[], pad: string): string[] {
  return [`${pad}{${lines[0].slice(pad.length)}`, ...lines.slice(1, -1), `${lines[lines.length - 1]}}`];
}

/**
 * Astro markup is JSX-like, so this is the react printer with Astro's attributes, slots and
 * directives, no keys, and `await` as an async expression, which Astro awaits.
 */
class AstroPrinter extends JsxPrinter {
  protected override readonly joinsLines = false;

  // Astro keeps the whitespace of its markup, so inside pre and textarea there is no
  // indentation, no `{' '}` for a text's spaces, and no per-line mark for the source map
  protected override pad(depth: number): string {
    return this.inPre ? '' : super.pad(depth);
  }

  protected override printText(value: string): string {
    return this.inPre ? value : super.printText(value);
  }

  protected override mark(lines: string[], node: Node): string[] {
    return this.inPre ? lines : super.mark(lines, node);
  }

  protected override get propsHint(): string {
    return 'Read them from Astro.props in the frontmatter';
  }

  /** Astro reads the content of `script` and `style` as it is */
  protected printRaw(value: string): string {
    return value;
  }

  protected override readonly target = NAME;
  protected override readonly keyed = false;
  /**
   * The names of the snippets declared in each scope being printed, outermost first: `@render` of one of them
   * calls the function, and of any other name renders a slot. A component's own snippets are its slots, not these.
   */
  private readonly scopes: Set<string>[] = [];

  constructor(ast: Template, options: JsxPrinterOptions) {
    super(options);
    walk(ast, (node) => {
      if (node.type !== 'Snippet') return;
      const { name, generics } = splitSnippetSignature(node.signature);
      // Astro's compiler reads `<T,>` in markup as a tag
      if (generics !== null) this.fail(`A generic snippet is not supported by the '${NAME}' target. Remove '<…>' from '${name}'`, node.loc.start);
    });
  }

  protected override printStatements(nodes: Node[], depth: number, key: string | null): string[] {
    this.scopes.push(new Set(nodes.flatMap((n) => (n.type === 'Snippet' ? [splitSnippetSignature(n.signature).name] : []))));
    try {
      return super.printStatements(nodes, depth, key);
    } finally {
      this.scopes.pop();
    }
  }

  /** the whole template: markup, with declarations in an expression around the rest */
  printRoot(nodes: Node[]): string {
    return this.printSiblings(nodes, 0).join('\n');
  }

  protected override printNodeLines(node: Node, depth: number): string[] {
    const pad = this.pad(depth);
    switch (node.type) {
      case 'Doctype':
        return [pad + doctype(node.value)];
      case 'Comment':
        return [`${pad}<!-- ${commentText(node.value)} -->`];
      case 'Key':
        return this.fail(`'key' block is not supported by the '${NAME}' target. Astro renders once, on the server`, node.loc.start);
      case 'Await':
        return braced(this.printAwait(node, depth), pad);
      case 'Element':
        return node.name === 'svelte:element' ? braced(this.printElement(node, depth), pad) : super.printNodeLines(node, depth);
      default:
        return super.printNodeLines(node, depth);
    }
  }

  /** an `await` as an async expression: bare, for a place that takes an expression; a child needs braces */
  private printAwait(node: Extract<Node, { type: 'Await' }>, depth: number): string[] {
    const pad = this.pad(depth);
    // Astro awaits a promise in an expression; like html render functions, the pending branch isn't shown
    const marked = this.within(node.expression, node.expressionLoc);
    const expression = this.awaitOperand(node.expression, marked);
    const value = node.thenValue !== null ? this.within(node.thenValue, node.thenValueLoc) : '$value';
    const error = node.catchError !== null ? this.within(node.catchError, node.catchErrorLoc) : '$error';
    const then = node.then ? this.printValue(node.then, depth + 3) : [`${this.pad(depth + 3)}null`];
    const body = [
      `${pad}(async () => {`,
      `${this.pad(depth + 1)}try {`,
      `${this.pad(depth + 2)}const ${value} = await ${expression};`,
      `${this.pad(depth + 2)}return (`,
      ...then,
      `${this.pad(depth + 2)});`,
    ];
    if (node.catch) {
      body.push(`${this.pad(depth + 1)}} catch (${error}) {`, `${this.pad(depth + 2)}return (`, ...this.printValue(node.catch, depth + 3), `${this.pad(depth + 2)});`);
    } else {
      body.push(`${this.pad(depth + 1)}} finally {`);
    }
    body.push(`${this.pad(depth + 1)}}`, `${pad}})()`);
    return body;
  }

  protected override printExpression(nodes: Node[], depth: number): string[] {
    if (nodes.length === 1 && nodes[0].type === 'Await') return this.mark(this.printAwait(nodes[0], depth), nodes[0]);
    return super.printExpression(nodes, depth);
  }

  protected override renderExpression(node: SpecialTag): string {
    const call = /^([A-Za-z_$][\w$]*)\s*(\?\.)?\s*\(([\s\S]*)\)$/.exec(node.expression.trim());
    if (!call || this.scopes.some((names) => names.has(call[1]))) return this.within(node.expression, node.expressionLoc);
    const [, name, , list] = call;
    // the arguments follow the name, so a name that is also an argument is not taken for it
    const { expressionLoc } = node;
    const args = splitList(list).map(this.cursor(expressionLoc && { start: expressionLoc.start + node.expression.indexOf('(') + 1, end: expressionLoc.end }));
    const slot = name === 'children' ? 'default' : name;
    if (args.length) return `<Fragment set:html={Astro.slots.render(${singleQuote(slot)}, [${args.join(', ')}])} />`;
    return slot === 'default' ? '<slot />' : `<slot name=${quoteAttr(slot)} />`;
  }

  protected override printSpecial(node: SpecialTag): string {
    switch (node.kind) {
      case 'render': {
        const printed = this.renderExpression(node);
        return printed.startsWith('<') ? printed : `{${printed}}`;
      }
      case 'html':
        return `<Fragment set:html={${this.within(node.expression, node.expressionLoc)}} />`;
      case 'debug':
        return this.fail(`'@debug' is not supported by the '${NAME}' target`, node.loc.start);
      default:
        return super.printSpecial(node);
    }
  }

  protected override printElement(el: ElementNode, depth: number, key: string | null = null): string[] {
    if (el.typeArguments) this.fail(TYPE_ARGUMENTS_ERROR, el.loc.start);
    if (el.name === 'svelte:element') return this.printDynamic(el, depth);
    if (!el.component) return super.printElement(el, depth, key);
    const scoped = this.printWithConsts(el, depth, (inner, at) => this.printElement(inner, at, key));
    if (scoped) return scoped;
    // snippets passed to a component become slots, `children` the default one. A snippet with
    // parameters is a function in <template slot>, which Astro.slots.render calls with its
    // arguments; one without is plain content in <Fragment slot>, which <slot> renders
    const snippets = (el.children ?? []).filter((n) => n.type === 'Snippet');
    if (!snippets.length) return super.printElement(el, depth, key);
    const pad = this.pad(depth);
    const inner = this.pad(depth + 1);
    const rest = (el.children ?? []).filter((n) => n.type !== 'Snippet');
    const slots = snippets.flatMap((s) => {
      const { name, params: list } = splitSnippetSignature(s.signature);
      const copy = this.cursor(s.signatureLoc);
      copy(name);
      const params = copy(list);
      if (!params) {
        if (name === 'children') return this.printSiblings(s.children, depth + 1);
        return [`${inner}<Fragment slot=${quoteAttr(name)}>`, ...this.printSiblings(s.children, depth + 2), `${inner}</Fragment>`];
      }
      if (name === 'children') return this.printArrow('{', params, s.children, depth + 1, '}');
      return [`${inner}<template slot=${quoteAttr(name)}>`, ...this.printArrow('{', params, s.children, depth + 2, '}'), `${inner}</template>`];
    });
    const open = `<${el.name}${this.printAttributes(el, null, null)}>`;
    return [`${pad}${open}`, ...this.printSiblings(rest, depth + 1), ...slots, `${pad}</${el.name}>`];
  }

  /** `svelte:element this={tag}` as a dynamic tag, which Astro needs in an upper-case variable; bare, like `await` */
  private printDynamic(el: ElementNode, depth: number): string[] {
    const pad = this.pad(depth);
    const tag = el.attributes.find((a) => 'name' in a && a.name === 'this');
    if (!tag || tag.kind !== 'expression') return this.fail("'svelte:element' needs this={tag}", el.loc.start);
    const inner: ElementNode = { ...el, name: 'Tag$', attributes: el.attributes.filter((a) => a !== tag) };
    return [
      `${pad}(() => {`,
      `${this.pad(depth + 1)}const Tag$ = ${this.within(tag.expression, tag.expressionLoc)};`,
      `${this.pad(depth + 1)}return (`,
      ...super.printElement(inner, depth + 2),
      `${this.pad(depth + 1)});`,
      `${pad}})()`,
    ];
  }

  /**
   * Astro keeps the first of two attributes with one name, so a spread's `class` and `style` are taken out of
   * the spread and the element's own is printed once, merged with them where Svelte lets the spread win.
   * A component takes the last of two props, as Svelte does, and is printed as it is written, except that its
   * `class:` directives are merged with the class of a spread.
   */
  protected override printAttributes(el: ElementNode, _key: string | null, html: string | null): string {
    const parts: string[] = [];
    const attrs = el.attributes;
    if (el.id !== null) parts.push(`id=${quoteAttr(el.id)}`);
    const spreading = !el.component && attrs.some((a) => a.kind === 'spread');
    // Astro makes a component's `class:list` its `class`, which replaces the one a spread brings: with a `class:`
    // directive the spread's class is a part of the list, as in the react target
    const classSpreads = spreading ? this.mergeSpreads(attrs, 'class', true) : el.component ? this.mergeSpreads(attrs, 'class') : null;
    const styleSpreads = spreading ? this.mergeSpreads(attrs, 'style', true) : null;
    const classes = this.printClassList(el, classSpreads);
    const style = this.printStyle(el, attrs, styleSpreads);
    // a spread whose key is read with an expression that can't be read twice is left as it is
    const stripped = [
      ...(classes && spreading && (classSpreads || !this.spreadsAfterOwn(attrs, 'class').length) ? ['class'] : []),
      ...(style && spreading && (styleSpreads || !this.spreadsAfterOwn(attrs, 'style').length) ? ['style'] : []),
    ];
    const lastSpread = [...attrs].reverse().find((a) => a.kind === 'spread');
    const classAt = classSpreads ? null : this.afterSpread(attrs, 'class');
    if (classes && !classAt && !classSpreads) parts.push(classes);
    const styleAt = styleSpreads ? null : this.afterSpread(attrs, 'style');
    if (style && !styleAt && !styleSpreads) parts.push(style);

    for (const a of attrs) {
      if (classes && a === classAt) parts.push(classes);
      if (style && a === styleAt) parts.push(style);
      if (a.kind === 'spread') {
        const spread = this.within(a.expression, a.expressionLoc);
        parts.push(stripped.length ? `{...{ ...${spread}, ${stripped.map((key) => `${key}: undefined`).join(', ')} }}` : `{...${spread}}`);
        if (a === lastSpread && classes && classSpreads) parts.push(classes);
        if (a === lastSpread && style && styleSpreads) parts.push(style);
        continue;
      }
      if (a.kind === 'attach') {
        this.fail(`'{@attach}' is not supported by the '${NAME}' target. Astro markup is rendered on the server only. Use a <script> or an island`, a.loc.start);
      }
      if (a === this.folded || ((a.name === 'class' || a.name.startsWith('class:')) && a.name !== 'class:list')) continue;
      if (a.name === 'style' || a.name.startsWith('style:')) continue;
      parts.push(this.printAttribute(el, a));
    }
    if (html !== null) parts.push(`set:html={${html}}`);
    return parts.length ? ' ' + parts.join(' ') : '';
  }

  /** `class:list` is Astro's own attribute, which merges with `class` wherever it is: not a `class:` directive that stays after a spread */
  protected override afterSpread(attrs: Attribute[], merged: 'class' | 'style'): Attribute | null {
    return super.afterSpread(merged === 'class' ? attrs.filter((a) => !isClassList(a)) : attrs, merged);
  }

  /** the directives win over a style that is a string, which is joined with theirs, or an object, which they are added to */
  protected override mergedStyle(value: string, directives: string[]): string {
    const kebab = "$k.startsWith('--') ? $k : $k.replace(/[A-Z]/g, ($c) => '-' + $c.toLowerCase())";
    const body = `$s && typeof $s === 'object' ? { ...$s, ...Object.fromEntries($e) } : [$s && $s.replace(/;\\s*$/, ''), ...$e.map(([$k, $v]) => \`\${${kebab}}: \${$v}\`)].filter(Boolean).join('; ')`;
    const entries = `Object.entries({ ${directives.join(', ')} }).filter(([, $v]) => $v != null && $v !== false && $v !== '')`;
    return `style={(($s, $e) => ${body})(${value}, ${entries})}`;
  }

  private printAttribute(el: ElementNode, a: Extract<Attribute, { name: string }>): string {
    const { name } = a;
    const colon = name.indexOf(':');
    if (!ASTRO_ATTRIBUTE.test(name)) {
      if (colon !== -1 && Object.hasOwn(UNSUPPORTED, name.slice(0, colon))) {
        this.fail(`'${name}' is not supported by the '${NAME}' target. ${UNSUPPORTED[name.slice(0, colon)]}`, a.loc.start);
      }
      if (name === 'ref') this.fail(`'ref' is not supported by the '${NAME}' target. Astro markup is rendered on the server only`, a.loc.start);
      // an island gets its event props; an element is never hydrated
      if (/^on[a-z]+$/i.test(name) && a.kind === 'expression' && !el.component) {
        this.fail(`'${name}={…}' is not supported by the '${NAME}' target. Astro markup is rendered on the server only. Use a <script> or an island`, a.loc.start);
      }
    }
    if (a.kind === 'expression') return `${name}={${this.within(a.expression, a.expressionLoc)}}`;
    if (a.value === null) return name;
    if (a.value.includes('{')) return `${name}={${interpolate(this.marked(a.value, a.expressionLocs))}}`;
    return `${name}=${quoteAttr(a.value)}`;
  }

  /** the `class:list` written on the element when `printClassList` made it a part of its own, which is not printed again */
  private folded: Attribute | null = null;

  /**
   * selector classes, `class` and `class:name` as `class`, or as `class:list` when any is an expression. A `class:list`
   * written on the element is a part of that list, or Astro would get two.
   */
  private printClassList(el: ElementNode, spreads: SpreadAttribute[] | null): string | null {
    this.folded = null;
    const items: string[] = [];
    const entries: string[] = [];
    const written = el.attributes.find((a): a is Attribute & { name: string } => isClassList(a) && (a.kind === 'expression' || (a.kind === 'static' && a.value !== null)));
    const list = () => {
      this.folded = written ?? null;
      return written ? [this.directiveTest(written, 'list', 0)] : [];
    };
    let statics = el.classes.join(' ');
    for (const a of el.attributes) {
      if (!('name' in a)) continue;
      if (a.name === 'class') {
        if (a.kind === 'expression') items.push(this.within(a.expression, a.expressionLoc));
        else if (a.value?.includes('{')) items.push(interpolate(this.marked(a.value, a.expressionLocs)));
        else if (a.value) statics = statics ? `${statics} ${a.value}` : a.value;
      } else if (a.name.startsWith('class:') && a.name !== 'class:list') {
        const name = a.name.slice('class:'.length);
        entries.push(`${/^[A-Za-z_$][\w$]*$/.test(name) ? name : singleQuote(name)}: ${this.directiveTest(a, name, 0)}`);
      }
    }
    if (spreads) {
      // the element's own class is used where no spread after it has one
      const own = statics ? [singleQuote(statics), ...items] : items;
      if (!own.length && !entries.length && !written) return null;
      const value = this.spreadValue(spreads, 'class', own.length > 1 ? `[${own.join(', ')}]` : (own[0] ?? null));
      return `class:list={[${[value, ...(entries.length ? [`{ ${entries.join(', ')} }`] : []), ...list()].join(', ')}]}`;
    }
    if (!items.length && !entries.length) {
      // `class=""` on a component is a prop it receives as '' (an element renders the same without it)
      const empty = el.component && el.attributes.some((a) => 'name' in a && a.name === 'class' && a.kind === 'static' && a.value === '');
      return statics ? `class=${quoteAttr(statics)}` : empty ? 'class=""' : null;
    }
    if (statics) items.unshift(singleQuote(statics));
    if (entries.length) items.push(`{ ${entries.join(', ')} }`);
    items.push(...list());
    return `class:list={[${items.join(', ')}]}`;
  }
}
