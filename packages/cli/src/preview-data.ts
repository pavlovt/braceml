/**
 * Sample data for `braceml preview` when nobody wrote any: what the template reads is worked
 * out from the template itself, and each name gets a value that looks like real data. It is
 * static analysis of the expressions, not an evaluation of them, so it runs nothing.
 */
import { existsSync, writeFileSync } from 'node:fs';
import { dirname, join, parse as parsePath, resolve } from 'node:path';
import { findTemplates, fileKind, parse, parseProps, splitEachHeader, splitInterpolation, splitList, splitSnippetSignature, walk } from '@braceml/core';
import type { MarkdownConverter, Node } from '@braceml/core';

export interface InferredData {
  /** a value for each name the template reads, which can be written as JSON */
  data: Record<string, unknown>;
  /** names the template calls: the preview gives each a function */
  functions: string[];
}

/** what the template does with a value, as far as it shows */
interface Shape {
  props: Map<string, Shape>;
  item?: Shape;
  kinds: Set<'array' | 'object' | 'string' | 'number' | 'boolean' | 'function'>;
  literals: (string | number)[];
  /** read by a key that another value gives, as in `cells[column.key]` */
  keyed?: { key: Shape; keyName: string; value: Shape };
  /** only tested, never typed: `if x` */
  truthy?: boolean;
  /** the text it is used as, such as an address */
  hint?: 'url';
}

const shape = (): Shape => ({ props: new Map(), kinds: new Set(), literals: [] });

const KEYWORDS = new Set(
  ('true false null undefined typeof instanceof in of new void await async function return this var let const if else delete yield ' +
    'NaN Infinity children').split(' '),
);
const ARRAY_METHODS = new Set(['map', 'filter', 'find', 'findIndex', 'findLast', 'some', 'every', 'forEach', 'reduce', 'flatMap', 'join', 'sort', 'push']);
/** the methods whose callback receives an item of the array */
const ITEM_CALLBACKS = new Set(['map', 'filter', 'find', 'findIndex', 'findLast', 'some', 'every', 'forEach', 'flatMap', 'sort']);
const KEEPS_SHAPE = new Set(['filter', 'sort', 'slice']);
const STRING_METHODS = new Set(['toLowerCase', 'toUpperCase', 'trim', 'trimStart', 'trimEnd', 'startsWith', 'endsWith', 'split', 'replace', 'replaceAll', 'padStart', 'padEnd', 'charAt', 'localeCompare', 'match', 'normalize']);
const NUMBER_METHODS = new Set(['toFixed', 'toPrecision']);
/** on strings and on arrays: no conclusion from them */
const EITHER_METHODS = new Set(['includes', 'indexOf', 'slice', 'at', 'concat', 'lastIndexOf', 'toString', 'toLocaleString', 'valueOf']);

const BOOLEAN_ATTRIBUTES = /^(disabled|checked|hidden|readonly|required|selected|open|multiple|autofocus|inert|aria-(pressed|expanded|checked|selected|hidden|busy|disabled|current|invalid|required))$/;
const NUMBER_ATTRIBUTES = /^(tabindex|rows|cols|colspan|rowspan|min|max|step|width|height|maxlength|minlength|size|value-now)$/;
const URL_ATTRIBUTES = /^(href|src|action|srcset|poster|cite|data)$/;

interface Token {
  kind: 'id' | 'num' | 'str' | 'op';
  text: string;
  /** a string's value */
  value?: string;
}

const PUNCTUATION = ['...', '===', '!==', '?.', '->', '=>', '==', '!=', '>=', '<=', '&&', '||', '??'];

