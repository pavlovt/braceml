import { parse, skipBalanced, splitSnippetSignature, walkCode } from '@braceml/core';
import type { Loc, Node, Template } from '@braceml/core';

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
  /** declared as a shorthand property of a pattern, `@const { name } = row`: the key is read from `name` too */
  shorthand?: boolean;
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
      for (const { name, start, shorthand } of declaredIn(node, source)) {
        bindings.push({ name, start, shorthand, scope: list, node, kind: node.type === 'Snippet' ? 'snippet' : 'const' });
      }
      childLists(node).forEach(visit);
    }
  };
  visit(ast.children);
  return bindings;
}

/** The names a snippet or `@const` node adds to the list it's in. */
function declaredIn(node: Node, source: string): { name: string; start: number; shorthand?: boolean }[] {
  if (node.type === 'Snippet') {
    const m = /^snippet\s+([\w$]+)/.exec(source.slice(node.loc.start, node.loc.end));
    return m ? [{ name: m[1], start: node.loc.start + m[0].length - m[1].length }] : [];
  }
  if (node.type === 'Special' && node.kind === 'const') {
    const text = source.slice(node.loc.start, node.loc.end);
    const m = /^@const\s+/.exec(text);
    if (!m) return [];
    // `@const total: number = 1` and `@const { a, b }: Row = row`: the type is not a name
    const eq = topLevelIndex(text, '=', m[0].length);
    const pattern = text.slice(m[0].length, eq === -1 ? text.length : eq);
    return patternNames(pattern).map(({ name, at, shorthand }) => ({ name, start: node.loc.start + m[0].length + at, shorthand }));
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

/**
 * The names a binding pattern declares, with their offsets in it: `item`, `{ id, name: n = fallback, ...rest }` and
 * `[a, , b = 1]`. Only the first pattern of `pattern` is read, so a type after it (`total: number`) and the default of a
 * name (`fallback` in `{ a = fallback }`) bind nothing, and neither does the key of `{ key: value }`.
 */
function patternNames(pattern: string): { name: string; at: number; shorthand?: boolean }[] {
  return readPattern(pattern).names;
}

/** `patternNames`, and the spans of the default values, which are expressions that use names */
function readPattern(pattern: string): { names: { name: string; at: number; shorthand?: boolean }[]; defaults: [number, number][] } {
  const names: { name: string; at: number; shorthand?: boolean }[] = [];
  const defaults: [number, number][] = [];
  let i = 0;
  const space = (): void => {
    while (i < pattern.length && /\s/.test(pattern[i])) i++;
  };
  const identifier = (): { name: string; at: number } | null => {
    IDENTIFIER.lastIndex = i;
    const m = IDENTIFIER.exec(pattern);
    return m ? { name: m[0], at: i } : null;
  };
  /** after a name: an optional `= default`, up to the `,` or the closer that ends this one */
  const skipDefault = (): void => {
    space();
    if (pattern[i] !== '=') return;
    const from = i + 1;
    const r = walkCode(pattern, from, (j, depth) => depth === 0 && /[,}\])]/.test(pattern[j]));
    i = Math.max(r.end, from);
    defaults.push([from, i]);
  };
  /** a key that is not a name: a string, a number or `[computed]` */
  const skipKey = (): void => {
    if (pattern[i] === '[') {
      const r = skipBalanced(pattern, i);
      i = r.unclosed ? pattern.length : r.end;
    } else if (/[\d.]/.test(pattern[i] ?? '')) {
      while (/[\w.]/.test(pattern[i] ?? '')) i++;
    } else {
      let end = pattern.length;
      walkCode(pattern, i, () => {}, {
        literal: (_kind, _start, to) => {
          end = to;
          return true;
        },
      });
      i = end;
    }
  };
  const target = (): void => {
    space();
    if (pattern[i] === '{') object();
    else if (pattern[i] === '[') array();
    else {
      const name = identifier();
      if (name) {
        names.push(name);
        i += name.name.length;
      }
    }
  };
  const object = (): void => {
    i++;
    for (;;) {
      space();
      if (i >= pattern.length) return;
      if (pattern[i] === '}') {
        i++;
        return;
      }
      if (pattern.startsWith('...', i)) {
        i += 3;
        target();
      } else {
        const key = identifier();
        if (key) i += key.name.length;
        else skipKey();
        space();
        if (pattern[i] === ':') {
          i++;
          target();
        } else if (key) names.push({ ...key, shorthand: true });
        skipDefault();
      }
      space();
      if (pattern[i] === ',') i++;
      else if (pattern[i] !== '}') return;
    }
  };
  const array = (): void => {
    i++;
    for (;;) {
      space();
      if (i >= pattern.length) return;
      if (pattern[i] === ']') {
        i++;
        return;
      }
      if (pattern[i] === ',') {
        i++;
        continue;
      }
      if (pattern.startsWith('...', i)) i += 3;
      target();
      skipDefault();
      space();
      if (pattern[i] === ',') i++;
      else if (pattern[i] !== ']') return;
    }
  };
  target();
  return { names, defaults };
}

