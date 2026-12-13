import { parse, skipBalanced, splitSnippetSignature, walkCode } from '@braceml/core';
import type { Attribute, Node, Template } from '@braceml/core';

/**
 * Names a template declares and where they're used, read from the BraceML AST. Offsets are
 * relative to the region's source. Expressions are strings in the AST, so their identifiers
 * are found with a light scan: string literals are skipped and `a.name` isn't `name`.
 */

/** a snippet name or an `@const` name */
export interface Binding {
  name: string;
  kind: 'snippet' | 'const';
  /** offset of the name where it's declared */
  start: number;
  /** the node list it's visible in */
  scope: Node[];
  /** the snippet or `@const` node */
  node: Node;
}

const IDENTIFIER = /[A-Za-z_$][\w$]*/y;

/** Parses leniently: a template with errors still gets navigation for the parts that parse. */
export function parseLenient(source: string): Template {
  return parse(source, { allowUnknownTags: true, keepComments: true, errors: [] });
}

export function childLists(node: Node): Node[][] {
  switch (node.type) {
    case 'Element':
      return node.children ? [node.children] : [];
    case 'If':
      return node.branches.map((b) => b.children);
    case 'Switch':
      return node.cases.map((c) => c.children);
    case 'Each':
      return node.fallback ? [node.children, node.fallback] : [node.children];
    case 'Await':
      return [node.pending, node.then, node.catch].filter((x): x is Node[] => x !== null);
    case 'Key':
    case 'Snippet':
      return [node.children];
    case 'Defer':
      return [node.children, node.placeholder?.children, node.loading?.children, node.error?.children].filter((x) => x !== undefined);
    default:
      return [];
  }
}

/** Every snippet and `@const` in the template, with the node list each one is visible in. */
export function findBindings(ast: Template, source: string): Binding[] {
  const bindings: Binding[] = [];
  const visit = (list: Node[]): void => {
    for (const node of list) {
      for (const { name, start } of declaredIn(node, source)) {
        bindings.push({ name, start, scope: list, node, kind: node.type === 'Snippet' ? 'snippet' : 'const' });
      }
      childLists(node).forEach(visit);
    }
  };
  visit(ast.children);
  return bindings;
}

/** The names a snippet or `@const` node adds to the list it's in. */
function declaredIn(node: Node, source: string): { name: string; start: number }[] {
  if (node.type === 'Snippet') {
    const m = /^snippet\s+([\w$]+)/.exec(source.slice(node.loc.start, node.loc.end));
    return m ? [{ name: m[1], start: node.loc.start + m[0].length - m[1].length }] : [];
  }
  if (node.type === 'Special' && node.kind === 'const') {
    const text = source.slice(node.loc.start, node.loc.end);
    const m = /^@const\s+/.exec(text);
    if (!m) return [];
    const eq = topLevelIndex(text, '=', m[0].length);
    const pattern = text.slice(m[0].length, eq === -1 ? text.length : eq);
    return patternNames(pattern).map(({ name, at }) => ({ name, start: node.loc.start + m[0].length + at }));
  }
  return [];
}

/** Names a node declares for its children: `each` items, snippet parameters, `then` / `catch` values. */
function localNames(node: Node, list: Node[]): Set<string> {
  const names = new Set<string>();
  const add = (pattern: string | null) => pattern && patternNames(pattern).forEach(({ name }) => names.add(name));
  if (node.type === 'Each' && list === node.children) {
    add(node.pattern);
    add(node.index);
  } else if (node.type === 'Snippet') {
    const { params, generics } = splitSnippetSignature(node.signature);
    for (const param of splitTopLevel(params)) add(paramPattern(param));
    if (generics) for (const g of splitTopLevel(generics)) add(/^\s*([\w$]+)/.exec(g)?.[1] ?? null);
  } else if (node.type === 'Await') {
    if (list === node.then) add(node.thenValue);
    if (list === node.catch) add(node.catchError);
  }
  return names;
}

/** `a: string`, `{ id, name }: Row`, `b = 1` → the part that names the parameter */
function paramPattern(param: string): string {
  const p = param.trim().replace(/^\.\.\./, '');
  if (p.startsWith('{') || p.startsWith('[')) return p.slice(0, matchingClose(p, 0) + 1);
  return /^[\w$]+/.exec(p)?.[0] ?? '';
}

/** identifiers a destructuring pattern binds, with their offsets in it */
function patternNames(pattern: string): { name: string; at: number }[] {
  const names: { name: string; at: number }[] = [];
  for (const m of pattern.matchAll(/[A-Za-z_$][\w$]*/g)) {
    const after = pattern.slice(m.index + m[0].length);
    // `{ key: value }`: the key isn't bound
    if (/^\s*:/.test(after)) continue;
    names.push({ name: m[0], at: m.index });
  }
  return names;
}

