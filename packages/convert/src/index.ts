import { format, VOID_ELEMENTS } from '@braceml/core';
import { parse, parseFragment, serialize } from 'parse5';
import type { DefaultTreeAdapterMap } from 'parse5';

type ChildNode = DefaultTreeAdapterMap['childNode'];
type Element = DefaultTreeAdapterMap['element'];
type ParentNode = DefaultTreeAdapterMap['parentNode'];

export interface ConvertOptions {
  /** keep classes in a `class` attribute, which Tailwind needs (default false) */
  classAttribute?: boolean;
  /** indentation unit, default two spaces */
  indent?: string;
  printWidth?: number;
}

const INLINE = new Set(
  'a abbr b bdi bdo br cite code data dfn em i kbd mark q s samp small span strong sub sup time u var wbr'.split(' '),
);
const SELECTOR_SAFE = /^[^\s.#{}'"()=>]+$/;
const VALUE_SAFE = /^[^\s{}'"()>]+$/;

/** Converts plain HTML to BraceML. Svelte and JSX syntax in the HTML stays as text. */
export function htmlToBraceml(html: string, options: ConvertOptions = {}): string {
  const root = /<!doctype|<html[\s>]/i.test(html) ? parse(html) : parseFragment(html);
  const lines = new Converter(options).nodes(root.childNodes);
  return format(lines.join('\n'), { indent: options.indent, printWidth: options.printWidth });
}

function quote(text: string): string {
  const escaped = text.replace(/\\/g, '\\\\');
  if (!text.includes("'")) return `'${escaped}'`;
  if (!text.includes('"')) return `"${escaped}"`;
  return `'${escaped.replace(/'/g, "\\'")}'`;
}

function quoteValue(text: string): string {
  const literal = braces(text);
  return literal.includes('"') ? quote(literal) : `"${literal.replace(/\\/g, '\\\\')}"`;
}

/** a brace in HTML is text, but in BraceML it opens an expression, so it is written as a character reference */
function braces(text: string): string {
  return text.replace(/\{/g, '&#123;').replace(/\}/g, '&#125;');
}

function escapeText(text: string): string {
  return braces(text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/ /g, '&nbsp;'));
}

const isText = (node: ChildNode): node is DefaultTreeAdapterMap['textNode'] => node.nodeName === '#text';
const isElement = (node: ChildNode): node is Element => 'tagName' in node;
const isBlank = (node: ChildNode) => isText(node) && !node.value.trim();

function childrenOf(el: Element): ChildNode[] {
  return (el as DefaultTreeAdapterMap['template']).content?.childNodes ?? el.childNodes;
}

function onlyInline(node: ChildNode): boolean {
  if (isText(node)) return true;
  return isElement(node) && INLINE.has(node.tagName) && childrenOf(node).every(onlyInline);
}

/** a text that keeps its whitespace: one line, or a triple-quoted text that the formatter indents */
function rawText(value: string): string[] {
  const raw = escapeText(value);
  if (raw.includes('\n') && !raw.includes("'''")) return ["'''", ...raw.replace(/\\/g, '\\\\').split('\n'), "'''"];
  return [quote(raw)];
}

class Converter {
  /** inside `pre` or `textarea`, where whitespace is content in every nested element */
  private preserve = false;

  constructor(private readonly options: ConvertOptions) {}

  nodes(children: ChildNode[]): string[] {
    return children.filter((n) => !isBlank(n)).flatMap((n) => this.node(n));
  }

  private node(node: ChildNode): string[] {
    if (isText(node)) return [quote(escapeText(node.value.replace(/\s+/g, ' ').trim()))];
    if (node.nodeName === '#comment') {
      const { data } = node as DefaultTreeAdapterMap['commentNode'];
      return data.includes('*/') ? data.split('\n').map((l) => `// ${l.trim()}`) : [`/* ${data.trim()} */`];
    }
    if (node.nodeName === '#documentType') {
      const { name } = node as DefaultTreeAdapterMap['documentType'];
      return [`doctype ${name || 'html'}`];
    }
    return this.element(node as Element);
  }

  private head(el: Element): string {
    const parts: string[] = [];
    let id = '';
    let classes: string[] = [];
    for (const attr of el.attrs) {
      const name = attr.prefix ? `${attr.prefix}:${attr.name}` : attr.name;
      if (name === 'id' && SELECTOR_SAFE.test(attr.value)) {
        id = `#${attr.value}`;
      } else if (name === 'class' && !this.options.classAttribute) {
        const tokens = attr.value.split(/\s+/).filter(Boolean);
        classes = tokens.filter((c) => SELECTOR_SAFE.test(c));
        const rest = tokens.filter((c) => !SELECTOR_SAFE.test(c));
        if (rest.length) parts.push(`class=${quoteValue(rest.join(' '))}`);
      } else if (attr.value === '') {
        parts.push(name);
      } else {
        parts.push(`${name}=${VALUE_SAFE.test(attr.value) ? attr.value : quoteValue(attr.value)}`);
      }
    }
    const selector = id + classes.map((c) => `.${c}`).join('');
    const tag = el.tagName === 'div' && selector ? '' : el.tagName;
    return [tag + selector, ...parts].join(' ');
  }

  private element(el: Element): string[] {
    const head = this.head(el);
    const all = childrenOf(el);
    const keep = this.preserve || /^(pre|textarea)$/.test(el.tagName);
    const children = keep ? all : all.filter((n) => !isBlank(n));

    if (children.length === 0) return [VOID_ELEMENTS.has(el.tagName) || !all.length ? head : `${head} {}`];

    if (el.tagName === 'script' || el.tagName === 'style') return [`${head} ${quote(serializeRaw(all))}`];

    if (keep) {
      if (all.every(isText)) {
        const [first, ...rest] = rawText(serializeRaw(all));
        return [`${head} ${first}`, ...rest];
      }
      const outer = this.preserve;
      this.preserve = true;
      try {
        const lines = all.flatMap((n) => (isText(n) ? rawText(n.value) : this.node(n)));
        if (all.length === 1 && isElement(all[0])) return [`${head} > ${lines[0]}`, ...lines.slice(1)];
        return [`${head} {`, ...lines, '}'];
      } finally {
        this.preserve = outer;
      }
    }

    // text mixed with inline tags stays one string, which keeps its spacing
    const elements = children.filter(isElement);
    const spaced = elements.length > 1 && all.some(isBlank);
    if (all.every(onlyInline) && (elements.length < children.length || spaced)) {
      if (elements.length === 0) return [`${head} ${quote(escapeText(flatten(all)))}`];
      return [`${head} ${quote(braces(serialize(el as unknown as ParentNode).replace(/\s+/g, ' ').trim()))}`];
    }

    if (children.length === 1 && isElement(children[0])) {
      const [first, ...rest] = this.element(children[0]);
      return [`${head} > ${first}`, ...rest];
    }
    return [`${head} {`, ...this.nodes(all), '}'];
  }
}

function flatten(nodes: ChildNode[]): string {
  return nodes.map((n) => (isText(n) ? n.value : '')).join('').replace(/\s+/g, ' ').trim();
}

function serializeRaw(nodes: ChildNode[]): string {
  return nodes.map((n) => (isText(n) ? n.value : '')).join('');
}
