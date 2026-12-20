import { formatTemplates } from '@braceml/core';
import { parse } from 'vue/compiler-sfc';
import { collapseAscii, elementLines, losesWhitespace, normalizeExpression, oneLine, quoteText, sortBetween, textLine, trimAscii, trimEndAscii, trimStartAscii, UnsupportedError } from './shared.js';

export { UnsupportedError };

export interface VueConvertOptions {
  indent?: string;
  printWidth?: number;
}

type N = any;

// node types and element kinds of @vue/compiler-core
const ELEMENT = 1;
const TEXT = 2;
const COMMENT = 3;
const INTERPOLATION = 5;
const ATTRIBUTE = 6;
const DIRECTIVE = 7;
const COMPONENT = 1;
const SLOT = 2;
const TEMPLATE = 3;

const PRESERVE = new Set(['pre', 'textarea']);
const IDENTIFIER = /^[A-Za-z_$][\w$]*$/;

/**
 * Converts the `<template>` of a .vue file to a `<template lang="braceml">` block and leaves the
 * `<script>` and `<style>` blocks as they are. Returns null when the file has no template or is
 * already BraceML, and throws `UnsupportedError` for what it can't convert. The caller should
 * compile the result back and compare it with `sameVueMarkup`.
 */
export function vueToBraceml(source: string, options: VueConvertOptions = {}): string | null {
  if (/<template\b[^>]*\blang=["']braceml["']/.test(source)) return null;
  const { descriptor } = parse(source);
  const template = descriptor.template;
  if (!template || template.lang || template.src || !template.ast) return null;
  const nodes: N[] = template.ast.children;
  if (nodes.length === 0) return null;

  const converter = new Converter();
  converter.checkRoot(nodes);
  const lines = converter.nodes(nodes, true, true);
  const start = template.loc.start.offset;
  const end = template.loc.end.offset;
  const body = lines.map((l) => (l ? `  ${l}` : l)).join('\n');
  const file = `${source.slice(0, start - 1)} lang="braceml">\n${body}\n${source.slice(end)}`;
  return formatTemplates(file, 'vue', { indent: options.indent, printWidth: options.printWidth });
}

const dir = (el: N, name: string): N | undefined => el.props.find((p: N) => p.type === DIRECTIVE && p.name === name);
const isTemplate = (el: N) => el.type === ELEMENT && el.tagType === TEMPLATE;
const isBlank = (n: N) => n.type === TEXT && !trimAscii(n.content);

/**
 * True when BraceML gets a text child from these nodes, which makes it print them on one line: an interpolation, a text,
 * or a space between two nodes. A space at an edge is dropped.
 */
function hasText(children: N[]): boolean {
  return children.some((n, i) => n.type === INTERPOLATION || (n.type === TEXT && (trimAscii(n.content) !== '' || (!n.content.includes('\n') && i > 0 && i < children.length - 1))));
}

class Converter {
  /** the lines of elements that have no body, which a text on the same line would become the body of */
  private readonly bodyless = new WeakSet<string[]>();

  private fail(message: string, node: N): never {
    throw new UnsupportedError(message, node.loc.start.offset);
  }

  /** an expression for a special tag or an attribute: one line, as BraceML needs */
  private oneLine(expression: string, node: N): string {
    return oneLine(expression, (message) => this.fail(message, node));
  }

  /** inside `pre` or `textarea`, where whitespace is content in every nested element */
  private preserve = false;

  /** inside a line that BraceML prints on one line, where a block body prints with no space added around it */
  private inline = false;

  /** the lines of a body that is not an element's: the root, a `<template>` block or a slot */
  nodes(list: N[], atStart: boolean, atEnd: boolean, preserve = false, inComponent = false, keepEdges = false): string[] {
    return this.groups(list, atStart, atEnd, preserve, inComponent, keepEdges).flat();
  }

  /**
   * The root of the template prints one node per line, which puts a space between a text and the node next to it.
   * So `{{ t }}<br>` there would come back as `{{ t }} <br>`, and BraceML can't write the two with no space between
   * them. A block or slot body that mixes text with other nodes prints on one line, as an element's children do, so
   * only the root needs this check.
   */
  checkRoot(list: N[]): void {
    for (let i = 0; i < list.length; i++) {
      if (list[i].type !== TEXT && list[i].type !== INTERPOLATION) continue;
      let end = i;
      let raw = '';
      for (; end < list.length && (list[end].type === TEXT || list[end].type === INTERPOLATION); end++) raw += list[end].type === TEXT ? list[end].content : '{}';
      if ((i > 0 && /^\S/.test(raw)) || (end < list.length && /\S$/.test(raw))) {
        this.fail('A text right next to an element or a block, with no space between them, at the top of the template is not supported: BraceML would add a space. Keep the file as it is, or put a space or a line break between them, or both in an element', list[i]);
      }
      i = end - 1;
    }
  }

  /** The lines for each node in a list of siblings. `atStart` and `atEnd` say that the list begins or ends its parent. */
  private groups(list: N[], atStart: boolean, atEnd: boolean, preserve: boolean, inComponent: boolean, keepEdges = false): string[][] {
    const out: string[][] = [];
    let run: { raw: string; parts: string[] } | null = null;
    const flush = (end: boolean): void => {
      if (!run) return;
      const text = textLine(run.parts, out.length === 0 && atStart, end && atEnd, run.raw, false, keepEdges);
      if (text) out.push([text]);
      run = null;
    };
    for (let i = 0; i < list.length; i++) {
      const node = list[i];
      if (node.type === TEXT || node.type === INTERPOLATION) {
        run ??= { raw: '', parts: [] };
        if (node.type === TEXT) {
          const raw = node.loc.source;
          if ((preserve || this.preserve) && losesWhitespace(node.content)) this.fail('Text inside <pre> or <textarea> keeps its whitespace and is not converted', node);
          if (/[{}]/.test(raw)) this.fail('A brace in text is not supported: BraceML reads it as an expression', node);
          run.raw += node.content;
          run.parts.push(raw.replace(/\\/g, '\\\\'));
        } else {
          run.raw += '{}';
          run.parts.push(`{${this.oneLine(node.content.loc.source, node).replace(/\\/g, '\\\\')}}`);
        }
        continue;
      }
      flush(false);
      if (node.type === ELEMENT && dir(node, 'if')) {
        // the v-if, the v-else-if and the v-else that follow it
        // (a comment between two branches is the first node of the next one, in Vue: it is moved there, or dropped)
        const branches = [node];
        const leads: string[][] = [[]];
        let end = i;
        let comments: N[] = [];
        for (let k = i + 1; k < list.length; k++) {
          if (isBlank(list[k])) continue;
          const next = list[k];
          if (next.type === COMMENT) {
            comments.push(next);
            continue;
          }
          if (next.type !== ELEMENT || !(dir(next, 'else-if') || dir(next, 'else'))) break;
          branches.push(next);
          leads.push(comments.flatMap((c) => this.node(c, inComponent)));
          comments = [];
          end = k;
          if (dir(next, 'else')) break;
        }
        i = end;
        out.push(this.ifChain(branches, leads));
        continue;
      }
      out.push(this.node(node, inComponent));
    }
    flush(true);
    return out;
  }

  private node(node: N, inComponent: boolean): string[] {
    if (node.type === COMMENT) {
      if (node.content.includes('*/')) this.fail("A comment that contains '*/' is not supported", node);
      return [`/*${node.content}*/`];
    }
    if (node.type !== ELEMENT) return this.fail('This node is not supported', node);
    if (dir(node, 'else-if') || dir(node, 'else')) this.fail("'v-else' and 'v-else-if' must follow an element with 'v-if'", node);
    const each = dir(node, 'for');
    if (each) return this.eachBlock(node, each);
    if (node.tagType === SLOT) return this.slotOutlet(node);
    if (isTemplate(node)) {
      const slot = dir(node, 'slot');
      if (slot && inComponent) return this.snippet(node, slot);
    }
    return this.element(node, new Set());
  }

  private ifChain(branches: N[], leads: string[][]): string[] {
    const out: string[] = [];
    branches.forEach((el, i) => {
      const d = dir(el, i === 0 ? 'if' : dir(el, 'else-if') ? 'else-if' : 'else');
      const test = d.exp ? this.oneLine(d.exp.content, el) : '';
      if (i === 0) out.push(`if ${test} {`);
      else out.push(d.name === 'else' ? '} else {' : `} else if ${test} {`);
      // Vue 3 reads the v-if before the v-for of the same element, so the v-for runs inside the branch
      const each = dir(el, 'for');
      // the target wraps a comment or a second directive in a <template>, and a slot template can't sit in one
      if (isTemplate(el) && dir(el, 'slot') && (leads[i].length || each)) this.fail('A comment or v-for on a conditional slot template is not supported', el);
      const body = each ? this.eachBlock(el, each, d) : this.branchBody(el, new Set([d]));
      out.push(...[...leads[i], ...body].map((l) => (l ? `  ${l}` : l)));
    });
    out.push('}');
    return out;
  }

  /** the content of a `<template v-if>`, or the element that carries the directive */
  private branchBody(el: N, skip: Set<N>): string[] {
    if (el.tagType === SLOT) return this.slotOutlet(el, skip);
    // a slot template with a condition keeps its `template #x` element inside the `if`; with a key the target would
    // wrap it in a <template>, where a slot template is an error
    if (!isTemplate(el)) return this.element(el, skip);
    if (dir(el, 'slot')) {
      const keyed = (p: N) => (p.type === ATTRIBUTE && p.name === 'key') || (p.type === DIRECTIVE && p.name === 'bind' && p.arg?.content === 'key');
      if (el.props.some((p: N) => !skip.has(p) && keyed(p))) this.fail('A key on a conditional slot template is not supported', el);
      return this.element(el, skip);
    }
    if (el.props.some((p: N) => !skip.has(p))) this.fail('A <template> with a directive and other attributes is not supported', el);
    // in a line with text the body prints on one line, so the spaces at its edges are page content: keep one
    const outer = this.inline;
    this.inline = outer || hasText(el.children);
    try {
      return this.nodes(el.children, true, true, false, false, outer);
    } finally {
      this.inline = outer;
    }
  }

  /** `condition` is the `v-if`, `v-else-if` or `v-else` of the same element, which the caller has written as an `if` */
  private eachBlock(el: N, d: N, condition?: N): string[] {
    if (!condition && (dir(el, 'if') || dir(el, 'else-if') || dir(el, 'else'))) this.fail("'v-for' together with 'v-if' on one element is not supported", el);
    const parsed = d.forParseResult;
    if (!parsed?.value) this.fail('This v-for is not supported', el);
    if (parsed.index) this.fail("A third alias in 'v-for' is not supported", el);
    const skip = new Set<N>(condition ? [d, condition] : [d]);
    const key = el.props.find((p: N) => p.type === DIRECTIVE && p.name === 'bind' && p.arg?.content === 'key' && p.arg.isStatic && !p.modifiers.length);
    if (key) skip.add(key);
    if (key && !key.exp?.content.trim()) this.fail("':key' needs an expression", el);
    let head = `each ${this.oneLine(parsed.source.content, el)} as ${this.oneLine(parsed.value.content, el)}`;
    if (parsed.key) head += `, ${this.oneLine(parsed.key.content, el)}`;
    if (key) head += ` (${this.oneLine(key.exp.content, el)})`;
    return [`${head} {`, ...this.branchBody(el, skip).map((l) => (l ? `  ${l}` : l)), '}'];
  }

  /**
   * `<template #row="{ item, index }">` in a component is `snippet row(item, index)`. A slot template that a snippet
   * can't write (other attributes, a dynamic name or one with a dash, props of another shape) stays Vue's own
   * `template #x="…"` element, which the Vue target prints as it is.
   */
  private snippet(el: N, slot: N): string[] {
    const name = slot.arg ? (slot.arg.content === 'default' ? 'children' : slot.arg.content) : 'children';
    // a slot that is named `children` is not the default one, which `snippet children` is: it stays Vue's own element
    if (slot.arg?.isStatic && slot.arg.content === 'children') return this.element(el, new Set());
    const match = slot.exp ? /^\{\s*([\w$]+(?:\s*,\s*[\w$]+)*)\s*\}$/.exec(slot.exp.content.trim()) : null;
    if (el.props.length > 1 || (slot.arg && !slot.arg.isStatic) || !IDENTIFIER.test(name) || (slot.exp && !match)) return this.element(el, new Set());
    const params = match ? match[1].replace(/\s*,\s*/g, ', ') : '';
    const outer = this.inline;
    this.inline = outer || hasText(el.children);
    try {
      return [`snippet ${name}(${params}) {`, ...this.nodes(el.children, true, true).map((l) => (l ? `  ${l}` : l)), '}'];
    } finally {
      this.inline = outer;
    }
  }

  /**
   * `<slot />` and `<slot name="x" v-bind="{ a, b }" />` are `@render`. A slot with fallback content, other props or a
   * name with a dash stays Vue's own `slot` element, which the Vue target prints as it is.
   */
  private slotOutlet(el: N, skip = new Set<N>()): string[] {
    if (el.children.length) return this.element(el, skip);
    let name = 'children';
    let args = '';
    for (const p of el.props) {
      if (skip.has(p)) continue;
      if (p.type === ATTRIBUTE && p.name === 'name' && p.value) {
        // `<slot name="children">` is not the default slot, which `@render children()` is
        if (p.value.content === 'children') return this.element(el, skip);
        name = p.value.content;
      }
      else if (p.type === DIRECTIVE && p.name === 'bind' && !p.arg && p.exp && /^\{\s*[\w$]+(?:\s*,\s*[\w$]+)*\s*\}$/.test(p.exp.content.trim())) {
        args = p.exp.content.trim().slice(1, -1).trim().replace(/\s*,\s*/g, ', ');
      } else return this.element(el, skip);
    }
    if (!IDENTIFIER.test(name)) return this.element(el, skip);
    return [`@render ${name}(${args})`];
  }

  private attribute(p: N, el: N): string {
    if (p.type === ATTRIBUTE) return p.loc.source;
    if (p.name === 'bind' && p.exp && !p.modifiers.length) {
      if (!p.arg) return `{...${this.oneLine(p.exp.content, el)}}`;
      if (p.arg.isStatic && /^[A-Za-z][\w-]*$/.test(p.arg.content)) return `${p.arg.content}={${this.oneLine(p.exp.content, el)}}`;
    }
    // only a lower-case name: the target prints `onclick={fn}` as `@click`, and `onpageChanged` as the prop `:onpageChanged`,
    // which is not the `onPageChanged` that `@pageChanged` is. Any other event stays as Vue writes it.
    if (p.name === 'on' && p.exp && p.arg?.isStatic && !p.modifiers.length && /^[a-z]+$/.test(p.arg.content)) {
      return `on${p.arg.content}={${this.oneLine(p.exp.content, el)}}`;
    }
    if (p.name === 'model' && p.exp && !p.arg && !p.modifiers.length) return `bind:value={${this.oneLine(p.exp.content, el)}}`;
    // Vue's own syntax passes through
    return p.loc.source;
  }

  private element(el: N, skip: Set<N>): string[] {
    if (el.tagType === TEMPLATE && !skip.size && !dir(el, 'slot')) this.fail('A <template> with no directive is not supported', el);
    const props: N[] = el.props.filter((p: N) => !skip.has(p));
    if (props.some((p) => p.type === DIRECTIVE && p.name === 'pre')) this.fail("'v-pre' is not supported", el);

    // `class="a"` next to `:class="b"` is `.a class={b}`
    let selector = '';
    const staticClass = props.find((p) => p.type === ATTRIBUTE && p.name === 'class');
    const boundClass = props.find((p) => p.type === DIRECTIVE && p.name === 'bind' && p.arg?.content === 'class' && p.arg.isStatic && !p.modifiers.length);
    let rest = props;
    if (staticClass && boundClass) {
      const tokens = (staticClass.value?.content ?? '').split(/\s+/).filter(Boolean);
      if (!tokens.length || !tokens.every((t: string) => /^[A-Za-z_-][\w-]*$/.test(t))) this.fail("A 'class' with a ':class' that has characters a selector can't hold is not supported", el);
      selector = tokens.map((t: string) => `.${t}`).join('');
      rest = props.filter((p) => p !== staticClass);
    }
    const attributes = rest.map((p) => this.attribute(p, el));
    const seen = new Set<string>();
    for (const a of attributes) {
      const attributeName = /^[^=\s]*/.exec(a)![0];
      if (seen.has(attributeName) && !attributeName.startsWith('{')) this.fail(`'${attributeName}' appears twice, which BraceML doesn't allow`, el);
      seen.add(attributeName);
    }
    const name = el.tag + selector;

    const children: N[] = el.children;
    const outer = this.preserve;
    const outerInline = this.inline;
    this.preserve = outer || PRESERVE.has(el.tag);
    this.inline = outerInline || this.preserve || hasText(children);
    let groups: string[][];
    try {
      // the Vue target takes a snippet only under an upper-case component: `i18n-t` and `draggable` are components to Vue,
      // but their slot templates stay `template #x`
      groups = this.groups(children, true, true, this.preserve, el.tagType === COMPONENT && /^[A-Z]/.test(el.tag));
    } finally {
      this.preserve = outer;
      this.inline = outerInline;
    }
    return elementLines(attributes, name, groups, children.some((n) => n.type === TEXT || n.type === INTERPOLATION), this.bodyless);
  }
}

/** The templates of two .vue files with positions, quote styles and layout whitespace left out. */
export function sameVueMarkup(a: string, b: string): boolean {
  return JSON.stringify(normalizeVueMarkup(a)) === JSON.stringify(normalizeVueMarkup(b));
}

export function normalizeVueMarkup(source: string): unknown {
  const template = parse(source).descriptor.template;
  return fragment(template?.ast?.children ?? [], false);
}

const space = (s: string) => s.replace(/\s+/g, ' ').trim();

const SHORTHAND_OBJECT = /^\{\s*([\w$]+(?:\s*,\s*[\w$]+)*)\s*\}$/;

/** `{a,b}` and `{ a, b }`, the slot props of a template or the object of a `v-bind`, are one value; other expressions only lose extra whitespace */
function expression(p: N): string {
  const text = normalizeExpression(p.exp.content);
  const names = (p.name === 'slot' || (p.name === 'bind' && !p.arg)) && SHORTHAND_OBJECT.exec(text);
  return names ? `{ ${names[1].replace(/\s*,\s*/g, ', ')} }` : text;
}

function prop(p: N): unknown {
  if (p.type === ATTRIBUTE) return { attr: p.name, value: p.value?.content ?? '' };
  const parsed = p.forParseResult;
  return {
    dir: p.name,
    arg: p.arg ? { content: p.arg.content, isStatic: p.arg.isStatic } : null,
    // a v-for is compared by its parts: the target writes parentheses the source may not have
    exp: p.exp && !parsed ? expression(p) : null,
    modifiers: p.modifiers.map((m: N) => m.content ?? m),
    each: parsed ? [parsed.source, parsed.value, parsed.key, parsed.index].map((x: N) => (x ? normalizeExpression(x.content) : null)) : null,
  };
}

/** `class` and `style`, which `mergeProps` joins whatever their place next to a `v-bind` object, as `:class` or as `class` */
const merged = (p: N): boolean =>
  (p.type === ATTRIBUTE && (p.name === 'class' || p.name === 'style')) ||
  (p.type === DIRECTIVE && p.name === 'bind' && !!p.arg?.isStatic && (p.arg.content === 'class' || p.arg.content === 'style'));

/**
 * attributes are compared in order of name, between `v-bind` objects, where a later attribute wins; the target prints
 * `class` before `id`, and `:class` before the object. `class` and `style` are not overridden by the object: Vue merges
 * them, so they are compared on their own, ahead of the rest.
 */
function sortedProps(props: N[]): unknown[] {
  const key = (item: { value: unknown }) => JSON.stringify(item.value);
  const items = props.map((p) => ({ barrier: p.type === DIRECTIVE && p.name === 'bind' && !p.arg, merged: merged(p), value: prop(p) }));
  const first = items.filter((item) => item.merged).sort((a, b) => key(a).localeCompare(key(b)));
  const rest = sortBetween(items.filter((item) => !item.merged), (item) => item.barrier, key);
  return [...first, ...rest].map((item) => item.value);
}

/**
 * `keep` is true inside `pre` and `textarea`, where whitespace is content. `inline` is true when the element sits in a
 * line that BraceML prints on one line: the body of a block there is printed with no space added, so its edge spaces count.
 */
function normalizeElement(el: N, keep: boolean, lead: unknown[] = [], inline = false): unknown {
  const conditional = ['if', 'else-if', 'else'].map((n) => dir(el, n)).find(Boolean);
  const each = dir(el, 'for');
  const rest = (skip: N[]) => el.props.filter((p: N) => !skip.includes(p));

  // `<template v-if>` is its content, and any other element with the directive is that element without it
  const wrap = (kind: string, d: N, inner: (skip: N[]) => unknown[]) => ({ [kind]: prop(d), body: inner([d]) });
  const withoutDirectives = (skip: N[]): unknown[] =>
    isUnwrapped(el, skip) ? fragment(el.children, keep, inline, inline) : [normalizeElement({ ...el, props: rest(skip) }, keep, [], inline)];

  if (conditional) {
    if (each) return wrap('if', conditional, (skip) => [...lead, normalizeElementWith(el, skip, each, keep, inline)]);
    return wrap('if', conditional, (skip) => [...lead, ...withoutDirectives(skip)]);
  }
  if (each) return normalizeElementWith(el, [], each, keep, inline);
  if (el.tagType === SLOT) return { slot: sortedProps(el.props), children: fragment(el.children, keep, inline) };
  return { tag: el.tag, props: sortedProps(el.props), children: fragment(el.children, keep || PRESERVE.has(el.tag), inline) };
}

/** an element with `v-for`, and its `:key` as part of the loop */
function normalizeElementWith(el: N, skip: N[], each: N, keep: boolean, inline: boolean): unknown {
  const key = el.props.find((p: N) => p.type === DIRECTIVE && p.name === 'bind' && p.arg?.content === 'key');
  const drop = [...skip, each, ...(key ? [key] : [])];
  const body = isUnwrapped(el, drop)
    ? fragment(el.children, keep, inline, inline)
    : [normalizeElement({ ...el, props: el.props.filter((p: N) => !drop.includes(p)) }, keep, [], inline)];
  return { for: prop(each), key: key?.exp ? normalizeExpression(key.exp.content) : null, body };
}

/**
 * a `<template>` whose attributes are all directives of the loop or condition is only its content, unless that holds a
 * slot template: `<template v-if><template #x>` is an error in Vue, and not the `<template v-if #x>` it would otherwise equal
 */
function isUnwrapped(el: N, skip: N[]): boolean {
  return isTemplate(el) && el.props.every((p: N) => skip.includes(p)) && !el.children.some((c: N) => c.type === ELEMENT && isTemplate(c) && dir(c, 'slot'));
}

/**
 * Whitespace runs are one space, blank text is dropped, and the edges of a fragment are trimmed, but not those of a block body
 * (`edges`) in a line with text, where the body is printed with no space added. `inline` is true when the nodes are in such a line.
 */
function fragment(nodes: N[], keep: boolean, inline = false, edges = false): unknown[] {
  const here = inline || hasText(nodes);
  const out: N[] = [];
  // a comment between two branches of a v-if chain is the first node of the next branch
  const lead = new Map<N, unknown[]>();
  const moved = new Set<N>();
  nodes.forEach((n, i) => {
    if (n.type !== ELEMENT || !(dir(n, 'if') || dir(n, 'else-if'))) return;
    const comments: N[] = [];
    for (const next of nodes.slice(i + 1)) {
      if (isBlank(next)) continue;
      if (next.type === COMMENT) comments.push(next);
      else {
        if (next.type === ELEMENT && (dir(next, 'else-if') || dir(next, 'else'))) {
          lead.set(next, comments.map((c) => ({ comment: space(c.content) })));
          comments.forEach((c) => moved.add(c));
        }
        break;
      }
    }
  });
  for (const n of nodes) {
    if (moved.has(n)) continue;
    if (n.type === TEXT || n.type === INTERPOLATION) {
      const part = n.type === TEXT ? { text: keep ? n.content : collapseAscii(n.content) } : { text: `{{${normalizeExpression(n.content.content)}}}` };
      const previous = out[out.length - 1];
      if (previous?.text !== undefined && previous.trimmable) previous.text += part.text;
      else out.push({ ...part, trimmable: true });
      continue;
    }
    if (n.type === COMMENT) out.push({ comment: space(n.content) });
    else if (n.type === ELEMENT) out.push(normalizeElement(n, keep, lead.get(n), here));
  }
  if (keep) return out.map((n) => (n.trimmable ? { text: n.text } : n));
  const edge = (i: number, trim: (s: string) => string) => {
    if (!edges && out[i]?.trimmable) out[i].text = trim(out[i].text);
  };
  edge(0, trimStartAscii);
  edge(out.length - 1, trimEndAscii);
  return out
    .filter((n) => !(n.trimmable && !trimAscii(n.text)))
    .map((n) => (n.trimmable ? { text: n.text } : n));
}
