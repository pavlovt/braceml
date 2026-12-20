import { formatTemplates, skipBalanced, walkCode } from '@braceml/core';
import { parseTemplate } from '@angular/compiler';
import { collapseAscii, elementLines, losesWhitespace, oneLine, textLine, trimAscii, trimEndAscii, trimStartAscii, UnsupportedError } from './shared.js';

export { UnsupportedError };

export interface AngularConvertOptions {
  indent?: string;
  printWidth?: number;
}

type N = any;
type Run = { raw: string; parts: string[] };

/**
 * Converts an Angular template (the `.component.html` file) to BraceML and returns the text of the
 * `.component.braceml` file. Returns null for an empty template, and throws `UnsupportedError` for
 * what it can't convert. The caller should compile the result back and compare it with
 * `sameAngularMarkup`.
 */
export function angularToBraceml(source: string, options: AngularConvertOptions = {}): string | null {
  const parsed = parseTemplate(source, 'template.html', { preserveWhitespaces: true });
  if (parsed.errors?.length) throw new UnsupportedError(parsed.errors[0].msg.split('\n')[0], parsed.errors[0].span?.start.offset ?? 0);
  if (!source.trim()) return null;
  const lines = new Converter(source).region(parsed.nodes, 0, source.length);
  if (!lines.length) return null;
  const file = `${lines.join('\n')}\n`;
  return formatTemplates(file, 'braceml', { indent: options.indent, printWidth: options.printWidth });
}

const BLOCKS = new Set(['IfBlock', 'ForLoopBlock', 'SwitchBlock', 'DeferredBlock', 'LetDeclaration']);
const ELEMENTS = new Set(['Element', 'Template', 'Content']);
const TEXTS = new Set(['Text', 'BoundText']);

const kind = (n: N): string => n.constructor.name;

class Converter {
  private readonly bodyless = new WeakSet<string[]>();
  /** inside `pre` or `textarea`, where whitespace is content in every nested element */
  private preserve = false;
  /** inside a line that BraceML prints on one line, where a block body prints with no space added around it */
  private inline = false;
  /** inside `svg`, where the target prints every attribute as `attr.x` */
  private inSvg = false;

  constructor(private readonly src: string) {}

  private fail(message: string, offset: number): never {
    throw new UnsupportedError(message, offset);
  }

  private slice(span: { start: { offset: number }; end: { offset: number } }): string {
    return this.src.slice(span.start.offset, span.end.offset);
  }

  /** an expression for a special tag or an attribute: one line, as BraceML needs */
  private oneLine(expression: string, offset: number): string {
    return oneLine(expression, (message) => this.fail(message, offset));
  }

  /**
   * The lines for what lies between `from` and `to` of the source: the child nodes that are
   * elements or blocks, and the text and comments in the gaps between them. `atStart` says that
   * the region begins its parent's content, and the same for the end.
   */
  region(children: N[], from: number, to: number, keepEdges = false): string[] {
    return this.groups(children, from, to, keepEdges).flat();
  }

  private groups(children: N[], from: number, to: number, keepEdges = false): string[][] {
    const out: string[][] = [];
    const state: { run: Run | null } = { run: null };
    const flush = (end: boolean): void => {
      if (!state.run) return;
      const text = textLine(state.run.parts, out.length === 0, end, state.run.raw, false, keepEdges);
      if (text) out.push([text]);
      state.run = null;
    };
    const gap = (start: number, end: number): void => {
      const text = this.src.slice(start, end);
      let last = 0;
      for (const m of text.matchAll(/<!--([\s\S]*?)-->/g)) {
        this.text(text.slice(last, m.index), start + last, state);
        flush(false);
        if (m[1].includes('*/')) this.fail("A comment that contains '*/' is not supported", start + m.index);
        out.push([`/*${m[1]}*/`]);
        last = m.index + m[0].length;
      }
      this.text(text.slice(last), start + last, state);
    };

    let at = from;
    for (const child of children) {
      const name = kind(child);
      if (TEXTS.has(name)) continue;
      if (!ELEMENTS.has(name) && !BLOCKS.has(name)) this.fail(`'${name}' is not supported`, child.sourceSpan.start.offset);
      gap(at, child.sourceSpan.start.offset);
      flush(false);
      out.push(this.node(child));
      at = child.sourceSpan.end.offset;
    }
    gap(at, to);
    flush(true);
    return out;
  }

