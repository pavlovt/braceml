import { constRune, formatTemplates } from '@braceml/core';
import { parse } from 'svelte/compiler';
import { collapseAscii, elementLines, losesWhitespace, normalizeExpression, sortBetween, textLine, trimAscii, trimEndAscii, trimStartAscii, UnsupportedError } from './shared.js';

export { UnsupportedError };

export interface SvelteConvertOptions {
  indent?: string;
  printWidth?: number;
}

type N = any;

const PRESERVE = new Set(['pre', 'textarea', 'script', 'style']);

/**
 * Converts the markup of a .svelte file to a `<template lang="braceml">` block and leaves the
 * `<script>` and `<style>` blocks as they are. Returns null when the file has no markup or is
 * already BraceML, and throws `UnsupportedError` for what it can't convert. The caller should
 * compile the result back and compare it with `sameSvelteMarkup`.
 */
export function svelteToBraceml(source: string, options: SvelteConvertOptions = {}): string | null {
  // Svelte's parser can't read a BraceML block, so a file that has one is skipped before it is parsed
  if (/<template\b[^>]*\blang=["']braceml["']/.test(source)) return null;
  const ast: N = parse(source, { modern: true });
  const nodes: N[] = ast.fragment.nodes;
  const content = nodes.filter((n) => !(n.type === 'Text' && !n.data.trim()));
  const blocks: N[] = [ast.instance, ast.module, ast.css].filter(Boolean);
  // a comment before the first block, or after the last, stays where it is, as `<!-- @component -->` does
  const firstMarkup = content.find((n) => n.type !== 'Comment');
  const lastMarkup = content.filter((n) => n.type !== 'Comment').pop();
  if (firstMarkup) {
    while (content[0].type === 'Comment' && blocks.some((b) => b.start > content[0].start && b.start < firstMarkup.start)) content.shift();
    while (content.at(-1).type === 'Comment' && blocks.some((b) => b.start > lastMarkup.end && b.start < content.at(-1).start)) content.pop();
  }
  if (content.length === 0) return null;
  if (content.some((n) => n.type === 'RegularElement' && n.name === 'template' && attributeValue(n, 'lang') === 'braceml')) return null;

  const first = content[0];
  const last = content[content.length - 1];
  // `<svelte:options>` is not part of the markup that is compared: above or below it, it stays as it is, in the text around the template
  if (ast.options && ast.options.start > first.start && ast.options.start < last.end) {
    throw new UnsupportedError("'<svelte:options>' between the markup is not supported; move it above the markup by hand", ast.options.start);
  }
  for (const block of blocks) {
    if (block.start > first.start && block.start < last.end) {
      throw new UnsupportedError('A <script> or <style> block between the markup is not supported', block.start);
    }
  }

  const lines = new Converter(source).nodes(nodes.slice(nodes.indexOf(first), nodes.indexOf(last) + 1), true, true);
  const template = `<template lang="braceml">\n${lines.map((l) => (l ? `  ${l}` : l)).join('\n')}\n</template>`;
  const before = source.slice(0, first.start).trimEnd();
  const after = source.slice(last.end).trimStart();
  const file = `${[before, template, after].filter(Boolean).join('\n\n').trimEnd()}\n`;
  return formatTemplates(file, 'svelte', { indent: options.indent, printWidth: options.printWidth });
}

function attributeValue(el: N, name: string): string | null {
  const a = el.attributes.find((x: N) => x.type === 'Attribute' && x.name === name);
  return a && Array.isArray(a.value) && a.value.length === 1 && a.value[0].type === 'Text' ? a.value[0].data : null;
}

class Converter {
  /** the lines of elements that have no body, which a text on the same line would become the body of */
  private readonly bodyless = new WeakSet<string[]>();

  constructor(private readonly src: string) {}

  private slice(node: { start: number; end: number }): string {
    return this.src.slice(node.start, node.end);
  }

  /**
   * A special tag runs to the end of the line, so an expression that Svelte wrote over several
   * lines is joined into one. A line comment, a line break inside a template literal and a line
   * break between two statements would change, so those fail.
   */
  private oneLine(node: { start: number; end: number }): string {
    const text = this.slice(node);
    let out = '';
    for (let i = 0; i < text.length; i++) {
      const c = text[i];
      if (c === '"' || c === "'" || c === '`') {
        let j = i + 1;
        while (j < text.length && text[j] !== c) j += text[j] === String.fromCharCode(92) ? 2 : 1;
        const literal = text.slice(i, j + 1);
        if (literal.includes(String.fromCharCode(10))) this.fail('A string over several lines in a special tag is not supported', node);
        out += literal;
        i = j;
      } else if (c === '/' && text[i + 1] === '/') {
        this.fail('A line comment in a special tag is not supported', node);
      } else if (c === String.fromCharCode(10) || c === String.fromCharCode(13) || c === String.fromCharCode(9)) {
        out = out.trimEnd() + ' ';
        while (/\s/.test(text[i + 1] ?? 'x')) i++;
      } else {
        out += c;
      }
    }
    if (normalizeExpression(text).includes('\n')) this.fail('An expression over several lines where a line break separates statements is not supported', node);
    return out.trim();
  }

  /** inside `pre` or `textarea`, where whitespace is content in every nested element */
  private preserve = false;

  /** inside an element that BraceML prints on one line, where a line break between two nodes is a space */
  private inline = false;

  private fail(message: string, node: { start: number }): never {
    throw new UnsupportedError(message, node.start);
  }

  nodes(list: N[], atStart: boolean, atEnd: boolean, preserve = false): string[] {
    return this.groups(list, atStart, atEnd, preserve).flat();
  }

  /** The lines for each node in a list of siblings. `atStart` and `atEnd` say that the list begins or ends its parent. */
  private groups(list: N[], atStart: boolean, atEnd: boolean, preserve = false): string[][] {
    const out: string[][] = [];
    let run: { raw: string; parts: string[] } | null = null;
    const flush = (end: boolean): void => {
      if (!run) return;
      const text = textLine(run.parts, out.length === 0 && atStart, end && atEnd, run.raw, this.inline);
      if (text) out.push([text]);
      run = null;
    };
    for (const node of list) {
      if (node.type === 'Text' || node.type === 'ExpressionTag') {
        if ((preserve || this.preserve) && node.type === 'Text' && losesWhitespace(node.data)) this.fail('Text inside <pre> or <textarea> keeps its whitespace and is not converted', node);
        run ??= { raw: '', parts: [] };
        if (node.type === 'Text') {
          run.raw += node.data;
          run.parts.push(this.escapeText(node.raw));
        } else {
          run.raw += '{}';
          run.parts.push(this.escapeExpression(this.slice(node)));
        }
        continue;
      }
      flush(false);
      out.push(this.node(node));
    }
    flush(true);
    return out;
  }

  private escapeText(raw: string): string {
    return raw.replace(/\\/g, '\\\\');
  }

  /** `{expr}` is copied as written; inside the braces BraceML reads `\\` as one backslash, as outside. */
  private escapeExpression(tag: string): string {
    return tag.replace(/\\/g, '\\\\');
  }

  private node(node: N): string[] {
    switch (node.type) {
      case 'Comment':
        if (node.data.includes('*/')) this.fail("A comment that contains '*/' is not supported", node);
        return [`/*${node.data}*/`];
      case 'IfBlock':
        return this.ifBlock(node);
      case 'EachBlock':
        return this.eachBlock(node);
      case 'AwaitBlock':
        return this.awaitBlock(node);
      case 'KeyBlock':
        return this.block(`key ${this.slice(node.expression)}`, node.fragment);
      case 'SnippetBlock':
        return this.block(`snippet ${this.snippetHeader(node)}`, node.body);
      case 'RenderTag':
        return [`@render ${this.oneLine(node.expression)}`];
      case 'HtmlTag':
        return [`@html ${this.oneLine(node.expression)}`];
      case 'ConstTag':
        return [`@const ${this.oneLine(node.declaration).replace(/^const\s+/, '')}`];
      case 'DebugTag':
        return [`@debug ${node.identifiers.map((i: N) => this.slice(i)).join(', ')}`];
      default:
        if (node.fragment && node.attributes) return this.element(node);
        if (node.type === 'DeclarationTag') return this.declarationTag(node);
        return this.fail(`'${node.type}' is not supported`, node);
    }
  }

  /** `{const x = $derived(…)}` is an `@const`; `{let …}`, and `{const …}` without a rune, which is computed once, are not */
  private declarationTag(node: N): string[] {
    const declaration = this.oneLine(node.declaration).replace(/^const\s+/, '');
    if (node.declaration.kind === 'let') {
      return this.fail("'{let …}' declarations in markup are not supported: '@const' can't be reassigned. Declare it in <script>", node);
    }
    if (!constRune(declaration)) {
      return this.fail("'{const x = …}' without $derived is computed once, which BraceML can't write. Write '{const x = $derived(…)}', which follows its inputs, and migrate again", node);
    }
    return [`@const ${declaration}`];
  }

  /** a block body prints on one line when its children mix text with other nodes, as an element's do */
  private body(fragment: N, preserve: boolean): string[] {
    const outer = this.inline;
    this.inline = outer || hasText(fragment.nodes);
    try {
      return this.nodes(fragment.nodes, true, true, preserve);
    } finally {
      this.inline = outer;
    }
  }

  private block(head: string, fragment: N): string[] {
    return [`${head} {`, ...this.body(fragment, false).map((l) => (l ? `  ${l}` : l)), '}'];
  }

  private ifBlock(node: N): string[] {
    const out = [`if ${this.slice(node.test)} {`];
    let current = node;
    for (;;) {
      out.push(...this.body(current.consequent, false).map((l) => `  ${l}`));
      const alt = current.alternate;
      if (!alt) break;
      const only = alt.nodes.length === 1 && alt.nodes[0].type === 'IfBlock' && alt.nodes[0].elseif ? alt.nodes[0] : null;
      if (only) {
        out.push(`} else if ${this.slice(only.test)} {`);
        current = only;
        continue;
      }
      out.push('} else {', ...this.body(alt, false).map((l) => `  ${l}`));
      break;
    }
    out.push('}');
    return out;
  }

  private eachBlock(node: N): string[] {
    if (!node.context) this.fail("'each' without 'as' is not supported", node);
    let head = `each ${this.slice(node.expression)} as ${this.slice(node.context)}`;
    if (node.index) head += `, ${node.index}`;
    if (node.key) head += ` (${this.slice(node.key)})`;
    const out = [`${head} {`, ...this.body(node.body, false).map((l) => `  ${l}`)];
    if (node.fallback) out.push('} else {', ...this.body(node.fallback, false).map((l) => `  ${l}`));
    out.push('}');
    return out;
  }

  private awaitBlock(node: N): string[] {
    const then = `then${node.value ? ` ${this.slice(node.value)}` : ''}`;
    const except = `catch${node.error ? ` ${this.slice(node.error)}` : ''}`;
    const indent = (fragment: N): string[] => this.body(fragment, false).map((l) => `  ${l}`);
    // without a pending part, the head is `await p then v {`, which has no empty pending block before it
    const first = node.pending ? '' : node.then ? ` ${then}` : ` ${except}`;
    const out = [`await ${this.slice(node.expression)}${first} {`];
    if (node.pending) out.push(...indent(node.pending));
    if (node.then) out.push(...(node.pending ? [`} ${then} {`] : []), ...indent(node.then));
    if (node.catch) out.push(...(node.pending || node.then ? [`} ${except} {`] : []), ...indent(node.catch));
    out.push('}');
    return out;
  }

  /** `row(x, { y })` or `row<T>(x: T)`: the source between the name and the `}` that closes the tag */
  private snippetHeader(node: N): string {
    let depth = 0;
    let end = node.expression.end;
    for (; end < this.src.length; end++) {
      const c = this.src[end];
      if (c === '"' || c === "'" || c === '`') {
        for (end++; end < this.src.length && this.src[end] !== c; end += this.src[end] === '\\' ? 2 : 1);
      } else if (c === '(' || c === '[' || c === '{') depth++;
      else if (c === ')' || c === ']') depth--;
      else if (c === '}') {
        if (depth === 0) break;
        depth--;
      }
    }
    return this.src.slice(node.expression.start, end).trim();
  }

  private attribute(a: N): string {
    switch (a.type) {
      case 'Attribute':
        // `{name}` is `name={name}`
        if (a.value !== true && !Array.isArray(a.value) && this.src[a.start] === '{') return `${a.name}={${a.name}}`;
        return this.slice(a);
      case 'SpreadAttribute':
      case 'AttachTag':
      case 'BindDirective':
      case 'ClassDirective':
      case 'OnDirective':
      case 'UseDirective':
      case 'TransitionDirective':
      case 'AnimateDirective':
      case 'StyleDirective':
      case 'LetDirective':
        return this.slice(a);
      default:
        return this.fail(`The attribute '${a.type}' is not supported`, a);
    }
  }

  private element(el: N): string[] {
    const attributes: string[] = [];
    if (el.type === 'Component' && /^[a-z_$]/.test(el.name)) {
      const bound = el.name.split('.').pop().replace(/^[a-z_$]/, (c: string) => c.toUpperCase());
      this.fail(`The component '<${el.name}>' starts with a lower-case letter, and BraceML reads that as an element. Bind it to an upper-case name in the block around it, \`{@const ${bound} = ${el.name}}\`, and use <${bound} />`, el);
    }
    if (el.name.startsWith('enhanced:')) {
      this.fail(`<${el.name}> is read by @sveltejs/enhanced-img before the preprocessors run, which can't read BraceML`, el);
    }
    if (el.type === 'SvelteElement') attributes.push(`this={${this.slice(el.tag)}}`);
    if (el.type === 'SvelteComponent') attributes.push(`this={${this.slice(el.expression)}}`);
    for (const a of el.attributes) attributes.push(this.attribute(a));

    const children: N[] = el.fragment.nodes;
    const outer = this.preserve;
    const outerInline = this.inline;
    this.preserve = outer || PRESERVE.has(el.name);
    this.inline = outerInline || PRESERVE.has(el.name) || hasText(children);
    let groups: string[][];
    try {
      groups = this.groups(children, true, true, this.preserve);
    } finally {
      this.preserve = outer;
      this.inline = outerInline;
    }
    return elementLines(attributes, el.name, groups, children.some((n) => n.type === 'Text' || n.type === 'ExpressionTag'), this.bodyless);
  }
}

/**
 * True when BraceML gets a text child from these nodes, which makes it print the element on one line: an expression,
 * a text, or a space between two nodes. A space at an edge is dropped.
 */
function hasText(children: N[]): boolean {
  return children.some((n, i) => n.type === 'ExpressionTag' || (n.type === 'Text' && (trimAscii(n.data) !== '' || (!n.data.includes('\n') && i > 0 && i < children.length - 1))));
}

/** The markup of two .svelte files with positions, quote styles and layout whitespace left out. */
export function sameSvelteMarkup(a: string, b: string): boolean {
  return JSON.stringify(normalizeSvelteMarkup(a)) === JSON.stringify(normalizeSvelteMarkup(b));
}

/** True when the two files differ only in the whitespace between an element and the text next to it. */
export function differOnlyInTextSpacing(a: string, b: string): boolean {
  const strip = (key: string, value: unknown) => {
    // a text that is only whitespace is a space in one file and nothing in the other
    if (Array.isArray(value)) return value.filter((n) => !(n?.type === 'Text' && typeof n.data === 'string' && !n.data.replace(/[ \t\r\n\f]+/g, '')));
    return key === 'data' && typeof value === 'string' ? value.replace(/[ \t\r\n\f]+/g, '') : value;
  };
  return JSON.stringify(normalizeSvelteMarkup(a), strip) === JSON.stringify(normalizeSvelteMarkup(b), strip);
}

/**
 * Where, in file `a`, the first node is that differs from `b` only in the whitespace around it: the offset of the node
 * that sits against the one before it, or null when there is no such difference.
 */
export function spacingDifferenceAt(a: string, b: string): number | null {
  const x = normalizeSvelteMarkup(a, true);
  const y = normalizeSvelteMarkup(b, true);
  const same = (p: unknown, q: unknown) => JSON.stringify(p, withoutAt) === JSON.stringify(q, withoutAt);
  const isSpace = (n: unknown) => (n as N | undefined)?.type === 'Text' && !trimAscii((n as N).data);
  const find = (p: unknown, q: unknown, at: number | null): number | null => {
    if (same(p, q)) return null;
    if (Array.isArray(p) && Array.isArray(q)) {
      for (let i = 0; i < Math.max(p.length, q.length); i++) {
        if (same(p[i], q[i])) continue;
        const here = p[i] as N | undefined;
        const other = q[i] as N | undefined;
        // a space only one side has: the node after it is the one that sits against the node before
        const node = isSpace(here) && p[i + 1] ? (p[i + 1] as N) : here;
        if (here && other && here.type === other.type && here.type !== 'Text') return find(here, other, here.$at ?? at);
        return node?.$at ?? at;
      }
    }
    if (p !== null && q !== null && typeof p === 'object' && typeof q === 'object' && !Array.isArray(p) && !Array.isArray(q)) {
      const here = p as N;
      for (const key of Object.keys(here)) {
        if (key === '$at') continue;
        const found = find(here[key], (q as N)[key], here.$at ?? at);
        if (found !== null) return found;
      }
    }
    return at;
  };
  return find(x, y, null);
}

/** the `$at` offsets that `normalizeSvelteMarkup(source, true)` adds are not part of what is compared */
const withoutAt = (key: string, value: unknown) => (key === '$at' ? undefined : value);

const DROP = new Set(['start', 'end', 'loc', 'metadata', 'raw', 'name_loc', 'range', 'comments', 'js']);

export function normalizeSvelteMarkup(source: string, offsets = false): unknown {
  const ast: N = parse(source, { modern: true });
  // a script and a style block are not part of the markup
  return clean(ast.fragment, { keep: false, svg: false, inText: false, offsets });
}

/**
 * Where a node is, as Svelte's `clean_nodes` needs it. `keep` is true inside `pre` and `textarea`, where
 * whitespace is content; `svg` and `inText` say that the node is in the svg namespace, and inside `<text>`;
 * `parent` is the name of the element whose children these are, which a block's body doesn't have.
 */
interface Context {
  keep: boolean;
  svg: boolean;
  inText: boolean;
  /** keep where each node starts as `$at`, for `spacingDifferenceAt` */
  offsets?: boolean;
  parent?: string;
}

function clean(value: N, context: Context): unknown {
  if (Array.isArray(value)) return value.map((v) => clean(v, context));
  if (value === null || typeof value !== 'object') return value;
  if (value.type === 'Fragment') return fragment(value.nodes, context);
  const inner: Context = { ...context, parent: undefined };
  if (value.type === 'RegularElement') {
    inner.parent = value.name;
    if (/^(pre|textarea)$/.test(value.name)) inner.keep = true;
    if (value.name === 'svg') inner.svg = true;
    else if (value.name === 'foreignObject') inner.svg = false;
    if (value.name === 'text') inner.inText = true;
  }
  // the svelte target prints `class={x}` as `class={[x]}`, which means the same
  if (value.type === 'Attribute' && value.name === 'class' && value.value?.type === 'ExpressionTag') {
    value = { ...value, value: { ...value.value, expression: unwrapClass(value.value.expression) } };
  }
  const out: Record<string, unknown> = {};
  for (const [key, v] of Object.entries(value)) if (!DROP.has(key)) out[key] = clean(v, inner);
  if (context.offsets && typeof value.start === 'number') out.$at = value.start;
  // comments keep no layout
  if (value.type === 'Comment') out.data = String(value.data).replace(/\s+/g, ' ').trim();
  // the target prints `class` before `id`, so attributes are compared in order of name, between spreads
  // an empty `class=""` is dropped by the target, except on a component, which receives it as a prop
  if (Array.isArray(out.attributes)) out.attributes = sortAttributes((out.attributes as N[]).filter((a) => !(value.type !== 'Component' && a.type === 'Attribute' && a.name === 'class' && Array.isArray(a.value) && a.value.length === 1 && a.value[0].data === '')));
  return out;
}

function unwrapClass(expression: N): N {
  let e = expression;
  while (e.type === 'ArrayExpression' && e.elements.length === 1 && e.elements[0] && e.elements[0].type !== 'SpreadElement') e = e.elements[0];
  return e;
}

function sortAttributes(list: N[]): N[] {
  return sortBetween(list, (a) => a.type === 'SpreadAttribute', (a) => String(a.name ?? '@attach'));
}

/** What Svelte takes out of a fragment before it prints the rest, so the text on either side of it joins */
const HOISTED = new Set(['Comment', 'ConstTag', 'DeclarationTag', 'DebugTag', 'SnippetBlock', 'SvelteHead', 'SvelteBody', 'SvelteWindow', 'SvelteDocument', 'TitleElement']);

/** The elements whose children Svelte doesn't put a space between */
const NO_SPACE = new Set(['select', 'tr', 'table', 'tbody', 'thead', 'tfoot', 'colgroup', 'datalist']);

/**
 * What Svelte's `clean_nodes` leaves of a fragment: the hoisted nodes first, a whitespace run is one space,
 * the edges are trimmed, and a lone space is dropped where Svelte drops it (in a table, a select and svg).
 */
function fragment(nodes: N[], context: Context): unknown[] {
  const hoisted: N[] = [];
  const out: N[] = [];
  for (const n of nodes) {
    if (n.type !== 'Text') {
      (!context.keep && HOISTED.has(n.type) ? hoisted : out).push(clean(n, context));
      continue;
    }
    const data = context.keep ? n.data : collapseAscii(n.data);
    const previous = out[out.length - 1];
    if (previous?.type === 'Text') previous.data = context.keep ? previous.data + data : collapseAscii(previous.data + data);
    // where the text starts, after the whitespace that is not part of the node that sits there
    else out.push({ type: 'Text', data, ...(context.offsets ? { $at: n.start + (n.data.length - n.data.trimStart().length) } : {}) });
  }
  if (context.keep) return out;
  while (out[0]?.type === 'Text' && !trimAscii(out[0].data)) out.shift();
  while (out.at(-1)?.type === 'Text' && !trimAscii(out.at(-1).data)) out.pop();
  if (out[0]?.type === 'Text') out[0].data = trimStartAscii(out[0].data);
  if (out.at(-1)?.type === 'Text') out.at(-1).data = trimEndAscii(out.at(-1).data);
  const noSpace = (context.svg && !context.inText) || (context.parent !== undefined && NO_SPACE.has(context.parent));
  return [...hoisted, ...out.filter((n) => !(n.type === 'Text' && (n.data === '' || (noSpace && n.data === ' '))))];
}