/** An expression as tokens. Template literals are strings, but the code in their `${}` parts is returned too. */
function tokenize(code: string, inner: string[]): Token[] {
  const tokens: Token[] = [];
  let i = 0;
  while (i < code.length) {
    const c = code[i];
    if (/\s/.test(c)) {
      i++;
    } else if (c === '"' || c === "'" || c === '`') {
      let j = i + 1;
      let value = '';
      for (; j < code.length && code[j] !== c; j++) {
        if (code[j] === '\\') j++;
        else if (c === '`' && code[j] === '$' && code[j + 1] === '{') {
          let depth = 1;
          const from = j + 2;
          for (j = from; j < code.length && depth; j++) depth += code[j] === '{' ? 1 : code[j] === '}' ? -1 : 0;
          inner.push(code.slice(from, j - 1));
          j--;
        } else value += code[j];
      }
      tokens.push({ kind: 'str', text: code.slice(i, j + 1), value });
      i = j + 1;
    } else if (c === '/' && code[i + 1] === '/') {
      i = code.indexOf('\n', i) === -1 ? code.length : code.indexOf('\n', i);
    } else if (c === '/' && code[i + 1] === '*') {
      const end = code.indexOf('*/', i + 2);
      i = end === -1 ? code.length : end + 2;
    } else if (/[0-9]/.test(c) || (c === '.' && /[0-9]/.test(code[i + 1] ?? ''))) {
      const m = /^(0[xXbBoO][\da-fA-F_]+|[\d_]*\.?\d[\d_]*(?:[eE][+-]?\d+)?n?)/.exec(code.slice(i));
      const text = m?.[0] ?? c;
      tokens.push({ kind: 'num', text });
      i += text.length;
    } else if (/[\p{ID_Start}_$]/u.test(c)) {
      let j = i + 1;
      while (j < code.length && /[\p{ID_Continue}$‌‍]/u.test(code[j])) j++;
      tokens.push({ kind: 'id', text: code.slice(i, j) });
      i = j;
    } else {
      const op = PUNCTUATION.find((p) => code.startsWith(p, i)) ?? c;
      // `a?.5:1` is a conditional
      if (op === '?.' && /[0-9]/.test(code[i + 2] ?? '')) tokens.push({ kind: 'op', text: '?' });
      else tokens.push({ kind: 'op', text: op });
      i += op === '?.' && /[0-9]/.test(code[i + 2] ?? '') ? 1 : op.length;
    }
  }
  return tokens;
}

const isOp = (t: Token | undefined, text: string) => t?.kind === 'op' && t.text === text;

/** Index of the bracket that closes the one at `open`, or the end. */
function closing(tokens: Token[], open: number): number {
  let depth = 0;
  for (let i = open; i < tokens.length; i++) {
    const t = tokens[i];
    if (t.kind !== 'op') continue;
    if ('([{'.includes(t.text)) depth++;
    else if (')]}'.includes(t.text) && --depth === 0) return i;
  }
  return tokens.length;
}

/** The tokens of a call's arguments, one list for each. */
function splitArguments(tokens: Token[]): Token[][] {
  const out: Token[][] = [];
  let depth = 0;
  let start = 0;
  tokens.forEach((t, i) => {
    if (t.kind !== 'op') return;
    if ('([{'.includes(t.text)) depth++;
    else if (')]}'.includes(t.text)) depth--;
    else if (t.text === ',' && depth === 0) {
      out.push(tokens.slice(start, i));
      start = i + 1;
    }
  });
  out.push(tokens.slice(start));
  return out.filter((a) => a.length);
}

class Analysis {
  readonly roots = new Map<string, Shape>();
  readonly functions = new Set<string>();
  /** names that are not the data's: snippets, and what a render calls */
  readonly reserved = new Set<string>();
  private scopes: Map<string, Shape>[] = [];

  push(locals: Map<string, Shape> = new Map()): Map<string, Shape> {
    this.scopes.push(locals);
    return locals;
  }
  pop(): void {
    this.scopes.pop();
  }
  get depth(): number {
    return this.scopes.length;
  }
  /** leaves the scopes of `@const`s declared since `depth` */
  truncate(depth: number): void {
    this.scopes.length = depth;
  }

  /** the shape of a name, or null for a name that isn't the data's */
  private lookup(name: string): Shape | null {
    for (let i = this.scopes.length - 1; i >= 0; i--) {
      const found = this.scopes[i].get(name);
      if (found) return found;
    }
    if (KEYWORDS.has(name) || this.reserved.has(name) || name.startsWith('$') || name in globalThis) return null;
    let root = this.roots.get(name);
    if (!root) this.roots.set(name, (root = shape()));
    return root;
  }

  /** What an expression reads, as far as it can be told. `attribute` is the attribute it is the value of. */
  expression(code: string, attribute?: string): Shape | null {
    const inner: string[] = [];
    const tokens = tokenize(code, inner);
    const leaf = this.scan(tokens, attribute);
    for (const part of inner) this.expression(part);
    return leaf;
  }