  /** adds the raw text of a gap to the current run, with `{{ e }}` as `{e}` */
  private text(raw: string, offset: number, state: { run: Run | null }): void {
    if (!raw) return;
    const run = (state.run ??= { raw: '', parts: [] });
    let i = 0;
    while (i < raw.length) {
      const open = raw.indexOf('{{', i);
      if (open === -1) break;
      const close = this.interpolationEnd(raw, open + 2);
      if (close === -1) this.fail('An interpolation without its closing braces is not supported', offset + open);
      this.plain(run, raw.slice(i, open), offset + i);
      run.raw += '{}';
      run.parts.push(`{${this.oneLine(raw.slice(open + 2, close), offset + open).replace(/\\/g, '\\\\')}}`);
      i = close + 2;
    }
    this.plain(run, raw.slice(i), offset + i);
  }

  private plain(run: Run, text: string, offset: number): void {
    if (/[{}]/.test(text)) this.fail('A brace in text is not supported: BraceML reads it as an expression', offset);
    if (this.preserve && losesWhitespace(text)) this.fail('Text inside <pre> or <textarea> keeps its whitespace and is not converted', offset);
    run.raw += text;
    run.parts.push(text.replace(/\\/g, '\\\\'));
  }

  /** where `}}` closes an interpolation that starts at `from`, skipping strings, regexes and comments */
  private interpolationEnd(text: string, from: number): number {
    const scan = walkCode(text, from, (i) => text[i] === '}' && text[i + 1] === '}');
    return scan.unclosed || scan.end >= text.length ? -1 : scan.end;
  }

  private node(node: N): string[] {
    switch (kind(node)) {
      case 'IfBlock':
        return this.ifBlock(node);
      case 'ForLoopBlock':
        return this.forBlock(node);
      case 'SwitchBlock':
        return this.switchBlock(node);
      case 'DeferredBlock':
        return this.deferBlock(node);
      case 'LetDeclaration': {
        const text = this.slice(node.sourceSpan).replace(/^@let\s+/, '').replace(/;\s*$/, '');
        return [`@const ${this.oneLine(text, node.sourceSpan.start.offset)}`];
      }
      default:
        return this.element(node);
    }
  }

