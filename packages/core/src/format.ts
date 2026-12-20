import type { Attribute, ElementNode, Node, Template } from './ast.js';
import { parse } from './parser.js';
import { walkCode } from './scan.js';

export interface FormatOptions {
  filename?: string;
  /** indentation unit, default two spaces */
  indent?: string;
  /** added to every line, for a template inside another file */
  baseIndent?: string;
  /** heads longer than this move to `tag(` ... `)`, default 100 */
  printWidth?: number;
  /**
   * sorts class lists, such as with Tailwind's sorter. Each list is a space-separated string,
   * and the result has one sorted string per list, with the same classes. It's used for selector
   * classes (`.p-4.flex`), `class="…"` and the string literals in `class={…}`.
   */
  sortClasses?: (lists: string[]) => string[];
}

/**
 * Reprints BraceML source in a standard layout. Attributes, text and expressions
 * are kept exactly as written, so only the layout changes.
 */
export function format(input: string, options: FormatOptions = {}): string {
  const source = input.replace(/\r\n/g, '\n');
  const parseOptions = { filename: options.filename, allowUnknownTags: true, keepComments: true };
  const ast = parse(source, parseOptions);
  const printer = new Formatter(source, options);
  const output = printer.printList(ast.children, 0).join('\n');
  if (!output) return '';

  // never change what a template means; sorted classes are the same classes
  const sorted = !!options.sortClasses;
  if (shape(parse(output, parseOptions), sorted) !== shape(ast, sorted)) {
    throw new Error('BraceML formatter changed the template. Please report this as a bug.');
  }
  return output + '\n';
}

/** what the formatter must not change: the tree, with the comments of attribute groups, which have no node */
export function shape(ast: Template, sortedClasses: boolean): string {
  return JSON.stringify(ast, function (this: unknown, key, value) {
    if (key === 'syntax') return (value as { groupComments?: string[] } | null)?.groupComments?.length ? { groupComments: value.groupComments } : undefined;
    if (key === 'loc' || /Locs?$/.test(key)) return undefined;
    if (!sortedClasses) return value;
    if (key === 'classes') return [...(value as string[])].sort();
    // `class="…"` and the strings in `class={…}`
    const owner = this as { name?: unknown } | undefined;
    if (owner?.name === 'class' && (key === 'value' || key === 'expression') && typeof value === 'string') {
      return key === 'value' ? sortWords(value) : mapStrings(value, sortWords);
    }
    return value;
  });
}

const sortWords = (list: string) => list.split(/\s+/).filter(Boolean).sort().join(' ');

/**
 * Replaces the text of each string literal in an expression. Comments and regex literals are never
 * read as strings. A literal with a `{` or an escape in it, such as a template literal with `${…}`,
 * is left alone, and so is an expression that doesn't scan to its end.
 */