  /** The shape the whole list is, if it is a single chain such as `a.b[0].c`. */
  private scan(tokens: Token[], attribute?: string): Shape | null {
    let whole: Shape | null = null;
    const stack: string[] = [];
    let i = 0;
    while (i < tokens.length) {
      const t = tokens[i];
      const prev = tokens[i - 1];
      if (t.kind === 'op') {
        if ('([{'.includes(t.text)) stack.push(t.text);
        else if (')]}'.includes(t.text)) stack.pop();
        // an arrow function's parameters: `(a, b) =>` or `a =>`
        if (t.text === '(') {
          const end = closing(tokens, i);
          if (isOp(tokens[end + 1], '=>')) {
            i = this.arrow(tokens, i + 1, end, end + 2, null);
            continue;
          }
        }
        if (t.text === '->') {
          // a filter: `x -> f(a)` calls the function f
          const name = tokens[i + 1];
          if (name?.kind === 'id') {
            this.markFunction(name.text);
            i += 2;
            continue;
          }
        }
        i++;
        continue;
      }
      if (t.kind !== 'id' || isOp(prev, '.') || isOp(prev, '?.') || KEYWORDS.has(t.text)) {
        i++;
        continue;
      }
      if (isOp(tokens[i + 1], '=>')) {
        i = this.arrow(tokens, i, i + 1, i + 2, null);
        continue;
      }
      // a key of an object literal
      if (stack[stack.length - 1] === '{' && isOp(tokens[i + 1], ':') && (isOp(prev, '{') || isOp(prev, ','))) {
        i++;
        continue;
      }
      const result = this.chain(tokens, i);
      this.context(tokens, i, result.end, result.leaf, attribute, result.end - i);
      if (i === 0 && result.end === tokens.length) whole = result.leaf;
      i = result.end;
    }
    return whole;
  }

  private markFunction(name: string): void {
    const root = this.lookup(name);
    if (!root) return;
    root.kinds.add('function');
    // a local, such as a snippet's parameter, isn't made by the preview
    if (this.roots.get(name) === root) this.functions.add(name);
  }

  /** The chain starting at `start`: its last shape (or null when unknown) and the index after it. */
  private chain(tokens: Token[], start: number): { leaf: Shape | null; end: number } {
    let cur = this.lookup(tokens[start].text);
    let i = start + 1;
    if (isOp(tokens[i], '(')) {
      const end = closing(tokens, i);
      this.markFunction(tokens[start].text);
      this.args(tokens.slice(i + 1, end), null);
      return { leaf: null, end: end + 1 };
    }
    while (i < tokens.length) {
      const t = tokens[i];
      if (isOp(t, '?.') && tokens[i + 1]?.kind === 'op' && '(['.includes(tokens[i + 1].text)) {
        i++;
        continue;
      }
      if (isOp(t, '.') || isOp(t, '?.')) {
        const name = tokens[i + 1];
        if (name?.kind !== 'id') break;
        i += 2;
        const called = isOp(tokens[i], '(');
        const end = called ? closing(tokens, i) : i;
        const argTokens = called ? tokens.slice(i + 1, end) : [];
        const next = this.member(cur, name.text, called, argTokens);
        cur = next;
        i = called ? end + 1 : i;
      } else if (isOp(t, '[')) {
        const end = closing(tokens, i);
        const inside = tokens.slice(i + 1, end);
        const key = this.scan(inside);
        const keyName = [...inside].reverse().find((t) => t.kind === 'id')?.text ?? '';
        if (inside.length === 1 && inside[0].kind === 'str') {
          cur = cur && this.property(cur, inside[0].value ?? '');
        } else if (cur && !cur.props.size && !cur.item && key && /^(key|id|name|slug|field|status|type|kind|code)$/.test(keyName)) {
          // a value looked up by another one's key: an object with those keys
          cur = (cur.keyed ??= { key, keyName, value: shape() }).value;
        } else if (cur && !cur.props.size) {
          cur.kinds.add('array');
          cur = cur.item ??= shape();
        } else cur = null;
        i = end + 1;
      } else if (isOp(t, '(')) {
        const end = closing(tokens, i);
        cur?.kinds.add('function');
        this.args(tokens.slice(i + 1, end), null);
        cur = null;
        i = end + 1;
      } else break;
    }
    return { leaf: cur, end: i };
  }

  private property(of: Shape, name: string): Shape {
    let found = of.props.get(name);
    if (!found) of.props.set(name, (found = shape()));
    return found;
  }