/**
 * Where `binding` is used, not counting its declaration. A nested list that declares the same
 * name again, or a block whose items or parameters have that name, hides it.
 */
export function findReferences(binding: Binding, source: string): number[] {
  return findUses(binding, source).map((use) => use.at);
}

/**
 * The same, with `shorthand` set for a use that is a shorthand property, `{ name }`: renaming it must keep the key,
 * as `{ name: other }`.
 */
export function findUses(binding: Binding, source: string): { at: number; shorthand: boolean }[] {
  const found: { at: number; shorthand: boolean }[] = [];
  const visitList = (list: Node[], root: boolean): void => {
    // a nested list with its own snippet or `@const` of this name shadows this one
    if (!root && list.some((n) => declaredIn(n, source).some((d) => d.name === binding.name))) return;
    for (const node of list) visitNode(node);
  };
  const visitNode = (node: Node): void => {
    for (const [start, end] of codeRanges(node, binding.name)) found.push(...identifiersIn(source, start, end, binding.name));
    for (const list of childLists(node)) {
      if (!localNames(node, list).has(binding.name)) visitList(list, false);
    }
  };
  visitList(binding.scope, true);
  return found.filter((use) => use.at !== binding.start).sort((a, b) => a.at - b.at);
}

/**
 * The stretches of a node's own source, not its children's, that hold expressions, read from
 * the spans the parser records. `name` is the name being looked for, so a header that declares
 * it again is left out.
 */
function codeRanges(node: Node, name: string): [number, number][] {
  const ranges: [number, number][] = [];
  const add = (...locs: (Loc | undefined)[]): void => {
    for (const l of locs) if (l) ranges.push([l.start, l.end]);
  };
  const declares = (pattern: string | null): boolean => !!pattern && patternNames(pattern).some((p) => p.name === name);
  switch (node.type) {
    case 'Element':
      for (const a of node.attributes) {
        if (a.kind === 'static') add(...(a.expressionLocs ?? []));
        else add(a.expressionLoc);
      }
      break;
    case 'Text':
      add(...(node.expressionLocs ?? []));
      break;
    case 'Special': {
      const l = node.expressionLoc;
      if (!l) break;
      if (node.kind !== 'const') add(l);
      else {
        // the value of `@const x = value` and the defaults of `@const { a = fallback } = value`; the names are declarations
        const eq = topLevelIndex(node.expression, '=', 0);
        const pattern = node.expression.slice(0, eq === -1 ? undefined : eq);
        for (const [from, to] of readPattern(pattern).defaults) ranges.push([l.start + from, l.start + to]);
        if (eq !== -1) ranges.push([l.start + eq + 1, l.end]);
      }
      break;
    }
    case 'If':
      add(...node.branches.map((b) => b.testLoc));
      break;
    case 'Switch':
      add(node.subjectLoc, ...node.cases.map((c) => c.testsLoc));
      break;
    case 'Key':
      add(node.expressionLoc);
      break;
    case 'Defer':
      add(node.triggerLoc, node.placeholder?.paramsLoc, node.loading?.paramsLoc, node.error?.paramsLoc);
      break;
    case 'Each': {
      const l = node.headerLoc;
      if (!l) break;
      // `each items as item`: when the pattern declares the name, only the collection refers to it
      if (declares(node.pattern) || declares(node.index)) ranges.push([l.start, l.start + node.collection.length]);
      else add(l);
      break;
    }
    case 'Await':
      add(node.expressionLoc);
      if (!declares(node.thenValue) && !declares(node.catchError)) add(node.thenValueLoc, node.catchErrorLoc);
      break;
  }
  return ranges;
}