  /** `if (a; as b)`: the name of a block and what is in the parentheses of its opening line */
  private header(node: N): { name: string; arg: string } {
    const text = this.slice(node.startSourceSpan);
    const match = /^@(\w+(?:\s+if)?)\s*(?:\(([\s\S]*)\))?\s*\{$/.exec(text);
    if (!match) this.fail(`This block header is not supported: ${text}`, node.startSourceSpan.start.offset);
    return { name: match[1].replace(/\s+/g, ' '), arg: this.oneLine(match[2] ?? '', node.startSourceSpan.start.offset) };
  }

  /** the lines of a block's body: between the `{` of its header and its closing `}` */
  private body(node: N, children: N[] = node.children): string[] {
    // a `@for` or `@defer` ends at the last of its blocks; `mainBlockSpan` is the first block alone
    const end = node.mainBlockSpan ? node.mainBlockSpan.end.offset - 1 : node.endSourceSpan.start.offset;
    // in a line with text the body prints on one line, so the spaces at its edges are page content: keep one
    const outer = this.inline;
    this.inline = outer || hasText(children);
    try {
      return this.region(children, node.startSourceSpan.end.offset, end, outer).map((l) => (l ? `  ${l}` : l));
    } finally {
      this.inline = outer;
    }
  }

  private ifBlock(node: N): string[] {
    const out: string[] = [];
    node.branches.forEach((branch: N, i: number) => {
      const { name, arg } = this.header(branch);
      out.push(i === 0 ? `if ${condition(arg)} {` : name === 'else' ? '} else {' : `} else if ${condition(arg)} {`, ...this.body(branch));
    });
    out.push('}');
    return out;
  }

  private forBlock(node: N): string[] {
    const { arg } = this.header(node);
    const at = node.startSourceSpan.start.offset;
    const [loop, ...rest] = splitTop(arg, ';').map((p) => p.trim());
    const match = /^([\w$]+)\s+of\s+([\s\S]+)$/.exec(loop);
    if (!match) this.fail("This '@for' is not supported", at);
    let index = '';
    let key = '';
    // `let last = $last` is the same as `@let last = $last;` first in the body
    const consts: string[] = [];
    for (const part of rest) {
      if (part === '') continue;
      if (part.startsWith('track ') || part.startsWith('track\n')) key = part.slice(5).trim();
      else {
        const lets = /^let\s+([\s\S]+)$/.exec(part);
        for (const one of lets ? splitTop(lets[1], ',') : [part]) {
          const variable = /^(?:let\s+)?([\w$]+)\s*=\s*(\$[a-z]+)$/.exec(one.trim());
          if (!variable || !lets) this.fail(`'${part}' in '@for' is not supported; only '$index' and ${[...LOOP_VARIABLES].join(', ')} can be read with 'let'`, at);
          if (variable[2] === '$index') index = variable[1];
          else if (LOOP_VARIABLES.has(variable[2])) consts.push(`  @const ${variable[1]} = ${variable[2]}`);
          else this.fail(`'${one.trim()}' in '@for' is not supported`, at);
        }
      }
    }
    let head = `each ${match[2].trim()} as ${match[1]}`;
    if (index) head += `, ${index}`;
    if (key && key !== '$index') head += ` (${key})`;
    const out = [`${head} {`, ...consts, ...this.body(node)];
    if (node.empty) out.push('} else {', ...this.body(node.empty));
    out.push('}');
    return out;
  }

  private switchBlock(node: N): string[] {
    const { arg } = this.header(node);
    const out = [`switch ${arg} {`];
    for (const group of node.groups) {
      // `case 'a', 'b' { }` is the BraceML form, but the angular target prints it as an `@if` and not as grouped
      // `@case` blocks, so the result would not compare equal: grouped cases stay a refusal
      if (group.cases.length !== 1) this.fail('Several @case blocks that share one body are not supported', group.cases[0].startSourceSpan.start.offset);
      const test = group.cases[0];
      const { name, arg: value } = this.header(test);
      out.push(`  ${name === 'default' ? 'default' : `case ${value}`} {`, ...this.body(test, group.children).map((l) => (l ? `  ${l}` : l)), '  }');
    }
    out.push('}');
    return out;
  }

  private deferBlock(node: N): string[] {
    const part = (n: N): string[] => {
      const { name, arg } = this.header(n);
      return [`} ${name}${arg ? ` ${arg}` : ''} {`, ...this.body(n)];
    };
    const { arg } = this.header(node);
    const out = [`defer${arg ? ` ${arg}` : ''} {`, ...this.body(node)];
    for (const sub of [node.placeholder, node.loading, node.error]) if (sub) out.push(...part(sub));
    out.push('}');
    return out;
  }

  private element(node: N): string[] {
    const name = kind(node);
    // `<div *ngIf="c">` is a template around the element, and both have the same span
    const structural = name === 'Template' && !/^<ng-template[\s>\/]/.test(this.slice(node.startSourceSpan));
    const el = structural ? node.children.find((c: N) => kind(c) === 'Element') : node;
    if (!el) this.fail('This template is not supported', node.sourceSpan.start.offset);
    const start = el.startSourceSpan;
    const text = this.slice(start);
    const tag = /^<([^\s>\/]+)/.exec(text)![1];
    if (/^[A-Z]/.test(tag)) this.fail(`The component '<${tag}>' starts with an upper-case letter; Angular components are written by their selector`, start.start.offset);
    const attributes = this.attributes(text, tag.length + 1, start.start.offset, tag);

    const end = el.endSourceSpan;
    const hasBody = end && end.start.offset > start.start.offset && end.start.offset >= start.end.offset;
    const outer = this.preserve;
    const outerInline = this.inline;
    const outerSvg = this.inSvg;
    this.inSvg = tag === 'svg' || (outerSvg && tag !== 'foreignObject');
    this.preserve = outer || /^(pre|textarea)$/.test(tag);
    this.inline = outerInline || this.preserve || hasText(el.children);
    let groups: string[][] = [];
    try {
      if (hasBody) groups = this.groups(el.children, start.end.offset, end.start.offset);
    } finally {
      this.preserve = outer;
      this.inline = outerInline;
      this.inSvg = outerSvg;
    }
    const mixed = hasBody && el.children.some((c: N) => TEXTS.has(kind(c)));
    return elementLines(attributes, tag, groups, mixed, this.bodyless);
  }

  /** the attributes of an opening tag, as written, with `{{ e }}` in a plain value as `{e}` */
  private attributes(text: string, from: number, offset: number, tag: string): string[] {
    const out: string[] = [];
    const re = /\s*([^\s"'<>\/=]+)(?:\s*=\s*("[^"]*"|'[^']*'|[^\s"'=<>`]+))?/y;
    let position = from;
    for (;;) {
      re.lastIndex = position;
      const m = re.exec(text);
      if (!m) break;
      const [all, name, value] = m;
      if (name === 'class' && (value === undefined || /^(["']?)\s*\1$/.test(value))) {
        // `class=""` sets no class, and the target leaves it out
      } else if (value === undefined) out.push(name);
      else if (/^[\[(*#@]/.test(name) || !value.includes('{{')) out.push(all.trim());
      else if (name.startsWith('attr.') && this.targetAddsAttr(name.slice(5), tag)) out.push(`${name.slice(5)}=${this.interpolated(value, offset + m.index)}`);
      else out.push(`${name}=${this.interpolated(value, offset + m.index)}`);
      position = m.index + all.length;
    }
    const tail = text.slice(position).trim();
    if (tail !== '>' && tail !== '/>') this.fail(`This tag is not supported: ${text}`, offset);
    return out;
  }

  /**
   * Whether the angular target prints `x="{…}"` on this element as `attr.x="{{ … }}"` by itself: for a name with a dash on
   * an element that is not a component, and in svg. Any other `attr.x` keeps its prefix, since `title="{{ t }}"` is the
   * property `title`, which is not the attribute. (`colspan` and the other names the target keeps as attributes keep the
   * prefix too: the list is private to the target.)
   */
  private targetAddsAttr(name: string, tag: string): boolean {
    return this.inSvg || (name.includes('-') && !tag.includes('-'));
  }

  private interpolated(value: string, offset: number): string {
    const quote = value[0] === '"' || value[0] === "'" ? value[0] : '';
    const inner = quote ? value.slice(1, -1) : value;
    let out = '';
    let i = 0;
    while (i < inner.length) {
      const open = inner.indexOf('{{', i);
      if (open === -1) break;
      const close = this.interpolationEnd(inner, open + 2);
      if (close === -1) this.fail('An interpolation without its closing braces is not supported', offset);
      out += inner.slice(i, open) + `{${this.oneLine(inner.slice(open + 2, close), offset)}}`;
      i = close + 2;
    }
    out += inner.slice(i);
    return `${quote || '"'}${out}${quote || '"'}`;
  }
}

/**
 * True when BraceML gets a text child from these nodes, which makes it print them on one line: an interpolation, a text,
 * or a space between two nodes. A space at an edge is dropped.
 */
function hasText(children: N[]): boolean {
  return children.some((n: N, i: number) => {
    const name = kind(n);
    if (name === 'BoundText') return true;
    return name === 'Text' && (trimAscii(n.value) !== '' || (!n.value.includes('\n') && i > 0 && i < children.length - 1));
  });
}

const emptyClass = (a: N): boolean => a?.constructor?.name === 'TextAttribute' && a.name === 'class' && !String(a.value ?? '').trim();

/** the classes whose `children` are the body of a block, which prints on one line when its line has text */
const BODIES = new Set(['IfBlockBranch', 'ForLoopBlock', 'ForLoopBlockEmpty', 'SwitchBlockCase', 'SwitchBlockCaseGroup', 'DeferredBlock', 'DeferredBlockPlaceholder', 'DeferredBlockLoading', 'DeferredBlockError']);

const LOOP_VARIABLES = new Set(['$first', '$last', '$even', '$odd', '$count']);

/** `{ a: 1 }; as x` would open the children block of the `if`: the object literal goes in parentheses */
function condition(arg: string): string {
  if (!arg.startsWith('{')) return arg;
  const end = skipBalanced(arg, 0).end;
  return `(${arg.slice(0, end)})${arg.slice(end)}`;
}

/** splits at a separator that isn't inside a string, regex, comment, parentheses, brackets or braces */
function splitTop(text: string, separator: string): string[] {
  const out: string[] = [];
  let start = 0;
  walkCode(text, 0, (i, depth) => {
    if (text[i] === separator && depth === 0) {
      out.push(text.slice(start, i));
      start = i + 1;
    }
  });
  out.push(text.slice(start));
  return out;
}

/** The templates of two Angular files with positions and layout whitespace left out. */
export function sameAngularMarkup(a: string, b: string): boolean {
  return JSON.stringify(normalizeAngularMarkup(a)) === JSON.stringify(normalizeAngularMarkup(b));
}

const ORDERLESS = new Set(['attributes', 'inputs', 'outputs', 'references']);
const DROP = /span|Span|^i18n$|^source$|^isSelfClosing$|^location$|^absoluteOffset$/;

export function normalizeAngularMarkup(source: string): unknown {
  const parsed = parseTemplate(source, 'template.html', { collectCommentNodes: true });
  const seen = new WeakSet<object>();
  // `keep` is true inside `pre` and `textarea`, where whitespace is content
  const clean = (value: unknown, key = '', keep = false, inline = false, body = false): unknown => {
    if (value === null || typeof value !== 'object') return value;
    if (seen.has(value)) return '[cycle]';
    seen.add(value);
    if (Array.isArray(value)) {
      // `class=""` sets no class: the target leaves it out, and so does the converter
      const list = key === 'attributes' ? value.filter((a: N) => !emptyClass(a)) : value;
      // the children of an element in a line with text are in such a line themselves
      const own = inline || (key === 'children' && hasText(list as N[]));
      const items = list.map((v) => clean(v, '', keep, own));
      // the target prints `class` before `id`
      if (ORDERLESS.has(key)) items.sort((x, y) => JSON.stringify(x).localeCompare(JSON.stringify(y)));
      return keep ? items : tidy(items, body && inline);
    }
    const type = value.constructor.name;
    // `({ a: 1 })` is `{ a: 1 }`: the converter writes an object literal in parentheses where BraceML needs them
    if (type === 'ParenthesizedExpression' && (value as N).expression?.constructor.name === 'LiteralMap') {
      seen.delete(value);
      return clean((value as N).expression, key, keep, inline);
    }
    if (type === 'Element' && /^(pre|textarea)$/.test((value as N).name)) keep = true;
    const out: Record<string, unknown> = { $: type };
    for (const [key, v] of Object.entries(value)) {
      if (DROP.test(key) || typeof v === 'function') continue;
      out[key] = clean(v, key, keep, inline, BODIES.has(type) && key === 'children');
    }
    if (type === 'LetDeclaration' && LOOP_VARIABLES.has((value as N).value?.source?.trim())) {
      // `@let last = $last;` and `let last = $last` in the `@for` header are the same name for the same value
      out.$ = 'LoopAlias';
      out.value = (value as N).value.source.trim();
    }
    if (type === 'ForLoopBlock') {
      // `track i; let i = $index` tracks the index, as `track $index` does (Angular reads the alias of `$index` as `$index`)
      const track = (value as N).trackBy?.source?.trim();
      const indexNames = ((value as N).contextVariables as N[]).filter((v) => v.value === '$index').map((v) => v.name);
      if (track === '$index' || (indexNames.includes(track) && track !== (value as N).item?.name)) out.trackBy = { $: 'TrackIndex' };
      const aliases = (out.contextVariables as N[]).filter((v) => v.name !== v.value && LOOP_VARIABLES.has(v.value));
      out.contextVariables = (out.contextVariables as N[]).filter((v) => !aliases.includes(v));
      out.children = [...aliases.map((v) => ({ $: 'LoopAlias', name: v.name, value: v.value })), ...(out.children as unknown[])];
    }
    seen.delete(value);
    return out;
  };
  const comments = (parsed.commentNodes ?? []).map((c: N) => c.value.replace(/\s+/g, ' ').trim());
  return { nodes: clean(parsed.nodes), comments };
}

/**
 * Whitespace runs are one space, blank text is dropped, and the edges of a list of nodes are trimmed, except those of a
 * block body in a line with text (`edges`), which is printed with no space added: a space at its edge is content.
 */
function tidy(nodes: unknown[], edges = false): unknown[] {
  const isText = (n: any) => n && typeof n === 'object' && n.$ === 'Text';
  const isBound = (n: any) => n && typeof n === 'object' && n.$ === 'BoundText';
  const collapse = collapseAscii;
  for (const n of nodes as any[]) {
    if (isText(n)) n.value = collapse(n.value);
    if (isBound(n) && Array.isArray(n.value?.ast?.strings)) n.value.ast.strings = n.value.ast.strings.map(collapse);
  }
  if (!edges) {
    // the loop aliases in front of a body are not content: the text after them is at the edge
    const first: any = nodes.find((n: any) => n?.$ !== 'LoopAlias') ?? nodes[0];
    const last: any = nodes[nodes.length - 1];
    if (isText(first)) first.value = trimStartAscii(first.value);
    if (isText(last)) last.value = trimEndAscii(last.value);
    if (isBound(first) && first.value?.ast?.strings) first.value.ast.strings[0] = trimStartAscii(first.value.ast.strings[0]);
    if (isBound(last) && last.value?.ast?.strings) last.value.ast.strings[last.value.ast.strings.length - 1] = trimEndAscii(last.value.ast.strings[last.value.ast.strings.length - 1]);
  }
  return nodes.filter((n: any) => !(isText(n) && !trimAscii(n.value)));
}