/**
 * Where `binding` is used, not counting its declaration. A nested list that declares the same
 * name again, or a block whose items or parameters have that name, hides it.
 */
export function findReferences(binding: Binding, source: string): number[] {
  const found: number[] = [];
  const visitList = (list: Node[], root: boolean): void => {
    // a nested list with its own snippet or `@const` of this name shadows this one
    if (!root && list.some((n) => declaredIn(n, source).some((d) => d.name === binding.name))) return;
    for (const node of list) visitNode(node);
  };
  const visitNode = (node: Node): void => {
    for (const [start, end] of codeRanges(node, source, binding.name)) {
      for (const at of identifiersIn(source, start, end, binding.name)) found.push(at);
    }
    for (const list of childLists(node)) {
      if (!localNames(node, list).has(binding.name)) visitList(list, false);
    }
  };
  visitList(binding.scope, true);
  return found.filter((at) => at !== binding.start).sort((a, b) => a - b);
}

/**
 * The stretches of a node's own source, not its children's, that hold expressions. `name` is
 * the name being looked for, so a header that declares it again is left out.
 */
function codeRanges(node: Node, source: string, name: string): [number, number][] {
  switch (node.type) {
    case 'Element':
      return node.attributes.flatMap((a) => attributeRanges(a, source));
    case 'Text':
      return braceRanges(source, node.loc.start, node.loc.end);
    case 'Special': {
      const text = source.slice(node.loc.start, node.loc.end);
      const head = /^@\w+\s*/.exec(text)?.[0].length ?? 0;
      if (node.kind !== 'const') return [[node.loc.start + head, node.loc.end]];
      // the value of `@const x = value`; the name itself is the declaration
      const eq = topLevelIndex(text, '=', head);
      return eq === -1 ? [] : [[node.loc.start + eq + 1, node.loc.end]];
    }
    case 'Snippet':
    case 'Comment':
    case 'Doctype':
      return [];
    case 'Each': {
      // `each items as item`: when the pattern declares the name, only the collection refers to it
      const gaps = headerGaps(node, source);
      if (!patternNames(`${node.pattern},${node.index ?? ''}`).some((p) => p.name === name)) return gaps;
      const at = source.indexOf(node.collection, node.loc.start);
      return at === -1 ? [] : [[at, at + node.collection.length]];
    }
    case 'Await': {
      const at = source.indexOf(node.expression, node.loc.start);
      const own = at === -1 ? [] : ([[at, at + node.expression.length]] as [number, number][]);
      return [node.thenValue, node.catchError].some((v) => v && patternNames(v).some((p) => p.name === name))
        ? own
        : headerGaps(node, source);
    }
    default:
      return headerGaps(node, source);
  }
}

function attributeRanges(attribute: Attribute, source: string): [number, number][] {
  const { start, end } = attribute.loc;
  if (attribute.kind === 'static') {
    const eq = source.indexOf('=', start);
    return eq === -1 || eq >= end ? [] : braceRanges(source, eq + 1, end);
  }
  // after the `=` of `name={value}`, so the name itself isn't searched
  const from = attribute.kind === 'expression' && !attribute.shorthand ? source.indexOf('=', start) + 1 : start;
  const at = source.indexOf(attribute.expression, from);
  return at === -1 || at >= end ? [] : [[at, at + attribute.expression.length]];
}

/** a block's own text: its keywords and headers, between its children */
function headerGaps(node: Node, source: string): [number, number][] {
  const children = childLists(node)
    .flat()
    .sort((a, b) => a.loc.start - b.loc.start);
  const gaps: [number, number][] = [];
  let at = node.loc.start;
  for (const child of children) {
    if (child.loc.start > at) gaps.push([at, child.loc.start]);
    at = Math.max(at, child.loc.end);
  }
  if (node.loc.end > at) gaps.push([at, node.loc.end]);
  return gaps;
}

/** the insides of every `{…}` in quoted text between `start` and `end` */
function braceRanges(source: string, start: number, end: number): [number, number][] {
  const ranges: [number, number][] = [];
  for (let i = start; i < end; i++) {
    if (source[i] === '\\') i++;
    else if (source[i] === '{') {
      const r = skipBalanced(source, i, end);
      if (r.unclosed) break;
      ranges.push([i + 1, r.end - 1]);
      i = r.end - 1;
    }
  }
  return ranges;
}