function mapStrings(expression: string, map: (text: string) => string): string {
  let out = '';
  let from = 0;
  const scan = walkCode(expression, 0, () => false, {
    literal(kind, start, end, holes) {
      if (kind !== 'string' && (kind !== 'template' || holes.length)) return;
      const text = expression.slice(start + 1, end - 1);
      if (/[{\\]/.test(text) || !text.trim()) return;
      out += expression.slice(from, start + 1) + map(text);
      from = end - 1;
    },
  });
  return scan.unclosed ? expression : out + expression.slice(from);
}

class Formatter {
  private readonly unit: string;
  private readonly base: string;
  private readonly width: number;
  private readonly sortClasses: FormatOptions['sortClasses'];

  constructor(
    private readonly src: string,
    options: FormatOptions,
  ) {
    this.unit = options.indent ?? '  ';
    this.base = options.baseIndent ?? '';
    this.width = options.printWidth ?? 100;
    this.sortClasses = options.sortClasses;
  }

  private pad(depth: number): string {
    return this.base + this.unit.repeat(depth);
  }

  private slice(node: { loc: { start: number; end: number } }): string {
    return this.src.slice(node.loc.start, node.loc.end).trimEnd();
  }

  /**
   * A string as written. A multi-line `'''` string is re-indented one level
   * deeper than the line it starts on, which keeps its value.
   */
  private text(node: Node, depth: number): string {
    // a language name before the quotes, `js'''`, stays on the first line
    const lang = node.type === 'Text' ? (node.lang ?? '') : '';
    const raw = this.slice(node).slice(lang.length);
    const delimiter = raw.startsWith('`') ? '`' : raw.slice(0, 3);
    if ((delimiter !== "'''" && delimiter !== '"""' && delimiter !== '`') || !raw.includes('\n')) return lang + raw;
    const lines = raw.split('\n');
    // `p \`a⏎b\`` is an inline text that holds a line break: only a text that opens at the end of its line is a block
    if (lines[0].slice(delimiter.length).trim()) return lang + raw;
    const indent = lines[lines.length - 1].slice(0, -delimiter.length);
    const inner = this.pad(depth + 1);
    const body = lines.slice(1, -1).map((line) => (line.trim() ? inner + line.slice(indent.length) : ''));
    return [lang + delimiter, ...body, inner + delimiter].join('\n');
  }

  printList(nodes: Node[], depth: number): string[] {
    const lines: string[] = [];
    nodes.forEach((node, i) => {
      const between = i > 0 ? this.src.slice(nodes[i - 1].loc.end, node.loc.start) : '';
      // a `//` comment stays at the end of the line it was on
      if (i > 0 && node.type === 'Comment' && node.style === 'line' && between && !between.includes('\n')) {
        lines[lines.length - 1] += ` ${this.slice(node)}`;
        return;
      }
      if (/\n[ \t]*\n/.test(between)) lines.push('');
      lines.push(...this.printNode(node, depth));
    });
    return lines;
  }

  private printNode(node: Node, depth: number): string[] {
    const pad = this.pad(depth);
    const close = `${pad}}`;
    switch (node.type) {
      case 'Comment':
        if (node.style === 'node' && node.node) {
          const [first, ...rest] = this.printNode(node.node, depth);
          return [`${pad}/-${first.slice(pad.length)}`, ...rest];
        }
        return [pad + this.slice(node)];
      case 'Text':
        return [pad + this.text(node, depth)];
      case 'Doctype':
        return [`${pad}doctype ${node.value}`];
      case 'Special':
        return [`${pad}@${node.kind}${node.expression ? ' ' + node.expression : ''}`];
      case 'Element':
        return this.printElement(node, depth);
      case 'If': {
        const out: string[] = [];
        node.branches.forEach((b, i) => {
          if (i === 0) out.push(`${pad}if ${b.test} {`);
          else if (b.test !== null) out.push(`${pad}} else if ${b.test} {`);
          else out.push(`${pad}} else {`);
          out.push(...this.printList(b.children, depth + 1));
        });
        return [...out, close];
      }
      case 'Switch': {
        const inner = this.pad(depth + 1);
        const out = [`${pad}switch ${node.subject} {`];
        for (const c of node.cases) {
          out.push(c.tests === null ? `${inner}default {` : `${inner}case ${c.tests.join(', ')} {`);
          out.push(...this.printList(c.children, depth + 2), `${inner}}`);
        }
        return [...out, close];
      }
      case 'Each': {
        const out = [`${pad}each ${node.header} {`, ...this.printList(node.children, depth + 1)];
        if (node.fallback) out.push(`${pad}} else {`, ...this.printList(node.fallback, depth + 1));
        return [...out, close];
      }
      case 'Await': {
        const named = (word: string, name: string | null) => (name ? `${word} ${name}` : word);
        const then = named('then', node.thenValue);
        const caught = named('catch', node.catchError);
        const out: string[] = [];
        if (node.pending) {
          out.push(`${pad}await ${node.expression} {`, ...this.printList(node.pending, depth + 1));
          if (node.then) out.push(`${pad}} ${then} {`);
        } else if (node.then) {
          out.push(`${pad}await ${node.expression} ${then} {`);
        } else {
          out.push(`${pad}await ${node.expression} ${caught} {`);
        }
        if (node.then) out.push(...this.printList(node.then, depth + 1));
        if (node.catch) {
          if (node.pending || node.then) out.push(`${pad}} ${caught} {`);
          out.push(...this.printList(node.catch, depth + 1));
        }
        return [...out, close];
      }
      case 'Key':
        return [`${pad}key ${node.expression} {`, ...this.printList(node.children, depth + 1), close];
      case 'Defer': {
        const named = (word: string, value: string | null) => (value ? `${word} ${value}` : word);
        const out = [`${pad}${named('defer', node.trigger)} {`, ...this.printList(node.children, depth + 1)];
        for (const word of ['placeholder', 'loading', 'error'] as const) {
          const branch = node[word];
          if (branch) out.push(`${pad}} ${named(word, branch.params)} {`, ...this.printList(branch.children, depth + 1));
        }
        return [...out, close];
      }
      case 'Snippet':
        return [`${pad}snippet ${node.signature} {`, ...this.printList(node.children, depth + 1), close];
    }
  }

  /** one sorted list per list, or the lists as they are when the sorter returns something else */
  private sort(lists: string[]): string[] {
    const sorted = this.sortClasses?.(lists);
    const same = (a: string, b: string) => sortWords(a) === sortWords(b);
    return sorted?.length === lists.length && sorted.every((list, i) => same(list, lists[i])) ? sorted : lists;
  }

  /** `.p-4#main.flex` → `.flex#main.p-4`: the classes are sorted and the id stays where it is */
  private sortSelector(el: ElementNode, selector: string): string {
    if (!this.sortClasses || el.classes.length < 2) return selector;
    const tag = selector.startsWith(el.name) ? el.name + (el.typeArguments ?? '') : '';
    const parts = selector.slice(tag.length).split(/(?=[.#])/);
    const sorted = this.sort([el.classes.join(' ')])[0].split(' ');
    let next = 0;
    return tag + parts.map((part) => (part.startsWith('.') ? `.${sorted[next++]}` : part)).join('');
  }

  /** `class="p-4 flex"` and the string literals in `class={…}` */
  private sortAttribute(attribute: Attribute, text: string): string {
    if (!this.sortClasses || !('name' in attribute) || attribute.name !== 'class') return text;
    if (attribute.kind === 'static') {
      const { value } = attribute;
      if (!value || value.includes('{') || !/\s/.test(value.trim())) return text;
      const at = text.lastIndexOf(value);
      return at === -1 ? text : text.slice(0, at) + this.sort([value])[0] + text.slice(at + value.length);
    }
    if (attribute.shorthand) return text;
    const at = text.indexOf(attribute.expression, text.indexOf('='));
    if (at === -1) return text;
    const sorted = mapStrings(attribute.expression, (list) => (/\s/.test(list.trim()) ? this.sort([list])[0] : list));
    return text.slice(0, at) + sorted + text.slice(at + attribute.expression.length);
  }

  /**
   * `p { 'a ' strong 'b' '.' }` stays on one line when it was written on one line, holds only
   * texts and elements that print on one line, and fits the width.
   */
  private oneLineBlock(el: ElementNode, depth: number, head: string): string | null {
    const children = el.children ?? [];
    if (el.syntax!.body !== 'block' || !children.length || this.src.slice(el.loc.start, el.loc.end).includes('\n')) return null;
    if (!children.every((c) => c.type === 'Text' || c.type === 'Element')) return null;
    if (el.attributes.some((a) => (a.kind === 'expression' && a.shorthand) || a.kind === 'attach') || el.syntax!.multilineGroup) return null;
    // a comment in the group needs the group: `div x={1} {` has no place for it
    if (el.syntax!.groupComments.length) return null;
    const parts = children.map((c) => this.printNode(c, 0).map((line) => line.trimStart()));
    if (parts.some((p) => p.length !== 1)) return null;
    const line = `${this.pad(depth)}${head} { ${parts.map((p) => p[0]).join(' ')} }`;
    return line.length <= this.width ? line : null;
  }

  /** the lines of `tag(` … `)`, with each comment where it was */
  private groupLines(el: ElementNode, attributes: string[]): string[] {
    const lines: string[] = [];
    let found = 0;
    for (let i = 0; i <= attributes.length; i++) {
      const from = i ? el.attributes[i - 1].loc.end : el.syntax!.selectorEnd;
      const between = /^(?:[\s(]|\/\/.*|\/\*[\s\S]*?\*\/)*/.exec(this.src.slice(from))![0];
      for (const comment of between.matchAll(/\/\/.*|\/\*[\s\S]*?\*\//g)) {
        // one written after an attribute stays on its line
        if (i && !between.slice(0, comment.index).includes('\n')) lines[lines.length - 1] += ` ${comment[0].trimEnd()}`;
        else lines.push(comment[0].trimEnd());
        found++;
      }
      if (i < attributes.length) lines.push(attributes[i]);
    }
    // if one is somewhere else, they all go first, so that none is lost
    return found === el.syntax!.groupComments.length ? lines : [...el.syntax!.groupComments, ...attributes];
  }

  private printElement(el: ElementNode, depth: number): string[] {
    const pad = this.pad(depth);
    const syntax = el.syntax!;
    const selector = this.sortSelector(el, this.src.slice(el.loc.start, syntax.selectorEnd));
    const attributes = el.attributes.map((a) => this.sortAttribute(a, this.src.slice(a.loc.start, a.loc.end)));
    const children = el.children ?? [];

    let suffix = '';
    let after: string[] = [];
    if (syntax.body === 'text') {
      suffix = ` ${this.text(children[0], depth)}`;
    } else if (syntax.body === 'chain') {
      const [first, ...rest] = this.printNode(children[0], depth);
      suffix = ` > ${first.slice(pad.length)}`;
      after = rest;
    } else if (syntax.body === 'block') {
      suffix = children.length ? ' {' : ' {}';
      if (children.length) after = [...this.printList(children, depth + 1), `${pad}}`];
    }

    const inline = [selector, ...attributes].join(' ');
    const oneLine = this.oneLineBlock(el, depth, inline);
    if (oneLine) return [oneLine];
    const firstLine = (inline + suffix).split('\n')[0];
    // an unquoted `href=a,b,` is fine in a head, but a group reads its trailing comma as a separator
    const commas = attributes.some((a) => /^,|,$/.test(a));
    const tooWide = attributes.length > 1 && pad.length + firstLine.length > this.width && !commas;
    if (syntax.groupComments.length || (attributes.length && (syntax.multilineGroup || tooWide))) {
      const inner = this.pad(depth + 1);
      const group = this.groupLines(el, attributes).map((line) => inner + line);
      return [`${pad}${selector}(`, ...group, `${pad})${suffix}`, ...after];
    }
    // the `{src}` shorthand is only read inside a group
    if (el.attributes.some((a) => a.kind === 'expression' && a.shorthand)) {
      return [`${pad}${selector}(${attributes.join(' ')})${suffix}`, ...after];
    }
    return [pad + inline + suffix, ...after];
  }
}