/**
 * the uses of `name` as an identifier between `start` and `end`, skipping strings, comments, regex literals, `.name` and
 * the key of an object literal, `{ name: 1 }`
 */
function identifiersIn(source: string, start: number, end: number, name: string): { at: number; shorthand: boolean }[] {
  const found: { at: number; shorthand: boolean }[] = [];
  /** the brackets that are open at the walk */
  const open: string[] = [];
  const sideOf = (i: number, step: -1 | 1): string => {
    let j = i + step;
    while (j >= start && j < end && /\s/.test(source[j])) j += step;
    return j >= start && j < end ? source[j] : '';
  };
  walkCode(
    source,
    start,
    (i) => {
      const c = source[i];
      if ('([{'.includes(c)) open.push(c);
      else if (')]}'.includes(c)) open.pop();
      if (!/[A-Za-z_$]/.test(c) || (i > 0 && /[\w$]/.test(source[i - 1]))) return;
      IDENTIFIER.lastIndex = i;
      const m = IDENTIFIER.exec(source);
      if (!m) return;
      const before = source.slice(Math.max(0, i - 3), i).trimEnd();
      const member = before.endsWith('.') && !before.endsWith('...');
      if (m[0] !== name || member || i + name.length > end) return;
      const previous = sideOf(i, -1);
      const next = sideOf(i + name.length - 1, 1);
      // an identifier after `{` or `,` inside braces is a property of an object literal: with a `:` after it, the key,
      // and with a `,` or `}`, a shorthand that is a use of the name
      const property = open[open.length - 1] === '{' && (previous === '{' || previous === ',');
      if (property && next === ':') return;
      found.push({ at: i, shorthand: property && (next === ',' || next === '}') });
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

/** index of the bracket that closes the one at `open`, or -1 */
export function matchingClose(source: string, open: number): number {
  const r = skipBalanced(source, open);
  return r.unclosed ? -1 : r.end - 1;
}

/** index of `char` outside brackets, strings, comments and regex literals, from `from`, or -1 */
function topLevelIndex(text: string, char: string, from: number): number {
  // an `=` that starts `==` or `=>` or ends `==`, `!=`, `<=` or `>=` is not an assignment
  const r = walkCode(text, from, (i, depth) => depth === 0 && text[i] === char && !'=>'.includes(text[i + 1] ?? '') && !'=!<>'.includes(text[i - 1] ?? ''));
  return r.unclosed || r.end >= text.length ? -1 : r.end;
}

function splitTopLevel(text: string): string[] {
  const parts: string[] = [];
  let last = 0;
  let angle = 0;
  walkCode(text, 0, (i, depth) => {
    if (depth > 0) return;
    const c = text[i];
    if (c === '<') angle++;
    else if (c === '>' && text[i - 1] !== '=' && angle > 0) angle--;
    else if (c === ',' && angle === 0) {
      parts.push(text.slice(last, i));
      last = i + 1;
    }
  });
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