/** offsets of `name` as an identifier between `start` and `end`, skipping strings, comments, regex literals and `.name` */
function identifiersIn(source: string, start: number, end: number, name: string): number[] {
  const found: number[] = [];
  walkCode(
    source,
    start,
    (i) => {
      if (!/[A-Za-z_$]/.test(source[i]) || (i > 0 && /[\w$]/.test(source[i - 1]))) return;
      IDENTIFIER.lastIndex = i;
      const m = IDENTIFIER.exec(source);
      if (!m) return;
      const before = source.slice(Math.max(0, i - 3), i).trimEnd();
      const member = before.endsWith('.') && !before.endsWith('...');
      if (m[0] === name && !member && i + name.length <= end) found.push(i);
    },
    {
      to: end,
      // the code in a template literal's `${…}` holes
      literal(kind, _start, _end, holes) {
        if (kind === 'template') for (const [open, close] of holes) found.push(...identifiersIn(source, open, close, name));
      },
    },
  );
  return found;
}

function skipString(source: string, i: number, end: number): number {
  const quote = source[i];
  for (let j = i + 1; j < end; j++) {
    if (source[j] === '\\') j++;
    else if (source[j] === quote) return j + 1;
  }
  return end;
}

/** index of the bracket that closes the one at `open`, or -1 */
export function matchingClose(source: string, open: number): number {
  const pairs: Record<string, string> = { '{': '}', '[': ']', '(': ')' };
  const stack: string[] = [];
  for (let i = open; i < source.length; i++) {
    const c = source[i];
    if (c === "'" || c === '"' || c === '`') {
      i = skipString(source, i, source.length) - 1;
    } else if (pairs[c]) stack.push(pairs[c]);
    else if (c === stack[stack.length - 1]) {
      stack.pop();
      if (stack.length === 0) return i;
    }
  }
  return -1;
}

/** index of `char` outside brackets and strings, from `from`, or -1 */
function topLevelIndex(text: string, char: string, from: number): number {
  for (let i = from; i < text.length; i++) {
    const c = text[i];
    if (c === "'" || c === '"' || c === '`') i = skipString(text, i, text.length) - 1;
    else if (c === '{' || c === '[' || c === '(') {
      const close = matchingClose(text, i);
      if (close === -1) return -1;
      i = close;
    } else if (c === char && text[i + 1] !== '=' && text[i - 1] !== '=') return i;
  }
  return -1;
}

function splitTopLevel(text: string): string[] {
  const parts: string[] = [];
  let last = 0;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (c === "'" || c === '"' || c === '`') i = skipString(text, i, text.length) - 1;
    else if (c === '{' || c === '[' || c === '(' || c === '<') {
      const close = c === '<' ? text.indexOf('>', i) : matchingClose(text, i);
      if (close === -1) break;
      i = close;
    } else if (c === ',') {
      parts.push(text.slice(last, i));
      last = i + 1;
    }
  }
  parts.push(text.slice(last));
  return parts.filter((p) => p.trim());
}

/** The binding that the identifier at `offset` declares or refers to. */
export function bindingAt(ast: Template, source: string, offset: number): Binding | undefined {
  const word = wordAt(source, offset);
  if (!word) return undefined;
  const candidates = findBindings(ast, source).filter((b) => b.name === word.text);
  return (
    candidates.find((b) => b.start === word.start) ??
    candidates.find((b) => findReferences(b, source).includes(word.start))
  );
}

/** the identifier around `offset` */
export function wordAt(source: string, offset: number): { text: string; start: number } | undefined {
  let start = offset;
  let end = offset;
  while (start > 0 && /[\w$]/.test(source[start - 1])) start--;
  while (end < source.length && /[\w$]/.test(source[end])) end++;
  const text = source.slice(start, end);
  return /^[A-Za-z_$]/.test(text) ? { text, start } : undefined;
}

/** The component element whose tag name is at `offset`. */
export function componentAt(ast: Template, offset: number): { name: string; start: number } | undefined {
  let found: { name: string; start: number } | undefined;
  walkNodes(ast.children, (node) => {
    if (node.type === 'Element' && node.component && offset >= node.loc.start && offset <= node.loc.start + node.name.length) {
      found = { name: node.name, start: node.loc.start };
    }
  });
  return found;
}

/** the tag-name offset of every element named `name` */
export function componentUses(ast: Template, name: string): number[] {
  const uses: number[] = [];
  walkNodes(ast.children, (node) => {
    if (node.type === 'Element' && node.component && node.name === name) uses.push(node.loc.start);
  });
  return uses;
}

export function walkNodes(list: Node[], visit: (node: Node) => void): void {
  for (const node of list) {
    visit(node);
    if (node.type === 'Comment' && node.node) walkNodes([node.node], visit);
    for (const child of childLists(node)) walkNodes(child, visit);
  }
}