  /** `.name` or `.name(args)` on a value: what it says about the value, and what it gives. */
  private member(of: Shape | null, name: string, called: boolean, argTokens: Token[]): Shape | null {
    if (name === 'length' && !called) {
      of?.kinds.add('array');
      return null;
    }
    if (called && of && !of.props.has(name)) {
      if (ARRAY_METHODS.has(name)) of.kinds.add('array');
      else if (STRING_METHODS.has(name)) of.kinds.add('string');
      else if (NUMBER_METHODS.has(name)) of.kinds.add('number');
      if (ARRAY_METHODS.has(name) || STRING_METHODS.has(name) || NUMBER_METHODS.has(name) || EITHER_METHODS.has(name)) {
        const item = of.kinds.has('array') && ITEM_CALLBACKS.has(name) ? (of.item ??= shape()) : null;
        this.args(argTokens, item);
        if (KEEPS_SHAPE.has(name)) return of;
        return name === 'find' ? item : null;
      }
    }
    const next = of && this.property(of, name);
    if (called) {
      next?.kinds.add('function');
      this.args(argTokens, null);
      return null;
    }
    return next;
  }

  /** The arguments of a call; the first parameter of an arrow function among them is an `item`. */
  private args(tokens: Token[], item: Shape | null): void {
    for (const arg of splitArguments(tokens)) {
      if (isOp(arg[0], '(')) {
        const end = closing(arg, 0);
        if (isOp(arg[end + 1], '=>')) {
          this.arrow(arg, 1, end, end + 2, item);
          continue;
        }
      }
      if (arg[0]?.kind === 'id' && isOp(arg[1], '=>')) {
        this.arrow(arg, 0, 1, 2, item);
        continue;
      }
      this.scan(arg);
    }
  }

  /** An arrow function: parameters are the tokens from `from` to `to`, the body starts at `body`. Returns the index after it. */
  private arrow(tokens: Token[], from: number, to: number, body: number, item: Shape | null): number {
    const locals = new Map<string, Shape>();
    let first = true;
    for (const param of splitArguments(tokens.slice(from, to))) {
      const names = param.filter((t, k) => t.kind === 'id' && !isOp(param[k - 1], '.') && !isOp(param[k + 1], ':'));
      if (param.length === 1 && first && item) locals.set(param[0].text, item);
      else for (const n of names) locals.set(n.text, shape());
      first = false;
    }
    this.push(locals);
    const blockBody = isOp(tokens[body], '{');
    const end = blockBody ? closing(tokens, body) + 1 : tokens.length;
    this.scan(tokens.slice(body, end));
    this.pop();
    return end;
  }

  /** What the tokens around the chain at `start` to `end` say about its value. */
  private context(tokens: Token[], start: number, end: number, leaf: Shape | null, attribute: string | undefined, length: number): void {
    if (!leaf) return;
    const next = tokens[end];
    const after = tokens[end + 1];
    const prev = tokens[start - 1];
    const before = tokens[start - 2];
    const equality = (op: Token | undefined) => op?.kind === 'op' && ['===', '!==', '==', '!='].includes(op.text);
    const literal = (t: Token | undefined) => {
      if (t?.kind === 'str') return t.value ?? '';
      if (t?.kind === 'num') return Number(t.text.replace(/_/g, ''));
      return undefined;
    };
    if (equality(next) && literal(after) !== undefined) this.typed(leaf, literal(after)!);
    else if (equality(prev) && literal(before) !== undefined) this.typed(leaf, literal(before)!);
    else if (next?.kind === 'op' && ['>', '<', '>=', '<=', '*', '/', '%'].includes(next.text)) leaf.kinds.add('number');
    else if (prev?.kind === 'op' && ['>', '<', '>=', '<=', '*', '/', '%'].includes(prev.text) && before) leaf.kinds.add('number');
    else if (isOp(next, '?') || isOp(next, '&&') || isOp(next, '||') || isOp(prev, '!') || isOp(prev, '&&') || isOp(prev, '||')) leaf.truthy = true;
    // the whole value of an attribute
    if (attribute && start === 0 && end === tokens.length && length) this.attributeType(leaf, attribute);
  }

  private typed(leaf: Shape, value: string | number): void {
    leaf.kinds.add(typeof value === 'string' ? 'string' : 'number');
    if (!leaf.literals.includes(value)) leaf.literals.push(value);
  }

  attributeType(leaf: Shape, name: string): void {
    if (leaf.kinds.size || leaf.props.size) return;
    if (BOOLEAN_ATTRIBUTES.test(name)) leaf.kinds.add('boolean');
    else if (NUMBER_ATTRIBUTES.test(name)) leaf.kinds.add('number');
    else if (URL_ATTRIBUTES.test(name)) {
      leaf.kinds.add('string');
      leaf.hint = 'url';
    } else if (/^(class|style|id|alt|title|placeholder|name|for|type|value|label|role|rel|target|aria-label|aria-describedby|aria-labelledby|aria-sort|aria-live)$/.test(name)) leaf.kinds.add('string');
  }
}

/** The names a pattern such as `{ id, name: label }` declares, with the property each reads. */
function patternNames(pattern: string): { name: string; from: string | null }[] | null {
  const text = pattern.trim();
  if (text.startsWith('{') && text.endsWith('}')) {
    return splitList(text.slice(1, -1)).flatMap((entry) => {
      const m = /^(?:\.\.\.)?\s*([\p{ID_Start}_$][\p{ID_Continue}$]*)\s*(?::\s*([\p{ID_Start}_$][\p{ID_Continue}$]*))?/u.exec(entry);
      if (!m) return [];
      return [entry.startsWith('...') ? { name: m[1], from: null } : { name: m[2] ?? m[1], from: m[1] }];
    });
  }
  return null;
}

function declared(text: string): string[] {
  return [...text.matchAll(/(?<![\w$.])([\p{ID_Start}_$][\p{ID_Continue}$]*)/gu)].map((m) => m[1]);
}

function visit(analysis: Analysis, nodes: Node[]): void {
  const depth = analysis.depth;
  for (const node of nodes) {
    switch (node.type) {
      case 'Text':
        if (!node.raw) {
          for (const part of splitInterpolation(node.value)) if (part.kind === 'expression') analysis.expression(part.value);
        }
        break;
      case 'Element':
        for (const a of node.attributes) {
          if (a.kind === 'spread') analysis.expression(a.expression)?.kinds.add('object');
          else if (a.kind === 'static') {
            for (const part of a.value ? splitInterpolation(a.value) : []) if (part.kind === 'expression') analysis.expression(part.value);
          } else if (a.kind === 'expression') {
            // handlers and Vue's and Angular's events are left out of a preview
            if (/^on[a-z]/i.test(a.name) || /^[@(]/.test(a.name) || /^(on|use|transition|in|out|animate):/.test(a.name)) continue;
            const leaf = analysis.expression(a.expression, a.name.startsWith('class:') ? undefined : a.name.replace(/^(bind|style):/, ''));
            if (leaf && a.name.startsWith('class:')) leaf.truthy = true;
            if (leaf && a.name === 'bind:checked') leaf.kinds.add('boolean');
            if (leaf && a.name === 'bind:value') analysis.attributeType(leaf, 'value');
          }
        }
        if (node.children) visit(analysis, node.children);
        break;
      case 'If':
        for (const b of node.branches) {
          if (b.test) {
            const leaf = analysis.expression(b.test);
            if (leaf) leaf.truthy = true;
          }
          visit(analysis, b.children);
        }
        break;
      case 'Switch':
        analysis.expression(node.subject);
        for (const c of node.cases) {
          for (const test of c.tests ?? []) analysis.expression(test);
          visit(analysis, c.children);
        }
        break;
      case 'Each': {
        const collection = analysis.expression(node.collection);
        const locals = new Map<string, Shape>();
        let item = shape();
        if (collection) {
          collection.kinds.add('array');
          item = collection.item ??= shape();
        }
        const names = patternNames(node.pattern);
        if (names) {
          for (const { name, from } of names) locals.set(name, from ? (item.props.get(from) ?? item.props.set(from, shape()).get(from)!) : shape());
        } else if (/^[\p{ID_Start}_$][\p{ID_Continue}$]*$/u.test(node.pattern)) locals.set(node.pattern, item);
        else for (const name of declared(node.pattern)) locals.set(name, shape());
        if (node.index) {
          const index = shape();
          index.kinds.add('number');
          locals.set(node.index, index);
        }
        analysis.push(locals);
        if (node.key) analysis.expression(node.key);
        visit(analysis, node.children);
        analysis.pop();
        if (node.fallback) visit(analysis, node.fallback);
        break;
      }
      case 'Await': {
        const value = analysis.expression(node.expression);
        if (node.pending) visit(analysis, node.pending);
        const then = new Map<string, Shape>();
        if (node.thenValue) then.set(node.thenValue, value ?? shape());
        analysis.push(then);
        if (node.then) visit(analysis, node.then);
        analysis.pop();
        analysis.push(new Map(node.catchError ? [[node.catchError, shape()]] : []));
        if (node.catch) visit(analysis, node.catch);
        analysis.pop();
        break;
      }
      case 'Key':
        analysis.expression(node.expression);
        visit(analysis, node.children);
        break;
      case 'Snippet': {
        const { params } = splitSnippetSignature(node.signature);
        const locals = new Map<string, Shape>();
        for (const param of splitList(params)) for (const name of declared(param.replace(/:[^=]*/, '').replace(/=[\s\S]*/, ''))) locals.set(name, shape());
        analysis.push(locals);
        visit(analysis, node.children);
        analysis.pop();
        break;
      }
      case 'Defer':
        visit(analysis, node.children);
        for (const branch of [node.placeholder, node.loading, node.error]) if (branch) visit(analysis, branch.children);
        break;
      case 'Special':
        if (node.kind === 'html' || node.kind === 'debug') analysis.expression(node.expression);
        else if (node.kind === 'render') {
          // the snippet itself is the caller's: a preview calls it only if there is one
          const call = /^\s*([\p{ID_Start}_$][\p{ID_Continue}$]*)\s*(?:\?\.)?\s*\(([\s\S]*)\)\s*$/u.exec(node.expression);
          analysis.expression(call ? call[2] : node.expression);
        } else if (node.kind === 'const') {
          const m = /^\s*([\p{ID_Start}_$][\p{ID_Continue}$]*)\s*=(?!=)([\s\S]+)$/u.exec(node.expression);
          const value = analysis.expression(m ? m[2] : node.expression);
          const scope = analysis.push();
          if (m) scope.set(m[1], value ?? shape());
          else for (const name of declared(node.expression.split('=')[0])) scope.set(name, shape());
        }
        break;
    }
  }
  // a `@const` is the block's own
  analysis.truncate(depth);
}

// ---- values that look like real data

const PEOPLE = ['Ada Lovelace', 'Grace Hopper', 'Alan Turing', 'Katherine Johnson'];
const TITLES = ['Customer satisfaction survey', 'Quarterly planning review', 'Product feedback form', 'Team onboarding checklist'];
const SENTENCES = [
  'The quick brown fox jumps over the lazy dog.',
  'A short note that shows how longer text wraps.',
  'Another line of sample text for this field.',
];
const WORDS = ['Alpha', 'Bravo', 'Charlie', 'Delta'];

const words = (name: string) => name.replace(/([a-z0-9])([A-Z])/g, '$1 $2').replace(/[_-]+/g, ' ').toLowerCase();
const singular = (name: string) => name.replace(/ies$/i, 'y').replace(/(ss|us)$/i, '$1').replace(/s$/i, '') || name;

function dateText(i: number, day = true): string {
  const date = new Date(Date.UTC(2026, 11, 1 + i * 3, 10, 30));
  return day ? date.toISOString() : date.toISOString().slice(0, 10);
}

function stringFor(name: string, i: number, hint?: 'url'): string {
  const n = name.toLowerCase();
  const w = words(name);
  if (hint === 'url' || /(^|\s)(url|href|link|website|src|image|img|photo|avatar|thumbnail|icon|logo)$/.test(w)) {
    return /image|img|photo|avatar|thumbnail|icon|logo|src/.test(w) ? `https://example.com/images/${i + 1}.png` : `https://example.com/${i + 1}`;
  }
  if (/(^|\s)(id|uuid|key)$/.test(w)) return `${/^id$/.test(n) ? '' : `${w.split(' ')[0].slice(0, 1)}_`}${1001 + i}`;
  if (/e-?mail/.test(n)) return ['ada@example.com', 'grace@example.com', 'alan@example.com'][i % 3];
  if (/^(first ?name)$/.test(w)) return ['Ada', 'Grace', 'Alan'][i % 3];
  if (/^(last ?name|surname)$/.test(w)) return ['Lovelace', 'Hopper', 'Turing'][i % 3];
  if (/(^|\s)(name|author|user|username|owner|customer|assignee|member|person|contact|respondent|reviewer)$/.test(w) && !/(file|class|tag|column|field)\s?name/.test(w)) return PEOPLE[i % PEOPLE.length];
  if (/(^|\s)(title|heading|headline|subject)$/.test(w)) return TITLES[i % TITLES.length];
  if (/(^|\s)(date|time|timestamp)$|(^|\s)(at|on|since|until)$|^(created|updated|modified|deleted|due|start|end)(\s|$)/.test(w)) return /date$/.test(w) ? dateText(i, false) : dateText(i);
  if (/(description|summary|message|body|content|text|comment|note|bio|excerpt|caption)$/.test(w)) return SENTENCES[i % SENTENCES.length];
  if (/(^|\s)(label|placeholder|tooltip|hint)$/.test(w)) return WORDS[i % WORDS.length];
  if (/(^|\s)(phone|tel|mobile)$/.test(w)) return `+1 555 01${10 + i}`;
  if (/(^|\s)(city)$/.test(w)) return ['Berlin', 'Lisbon', 'Sofia'][i % 3];
  if (/(^|\s)(country)$/.test(w)) return ['Germany', 'Portugal', 'Bulgaria'][i % 3];
  if (/(^|\s)(address)$/.test(w)) return `${12 + i} Example Street`;
  if (/colou?r$/.test(w)) return ['#4f46e5', '#059669', '#d97706'][i % 3];
  if (/(^|\s)(status|state|stage|phase)$/.test(w)) return ['active', 'pending', 'complete'][i % 3];
  if (/(^|\s)(type|kind|category|role|variant|size|tone|level)$/.test(w)) return ['default', 'primary', 'secondary'][i % 3];
  if (/(^|\s)(class|classes|class name|cls|style)$|class$/.test(w)) return '';
  if (/slug/.test(w)) return `sample-item-${i + 1}`;
  if (/^(lang|locale)$/.test(w)) return 'en';
  return `Sample ${w || 'text'}`.replace(/\s+$/, '') + (i ? ` ${i + 1}` : '');
}

function numberFor(name: string, i: number): number {
  const w = words(name);
  if (/(^|\s)(page|index|idx|i|offset|position|selected)$/.test(w)) return i;
  if (/(pages|page count|total pages)$/.test(w)) return 5;
  if (/(price|amount|cost|fee|balance|total price|revenue)$/.test(w)) return [19.99, 4.5, 129][i % 3];
  if (/(percent|progress|score|rating|ratio)$/.test(w)) return [72, 45, 90][i % 3];
  if (/year$/.test(w)) return 2026 - i;
  if (/age$/.test(w)) return 34 + i * 7;
  return [12, 7, 3][i % 3];
}

function booleanFor(name: string): boolean {
  return !/(^|\s)(loading|busy|error|invalid|disabled|pending|submitting|saving|collapsed|hidden|readonly|empty|deleted|archived|dirty|failed|open|reviewing|editing)$/.test(words(name));
}

/** A value for a shape: `name` is what it is called, `i` the position among its siblings. */
function valueFor(s: Shape | undefined, name: string, i: number, depth = 0): unknown {
  if (!s) return stringFor(name, i);
  if (depth > 6) return null;
  if (s.keyed) {
    const { key, keyName, value } = s.keyed;
    return Object.fromEntries([0, 1, 2].map((k) => [String(valueFor(key, keyName, k, depth + 1)), valueFor(value, singular(name), k, depth + 1)]));
  }
  if (s.kinds.has('array') || s.item) {
    const item = s.item ?? shape();
    return [0, 1, 2].map((k) => valueFor(item, singular(name), k, depth + 1));
  }
  if (s.props.size) {
    return Object.fromEntries([...s.props].filter(([, p]) => !p.kinds.has('function')).map(([key, p]) => [key, valueFor(p, key, i, depth + 1)]));
  }
  if (s.kinds.has('string')) return s.literals.length ? String(s.literals[i % s.literals.length]) : stringFor(name, i, s.hint);
  if (s.kinds.has('number')) {
    const numbers = s.literals.filter((l): l is number => typeof l === 'number');
    return numbers.length ? numbers[i % numbers.length] : numberFor(name, i);
  }
  if (s.kinds.has('boolean')) return booleanFor(name);
  // only tested: whatever the name says, or true
  if (s.truthy && /^(is|has|show|can|should|are|was)[A-Z_ ]|^(loading|busy|error|disabled|open|active|selected|checked|visible|hidden|empty)$/.test(name)) return booleanFor(name);
  if (s.kinds.has('object')) return {};
  return stringFor(name, i, s.hint);
}

// ---- constants the script defines

const ESCAPES: Record<string, string> = { n: '\n', t: '\t', r: '\r', b: '\b', f: '\f', v: '\v', '0': '\0' };

/** the value of the inside of a JavaScript string literal: `\n`, `\x41`, `\u0041`, `\u{1F600}`, and `\q` as `q` */
function unescapeString(text: string): string {
  return text.replace(/\\(?:u\{([0-9a-fA-F]+)\}|u([0-9a-fA-F]{4})|x([0-9a-fA-F]{2})|([\s\S]))/g, (_all, braced, unicode, hex, char) => {
    const code = braced ?? unicode ?? hex;
    if (code === undefined) return ESCAPES[char] ?? char;
    const point = parseInt(code, 16);
    return point <= 0x10ffff ? String.fromCodePoint(point) : _all;
  });
}

/** `const NAME = 'text'` or a number or boolean in the script part of a file */
function scriptConstants(script: string): Record<string, string | number | boolean | null> {
  const out: Record<string, string | number | boolean | null> = {};
  // a Svelte rune around the value, such as `$state(0)`, is read through
  const pattern = /^[ \t]*(?:export\s+)?(?:const|let|var)\s+([\p{ID_Start}_$][\p{ID_Continue}$]*)\s*(?::\s*[^=\n]+?)?=\s*(?:\$state(?:<[^>\n]*>)?\(\s*)?(?:(?<q>['"`])(?<s>(?:\\.|(?!\k<q>)[^\\\n])*)\k<q>|(?<n>-?\d+(?:\.\d+)?)|(?<b>true|false|null))\s*\)?\s*;?[ \t]*(?:\/\/.*)?$/gmu;
  for (const m of script.matchAll(pattern)) {
    const { s, n, b } = m.groups!;
    out[m[1]] = s !== undefined ? unescapeString(s) : n !== undefined ? Number(n) : b === 'null' ? null : b === 'true';
  }
  return out;
}

/** The names a template reads from its component's data, and a value for each. Never throws. */
export function inferPreviewData(templates: string[], script = '', options: { filename?: string; markdown?: MarkdownConverter } = {}): InferredData {
  try {
    const analysis = new Analysis();
    const asts = templates.map((source) => parse(source, { filename: options.filename, markdown: options.markdown, allowUnknownTags: true }));
    // snippets are the template's own, and so is what a `@render` calls
    for (const ast of asts) {
      walk(ast, (node) => {
        if (node.type === 'Snippet') analysis.reserved.add(splitSnippetSignature(node.signature).name);
        if (node.type === 'Special' && node.kind === 'render') {
          const callee = /^\s*([\p{ID_Start}_$][\p{ID_Continue}$]*)\s*(?:\?\.)?\s*\(/u.exec(node.expression);
          if (callee) analysis.reserved.add(callee[1]);
        }
      });
    }
    for (const ast of asts) visit(analysis, ast.children);
    // `@props name: local` reads the data's `name` by the local `local`
    for (const ast of asts) {
      const first = ast.children.find((n) => n.type !== 'Comment');
      if (first?.type !== 'Special' || first.kind !== 'props') continue;
      try {
        for (const p of parseProps(first.expression).props) {
          const found = analysis.roots.get(p.local);
          if (found && p.local !== p.name) {
            analysis.roots.delete(p.local);
            analysis.roots.set(p.name, found);
          }
        }
      } catch {
        // an invalid @props is reported when it is rendered
      }
    }

    const constants = scriptConstants(script);
    const data: Record<string, unknown> = {};
    const functions: string[] = [];
    for (const [name, s] of analysis.roots) {
      // a callback prop, such as `onselect`, is a function too
      if (s.kinds.has('function') || analysis.functions.has(name) || /^on[a-z]/.test(name)) functions.push(name);
      else if (name in constants) data[name] = constants[name];
      else data[name] = valueFor(s, name, 0);
    }
    return { data, functions };
  } catch {
    return { data: {}, functions: [] };
  }
}

/** Like `inferPreviewData`, for the text of a template or component file; `text` is read from it. */
export function inferFilePreviewData(file: string, text: string, markdown?: MarkdownConverter): InferredData {
  const kind = fileKind(file);
  if (!kind) return { data: {}, functions: [] };
  const regions = findTemplates(text, kind);
  let script = '';
  let at = 0;
  for (const region of regions) {
    script += text.slice(at, region.start);
    at = region.end;
  }
  script += text.slice(at);
  return inferPreviewData(
    regions.map((r) => r.source),
    script,
    { filename: file, markdown },
  );
}

/** The file `Name.preview.json` next to a template file. */
export const previewDataFile = (file: string) => join(dirname(file), `${parsePath(file).name}.preview.json`);

/**
 * Writes the sample data made up for a template to `Name.preview.json` next to it, unless the file
 * is there already, so that it can be edited. `text` is the template file's text.
 */
export function writePreviewData(file: string, text: string, markdown?: MarkdownConverter): { path: string; created: boolean } {
  const path = previewDataFile(resolve(file));
  if (existsSync(path)) return { path, created: false };
  writeFileSync(path, `${JSON.stringify(inferFilePreviewData(file, text, markdown).data, null, 2)}\n`);
  return { path, created: true };
}
