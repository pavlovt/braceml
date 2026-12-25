import { BraceMLError, commentText, constRuneError, doctype, escapeAttr, extractLineOffsets, isRequired, joinWithMap, leadingMark, markColumn, markCopy, markLines, mixedContent, parse, positionAt, parseProps, quoteAttr, splitInterpolation as splitParts, splitSnippetSignature, switchToIf, TYPE_ARGUMENTS_ERROR, typeArgumentsEnd, VOID_ELEMENTS, voidChildrenError, walk, walkCode } from '@braceml/core';
import type { Props, Segment, TextNode, Attribute, ElementNode, MarkdownConverter, Node, Template } from '@braceml/core';

/**
 * Compiles a template to the source of a JavaScript function, `render(data)`,
 * that returns the HTML. Names the template uses are read from `data`.
 * Expressions mean what they mean in the svelte target, and their output is
 * HTML-escaped. The layout matches the static html target.
 */

const AsyncFunction = Object.getPrototypeOf(async function () {}).constructor as new (code: string) => unknown;

const GET_HELPER = 'function $$get(scope, name) { return Object.hasOwn(scope, name) ? scope[name] : Object.hasOwn($$g, name) ? $$g[name] : undefined; }';

/** Inlined into every compiled template, so the output needs no runtime. */
const HELPERS = `const $$escapes = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
function $$str(v) { return v == null ? '' : String(v); }
function $$esc(v) { return $$str(v).replace(/[&<>"']/g, (c) => $$escapes[c]); }
function $$attr(name, v) {
  if (v == null || v === false) return '';
  return v === true ? ' ' + name : ' ' + name + '="' + $$esc(v) + '"';
}
function $$cls(v, at) {
  if (!v) return '';
  if (typeof v === 'string' || typeof v === 'number') return String(v);
  if (!Array.isArray(v)) return typeof v === 'object' ? Object.keys(v).filter((k) => v[k]).join(' ') : '';
  // arrays are walked with a stack of their own, not by calls, so a template can nest what the parser allows (200 levels);
  // an array that holds itself, or one nested past 1000 levels, is an error with its place and not a stack overflow
  const fail = (why) => { throw new Error('class: ' + why + ' is not a class' + (at ? ' (' + at + ')' : '')); };
  const out = [];
  const up = new Set([v]);
  const stack = [[v, 0]];
  while (stack.length) {
    const top = stack[stack.length - 1];
    if (top[1] >= top[0].length) { up.delete(top[0]); stack.pop(); continue; }
    const x = top[0][top[1]++];
    if (!x) continue;
    if (Array.isArray(x)) {
      if (up.has(x)) fail('an array that holds itself');
      if (stack.length >= 1000) fail('arrays nested more than 1000 deep');
      up.add(x);
      stack.push([x, 0]);
    } else {
      const c = $$cls(x, at);
      if (c) out.push(c);
    }
  }
  return out.join(' ');
}
function $$style(parts) {
  return parts.filter(([, v]) => v != null && v !== false && v !== '').map(([k, v, i]) => (k === null ? v : k + ': ' + v + (i ? ' !important' : ''))).join('; ');
}
const $$g = globalThis;
${GET_HELPER}
function $$attrs(list, cls, sty, at) {
  // [name, printed], [name, '', value] or [props]; a later attribute replaces an earlier one, as in Svelte.
  // class: and style: directives (cls, sty) are added to the class and style that win, which [name, '', value] gives
  const out = new Map();
  let rc, rs;
  for (const e of list) {
    if (e.length !== 1) {
      out.set(e[0], e[1]);
      if (e.length === 3) e[0] === 'class' ? (rc = e[2]) : (rs = e[2]);
      continue;
    }
    const props = e[0];
    for (const k in props) {
      if (!Object.hasOwn(props, k)) continue;
      const v = props[k];
      if (typeof v === 'function' || k.startsWith('$$') || /^on[a-z]/i.test(k) || !/^[^\\s"'<>\\/=\\u0000-\\u001f\\u007f]+$/.test(k)) continue;
      out.set(k, $$attr(k, k === 'class' ? $$cls(v, at) || null : v));
      if (k === 'class') rc = v;
      else if (k === 'style') rs = v;
    }
  }
  if (cls) out.set('class', $$attr('class', $$cls([rc, cls], at) || null));
  if (sty) out.set('style', $$attr('style', $$style([[null, rs], ...sty]) || null));
  return [...out.values()].join('');
}
function $$props(d) { return Object.assign(Object.create(null), d); }
function $$voidError(t, at) { return new Error('<' + t + '> is a void element and cannot have children' + (at ? ' (' + at + ')' : '')); }
function $$debug(v) { console.log(v); }
function $$tag(v, at) {
  if (typeof v !== 'string' || !/^[a-z][a-z0-9-]*$/i.test(v)) throw new Error('svelte:element: ' + JSON.stringify(v) + ' is not a valid tag name (' + at + ')');
  if (/^(script|style)$/i.test(v)) throw new Error('svelte:element: ' + v + ' is not allowed as a dynamic tag, write the element by name (' + at + ')');
  return v;
}
function $$void(t) { return /^(area|base|br|col|embed|hr|img|input|link|meta|param|source|track|wbr)$/i.test(t); }
function $$each(v, at) {
  if (v == null) return [];
  if (Array.isArray(v)) return v;
  if (typeof v === 'string' || ((typeof v === 'object' || typeof v === 'function') && typeof v[Symbol.iterator] === 'function') || (typeof v === 'object' && typeof v.length === 'number')) return Array.from(v);
  throw new Error('each needs a list, got ' + typeof v + ' (' + at + ')');
}
function $$component(c, name, data, globals, at) {
  // a global of JavaScript (Date, String, Intl.DateTimeFormat) is not a component, unless the data or the renderer's globals gave its first name
  const root = name.split('.')[0];
  const provided = Object.hasOwn({ ...globals, ...data }, root);
  const global = name.split('.').reduce((o, k) => (o == null ? undefined : o[k]), $$g);
  if (typeof c !== 'function' || (Object.hasOwn($$g, root) && c === global && !provided)) throw new Error("Component '" + name + "' is not defined. Pass it in the data." + (at ? ' (' + at + ')' : ''));
  return c;
}
function $$render(v, what, at) {
  if (v != null && typeof v.then === 'function') throw new Error("'" + what + "' returned a promise. Use await in this template, or call it from an async one." + (at ? ' (' + at + ')' : ''));
  return $$str(v);
}`;

/**
 * For the `strict` option: the scope of a `with` around a template's code, so that reading a
 * name nothing provides throws. JavaScript's own globals and the compiled code's `$$` names
 * are left to JavaScript.
 */
const STRICT_HELPER = `function $$strict(scope, file) {
  return new Proxy(scope, {
    // the compiled code's own names, arguments, eval, and JavaScript's undefined, NaN and Infinity are never the data's
    has: (t, k) => !(k === 'arguments' || k === 'eval' || k === 'undefined' || k === 'NaN' || k === 'Infinity' || String(k).startsWith('$$')) && (Object.hasOwn(t, k) || !Object.hasOwn(globalThis, k)),
    get(t, k) {
      if (k === Symbol.unscopables) return undefined;
      if (Object.hasOwn(t, k)) return t[k];
      throw new ReferenceError("'" + String(k) + "' is not in the data or the globals of " + file);
    },
  });
}`;

const RESERVED = new Set(
  ('break case catch class const continue debugger default delete do else enum export extends false finally for ' +
    'function if implements import in instanceof interface let new null package private protected public return ' +
    'static super switch this throw true try typeof var void while with yield await arguments eval undefined NaN Infinity').split(' '),
);

/** the name of a component that is read from the data: a JavaScript name, or members of one */
const COMPONENT_NAME = /^[\p{ID_Start}_$][\p{ID_Continue}$]*(\.[\p{ID_Start}_$][\p{ID_Continue}$]*)*$/u;

const SVELTE_DIRECTIVE = /^(bind|use|transition|in|out|animate|on|let):/;

/** the box a preview draws for a component it has no source for */
const BOX = '<div style="border: 1px dashed #999; padding: 0.5rem; margin: 0.25rem 0">';

/** In a preview, an attribute as it is rendered: null to leave it out. */
function previewAttribute(a: Attribute): Attribute | null {
  if (a.kind === 'spread') return a;
  if (a.kind === 'attach') return null;
  if (a.name === 'bind:value' || a.name === 'bind:checked') return { ...a, name: a.name.slice('bind:'.length) };
  if (a.name === 'class' || a.name.startsWith('class:') || a.name.startsWith('style:')) return a;
  // Svelte directives, Vue's and Angular's events, and handlers
  if (SVELTE_DIRECTIVE.test(a.name) || /^(@|\()/.test(a.name)) return null;
  if (a.kind === 'expression' && /^on[a-z]/i.test(a.name)) return null;
  return a;
}

type Part = { lit: string } | { code: string };

function joinParts(parts: Part[]): string {
  const merged: Part[] = [];
  for (const p of parts) {
    const last = merged[merged.length - 1];
    if ('lit' in p && last && 'lit' in last) merged[merged.length - 1] = { lit: last.lit + p.lit };
    else merged.push(p);
  }
  if (merged.length === 0) return "''";
  return merged.map((p) => ('lit' in p ? JSON.stringify(p.lit) : p.code)).join(' + ');
}

/** Splits `Hello {name}!` into literal text and expressions. */
export function splitInterpolation(value: string): ({ text: string } | { expression: string })[] {
  return splitParts(value).map((p) => (p.kind === 'text' ? { text: p.value } : { expression: p.value.trim() }));
}

const NAME_CHAR = /[\p{ID_Continue}$\u200c\u200d]/u;

/** how deep the brackets of one expression or statement may nest */
const MAX_BRACKETS = 500;

/** Adds the identifiers an expression reads (not property names) to `names`. Extra names are harmless. */
function scanNames(code: string, names: Set<string>): void {
  walkCode(
    code,
    0,
    (i) => {
      if (!/[\p{ID_Start}_$]/u.test(code[i]) || (i > 0 && NAME_CHAR.test(code[i - 1]))) return;
      let end = i + 1;
      while (end < code.length && NAME_CHAR.test(code[end])) end++;
      let p = i - 1;
      while (p >= 0 && /\s/.test(code[p])) p--;
      const property = code[p] === '.' && code.slice(p - 2, p + 1) !== '...';
      if (!property) names.add(code.slice(i, end));
    },
    {
      // only the ${…} parts of a template literal are code
      literal(kind, _start, _end, holes) {
        if (kind === 'template') for (const [open, close] of holes) scanNames(code.slice(open, close), names);
      },
    },
  );
}

/** The expressions a node itself holds, without its children. */
function* expressionsOf(node: Node): Generator<string> {
  const interpolated = function* (value: string) {
    for (const part of splitInterpolation(value)) if ('expression' in part) yield part.expression;
  };
  switch (node.type) {
    case 'Text':
      if (!node.raw) yield* interpolated(node.value);
      break;
    case 'Element':
      for (const a of node.attributes) {
        if (a.kind === 'static') {
          if (a.value) yield* interpolated(a.value);
        } else yield a.expression;
      }
      break;
    case 'If':
      for (const b of node.branches) if (b.test) yield b.test;
      break;
    case 'Switch':
      yield node.subject;
      for (const c of node.cases) if (c.tests) yield* c.tests;
      break;
    case 'Each':
      yield node.collection;
      // a destructuring default of the pattern, or a computed key, is code that reads names and may await
      if (node.pattern) yield node.pattern;
      if (node.key) yield node.key;
      break;
    case 'Await':
      yield node.expression;
      if (node.thenValue) yield node.thenValue;
      if (node.catchError) yield node.catchError;
      break;
    case 'Key':
    case 'Special':
      yield node.expression;
      break;
  }
}

function usesAwait(ast: Template): boolean {
  let found = false;
  walk(ast, (node) => {
    if (node.type === 'Await') found = true;
    for (const e of expressionsOf(node)) {
      const names = new Set<string>();
      scanNames(e, names);
      if (names.has('await')) found = true;
    }
  });
  return found;
}

/** A component's source, found by a `ComponentResolver`. */
export interface ResolvedComponent {
  source: string;
  /** used in error messages, and so a file used twice is compiled once */
  filename?: string;
}

/**
 * Finds the source of the component `name` used in `importer` (the filename of
 * the template that uses it). Returning nothing leaves the name to the data.
 */
export type ComponentResolver = (name: string, importer: string | undefined) => ResolvedComponent | null | undefined;

export interface RenderCompileOptions {
  source: string;
  filename?: string;
  indent?: string;
  allowUnknownTags?: boolean;
  markdown?: MarkdownConverter;
  resolveComponent?: ComponentResolver;
  preview?: boolean;
  strict?: boolean;
  /** print TypeScript for `compileRenderCheck`, with every line and expression marked with where it came from */
  check?: boolean;
}

/** What the template's `@props` declares, or null without one. */
function propsOf(ast: Template): (Props & { offset: number }) | null {
  const node = ast.children.find((n) => n.type !== 'Comment');
  if (node?.type !== 'Special' || node.kind !== 'props') return null;
  return { ...parseProps(node.expression), offset: node.loc.start };
}

/** A template compiled to one function of the output: the page, or a component it uses. */
interface Unit {
  fn: string;
  ast: Template;
  source: string;
  filename?: string;
  /** components this template uses that were resolved to sources, by tag name */
  components: Map<string, Unit>;
  /** for a check: the name its props type is imported under, and the offset of the first tag that uses it */
  type?: string;
  firstUse?: number;
}

/**
 * For a preview: a name the data and the globals don't have is a placeholder that looks like data
 * when it is used as any: it prints its own name, has three items, and gives placeholders for
 * what is read from it, so a template without sample data still shows its page.
 */
const PLACEHOLDER_HELPER = `const $$arrayMethods = new Set(['map', 'filter', 'find', 'findIndex', 'some', 'every', 'forEach', 'reduce', 'flatMap', 'join', 'sort', 'slice', 'includes', 'indexOf', 'concat', 'at', 'entries', 'keys', 'values']);
const $$stringMethods = new Set(['toLowerCase', 'toUpperCase', 'trim', 'startsWith', 'endsWith', 'split', 'replace', 'replaceAll', 'padStart', 'padEnd', 'charAt', 'localeCompare', 'normalize']);
function $$ph(label, depth = 0) {
  // nested sample data stops after three levels: a template that uses itself would not end
  const items = () => (depth < 3 ? [1, 2, 3].map((n) => $$ph(label + ' ' + n, depth + 1)) : []);
  return new Proxy(() => {}, {
    get(_, key) {
      if (key === '$$ph') return true;
      if (key === Symbol.toPrimitive) return (hint) => (hint === 'number' ? 3 : label);
      if (key === Symbol.iterator) return () => items()[Symbol.iterator]();
      if (typeof key === 'symbol' || key === 'then' || key === 'toJSON' || key === 'constructor') return undefined;
      if (key === 'toString' || key === 'valueOf') return () => label;
      if (key === 'length') return items().length;
      if (key === 'toFixed' || key === 'toLocaleString') return (...a) => Number(3)[key](...a);
      if ($$arrayMethods.has(key)) return (...a) => items()[key](...a);
      if ($$stringMethods.has(key)) return (...a) => label[key](...a);
      if (/^\\d+$/.test(key)) return $$ph(label + ' ' + (Number(key) + 1), depth + 1);
      return $$ph(label + '.' + key, depth + 1);
    },
    apply: () => $$ph(label + '()', depth + 1),
    has: () => true,
    ownKeys: () => [],
  });
}
function $$get(scope, name) { return Object.hasOwn(scope, name) ? scope[name] : Object.hasOwn($$g, name) ? $$g[name] : $$ph(name); }
const $derived = Object.assign((v) => v, { by: (f) => f() });
const $state = Object.assign((v) => v, { raw: (v) => v });`;

/** what the preview helpers define, which are not read from the data */
const PREVIEW_RUNES = new Set(['$derived', '$state']);

/**
 * Asks `resolve` for the component of an element. An error it throws that has no place (a name that holds a path, a file that
 * is a link out of its directory) is thrown again at the element in the template that uses it.
 */
function resolveAt(resolve: ComponentResolver, node: ElementNode, source: string, filename: string | undefined): ResolvedComponent | null | undefined {
  try {
    return resolve(node.name, filename);
  } catch (err) {
    if (err instanceof BraceMLError) throw err;
    throw new BraceMLError(err instanceof Error ? err.message : String(err), source, node.loc.start, filename);
  }
}

/**
 * Returns `function render($$data) { … }` plus the helpers it uses, as JavaScript source.
 * Components found by `resolveComponent` are compiled into the same source as functions of
 * their own. If any of these templates uses `await`, all of them are async.
 */
export function compileRender(ast: Template, options: RenderCompileOptions): string {
  const units: Unit[] = [];
  // by filename, or by tag name for a source without one
  const compiled = new Map<string, Unit>();

  const add = (unit: Unit, key: string): void => {
    units.push(unit);
    compiled.set(key, unit);
    const resolve = options.resolveComponent;
    if (!resolve) return;
    walk(unit.ast, (node) => {
      if (node.type !== 'Element' || !node.component || unit.components.has(node.name)) return;
      const found = resolveAt(resolve, node, unit.source, unit.filename);
      if (!found) return;
      const depKey = found.filename ?? `\0${node.name}`;
      let dep = compiled.get(depKey);
      if (!dep) {
        const fn = `$$c${units.length}_${node.name.replace(/[^\w$]/g, '_')}`;
        const depAst = parse(found.source, { filename: found.filename, allowUnknownTags: options.allowUnknownTags, markdown: options.markdown });
        dep = { fn, ast: depAst, source: found.source, filename: found.filename, components: new Map() };
        // registered before its own components are added, so a component can use itself
        unit.components.set(node.name, dep);
        add(dep, depKey);
      }
      unit.components.set(node.name, dep);
    });
  };
  // inside a strict template's `with`, only `$$` names are the compiled code's own, so a view
  // that uses itself can't be called by the name `render` there
  const root = options.strict ? '$$page' : 'render';
  add({ fn: root, ast, source: options.source, filename: options.filename, components: new Map() }, options.filename ?? '\0');

  const async = units.some((u) => usesAwait(u.ast));
  const functions = units.map((u) =>
    new RenderCompiler({ ...options, source: u.source, filename: u.filename }, async, u.components).compile(u.ast, u.fn),
  );
  // a `with` is a syntax error in strict mode
  const helpers = options.preview ? HELPERS.replace(GET_HELPER, () => PLACEHOLDER_HELPER) : HELPERS;
  // the runes of a preview are defined outside the `with`, so the scope of the data doesn't answer for them
  const strictHelper = options.preview ? STRICT_HELPER.replace("k === 'undefined'", "k === '$derived' || k === '$state' || k === 'undefined'") : STRICT_HELPER;
  if (options.strict) return [helpers, strictHelper, ...functions, 'const render = $$page;'].join('\n');
  return ["'use strict';", helpers, ...functions].join('\n');
}

/** the mark `markCopy` puts before the text it copies, which maps the code after it to the start of the copy */
function leadMark(copy: string): string {
  return leadingMark(copy)?.mark ?? '';
}

/** `import('…')`'s type of a view: its props, by the file's name */
export function checkPropsName(filename: string | undefined): string {
  const base = (filename ?? 'View').split(/[\\/]/).pop()!.replace(/\.braceml$/, '').replace(/[^\w$]/g, '_');
  return `${/^\d/.test(base) ? '_' : ''}${base}Props`;
}

/** what the generated code of a check calls; the real ones are in HELPERS */
const CHECK_HELPERS = `declare function $$esc(v: unknown): string;
declare function $$str(v: unknown): string;
declare function $$attr(name: string, v: unknown): string;
declare function $$cls(v: unknown, at?: string): string;
declare function $$style(parts: unknown[]): string;
declare function $$attrs(list: unknown[], cls?: unknown, sty?: unknown, at?: string): string;
declare function $$tag(v: unknown, at: string): string;
declare function $$void(t: string): boolean;
declare function $$voidError(t: string, at?: string): Error;
declare function $$get(scope: any, name: string): any;
declare function $$component(c: any, name: string, data: any, globals: any, at?: string): any;
declare function $$render(v: unknown, what: string, at?: string): string;
declare const $$never: never;
type $$Rest<T, K extends PropertyKey> = string extends keyof T ? { [k: string]: any } : Omit<T, K>;
declare function $$each<V>(v: V, at: string): 0 extends 1 & V ? any[] : V extends null | undefined ? never[] : V extends string ? string[] : V extends Iterable<infer T> ? T[] : V extends ArrayLike<infer T> ? T[] : any[];`;

/** the path of the file `to`, as written in an import in the file `from`: the module the TypeScript file `to + '.ts'` is */
function importPath(from: string, to: string): string {
  const absolute = (path: string) => /^([A-Za-z]:)?\//.test(path);
  const f = from.replace(/\\/g, '/');
  const t = to.replace(/\\/g, '/');
  // the file names of Windows don't have a case: `D:/work` and `d:/work` are one directory
  const windows = /^[A-Za-z]:\//.test(f) || /^[A-Za-z]:\//.test(t);
  const same = (x: string, y: string) => (windows ? x.toLowerCase() === y.toLowerCase() : x === y);
  const a = f.split('/').slice(0, -1);
  const b = t.split('/');
  let i = 0;
  while (i < a.length && i < b.length - 1 && same(a[i], b[i])) i++;
  // no way from one to the other: another drive, or a path with no root to one with
  if (absolute(t) && (i === 0 || !absolute(f))) return `${t}.js`;
  const up = a.length - i;
  return `${up ? '../'.repeat(up) : './'}${b.slice(i).join('/')}.js`;
}

export interface RenderCheckOptions {
  source: string;
  filename?: string;
  allowUnknownTags?: boolean;
  markdown?: MarkdownConverter;
  resolveComponent?: ComponentResolver;
}

/**
 * A view as TypeScript, to be checked: `export function render($$data: CardProps)` reads the props with their
 * declared types, an expression is where it was written, and a component call is checked against the props the
 * component declares, which are imported from its own file (`views/Card.braceml.ts`, from this function's
 * `compileRenderCheck`). Not for running. `segments` map a position in `code` to the source.
 */
export function compileRenderCheck(ast: Template, options: RenderCheckOptions): { code: string; segments: Segment[][] } {
  const imports = new Map<string, Unit>();
  const components = new Map<string, Unit>();
  const resolve = options.resolveComponent;
  if (resolve && options.filename) {
    walk(ast, (node) => {
      if (node.type !== 'Element' || !node.component || components.has(node.name)) return;
      const found = resolveAt(resolve, node, options.source, options.filename);
      if (!found?.filename) return;
      let unit = imports.get(found.filename);
      if (!unit) {
        // not read: what the component declares is read from its own file by the checker, and a component that doesn't
        // compile is imported all the same, so that its callers need no new compile when it is fixed
        const n = imports.size;
        unit = { fn: `$$c${n}`, type: `$$P${n}`, ast: { type: 'Template', children: [] }, source: found.source, filename: found.filename, components: new Map(), firstUse: node.loc.start };
        imports.set(found.filename, unit);
      }
      components.set(node.name, unit);
    });
  }
  const compiler = new RenderCompiler({ ...options, check: true }, usesAwait(ast), components);
  const importLines = [...imports.values()].map(
    (u) => markLines([`import { render as ${u.fn}, type ${checkPropsName(u.filename)} as ${u.type} } from ${JSON.stringify(importPath(options.filename!, u.filename!))};`], u.firstUse!)[0],
  );
  const { code, offsets, segments } = extractLineOffsets([...importLines, CHECK_HELPERS, compiler.compile(ast, 'render')].join('\n'));
  const joined = joinWithMap(options.source, [{ code, offsets, segments }]);
  return { code: joined.code, segments: joined.segments };
}

class RenderCompiler {
  private readonly code: string[] = [];
  private readonly names = new Set<string>();
  private readonly indentUnit: string;
  private level = 2;
  private uid = 0;

  constructor(
    private readonly opts: RenderCompileOptions,
    private readonly async: boolean,
    private readonly components: Map<string, Unit> = new Map(),
  ) {
    this.indentUnit = opts.indent ?? '  ';
  }

  compile(ast: Template, fn: string): string {
    this.printNodes(ast.children, 0);
    const { declared, destructure } = this.props(ast);
    const body = [destructure, "  let $$out = '';", '  {', ...this.code, '  }', '  return $$out;'];
    if (this.opts.check) return this.compileCheck(ast, fn, body, declared);
    const strict = this.opts.strict;
    // a strict template reads its names from the `with`; otherwise they are declared first
    const names = strict ? [] : [...this.names].filter((n) => !RESERVED.has(n) && !n.startsWith('$$') && !declared.has(n) && !(this.opts.preview && PREVIEW_RUNES.has(n)));
    const file = JSON.stringify(this.opts.filename ?? 'the template');
    return [
      // globals are a scope behind the data, shared with every component, and JavaScript's
      // globals one behind those; $$ctx.pad is the indentation of the caller of a component
      `${this.async ? 'async ' : ''}function ${fn}($$data, $$globals, $$ctx = { pad: '' }) {`,
      names.length ? '  const $$scope = { ...$$globals, ...$$data };' : '',
      names.length ? `  const ${names.map((n) => `${n} = $$get($$scope, ${JSON.stringify(n)})`).join(', ')};` : '',
      ...(strict ? [`  with ($$strict({ ...$$globals, ...$$data }, ${file})) {`, ...body, '  }'] : body),
      '}',
    ]
      .filter((line) => line !== '')
      .join('\n');
  }

  /** the function of a check: the type of the props, and the function with its names declared as `any` */
  private compileCheck(ast: Template, fn: string, body: string[], declared: Set<string>): string {
    const names = [...this.names].filter((n) => !RESERVED.has(n) && !n.startsWith('$$') && !declared.has(n));
    const type = checkPropsName(this.opts.filename);
    return [
      this.propsType(ast, type),
      `export ${this.async ? 'async ' : ''}function ${fn}($$data: ${type}, $$globals: any = {}, $$ctx: any = { pad: '' }) {`,
      names.length ? '  const $$scope: any = { ...$$globals, ...$$data };' : '',
      names.length ? `  const ${names.map((n) => `${n} = $$get($$scope, ${JSON.stringify(n)})`).join(', ')};` : '',
      ...body,
      '}',
    ]
      .filter((line) => line !== '')
      .join('\n');
  }

  /** `export type CardProps = { … }`: what `@props` declares, which the views that use the component are checked against */
  private propsType(ast: Template, name: string): string {
    const found = propsOf(ast);
    if (!found) return `export type ${name} = Record<string, any>;`;
    const at = this.propPositions(found);
    const key = (n: string) => (/^[A-Za-z_$][\w$]*$/.test(n) ? n : JSON.stringify(n));
    const members = found.props.map((p, i) => {
      const type = p.type === undefined ? 'any' : markCopy(this.opts.source, p.type, at.props[i].type!);
      return `${key(p.name)}${isRequired(p) ? '' : '?'}: ${type}`;
    });
    members.push('children?: () => string | Promise<string>');
    // without `...rest`, no index signature: an attribute the component doesn't declare is an error
    // the declared names are taken out of its type, which would otherwise make `count` of `Record<string, string>` a `never` when it is a number
    const declared = [...found.props.map((p) => JSON.stringify(p.name)), '"children"'].join(' | ');
    const rest = found.rest === null ? '' : ` & ${found.restType ? `$$Rest<(${markCopy(this.opts.source, found.restType, at.rest!)}), ${declared}>` : 'Record<string, any>'}`;
    return markLines([`export type ${name} = { ${members.join('; ')} }${rest};`], found.offset)[0];
  }

  /**
   * Where the type and the default of each prop are in the source. Each is looked for after the one before it, so
   * that a default that is the same text as an earlier one is found at its own place.
   */
  private propPositions(found: Props & { offset: number }): { props: { type?: number; default?: number }[]; rest?: number } {
    let cursor = found.offset;
    const at = (text: string): number => {
      const start = leadingMark(markCopy(this.opts.source, text, cursor));
      if (!start) return cursor;
      cursor = start.offset + text.length;
      return start.offset;
    };
    // past the name first: `@props Item as Item` has its type after the name that is the same text
    const props = found.props.map((p) => {
      at(p.name);
      if (p.local !== p.name) at(p.local);
      return { ...(p.type !== undefined && { type: at(p.type) }), ...(p.default !== null && { default: at(p.default) }) };
    });
    if (found.rest !== null) at(found.rest);
    return { props, ...(found.restType !== undefined && { rest: at(found.restType) }) };
  }

  /** the names `@props` declares, and the statement that reads them from the data */
  private props(ast: Template): { declared: Set<string>; destructure: string } {
    const found = propsOf(ast);
    if (!found) return { declared: new Set(), destructure: '' };
    const { props, rest, offset } = found;
    const at = this.opts.check ? this.propPositions(found).props : [];
    const entries = props.map((p, i) => {
      if (p.default === null) return `${JSON.stringify(p.name)}: ${p.local}`;
      // a check reads the default of a typed prop at its `satisfies` only, so that its mistakes are reported once
      if (this.opts.check && p.type !== undefined) return `${JSON.stringify(p.name)}: ${p.local} = $$never`;
      // a default reads names like any other expression, including the props before it
      return `${JSON.stringify(p.name)}: ${p.local} = ${this.expr(p.default, at[i]?.default ?? offset)}`;
    });
    // taken out of `rest`, which holds attributes; a check reads it as given, since a layout prints it with `@render children()`
    entries.push(this.opts.check ? 'children: $$children' : 'children');
    if (rest !== null) entries.push(`...${rest}`);
    const declared = new Set([...props.map((p) => p.local), 'children', ...(rest === null ? [] : [rest])]);
    if (this.opts.check) {
      // the default of a prop is checked against its type, which a destructuring default isn't
      const defaults = props
        .map((p, i) => ({ p, at: at[i] }))
        .filter(({ p }) => p.type !== undefined && p.default !== null)
        // the checker reports a default that is not of the type at `satisfies`
        .map(({ p, at }) => `\n  ${this.expr(p.default!, at.default!)} ${leadMark(this.copy(p.default!, at.default!))}satisfies (${markCopy(this.opts.source, p.type!, at.type!)});`);
      return { declared, destructure: markLines([`  const { ${entries.join(', ')} } = $$data;\n  const children = $$children!;${defaults.join('')}`], offset)[0] };
    }
    return { declared, destructure: `  const { ${entries.join(', ')} } = $$props($$data);` };
  }

  /** `file:line:column` of an offset, for errors thrown while rendering */
  private where(offset: number): string {
    const { line, column } = positionAt(this.opts.source, offset);
    return `${this.opts.filename ? this.opts.filename + ':' : ''}${line}:${column}`;
  }

  private fail(message: string, offset: number): never {
    throw new BraceMLError(message, this.opts.source, offset, this.opts.filename);
  }

  /** Checks that `code` is valid JavaScript, reporting at `offset` if not. */
  private check(code: string, offset: number, what: string): void {
    // V8 parses a deep expression with a deep stack: whether, and where, it overflows depends on the Node version and the
    // platform, and some only do when the render function first runs, with a RangeError and no place in the template
    const deep = walkCode(code, 0, (i, depth) => depth >= MAX_BRACKETS && '([{'.includes(code[i]));
    if (deep.end < code.length && !deep.unclosed) this.fail(`Brackets in an expression nest deeper than ${MAX_BRACKETS} levels`, offset);
    try {
      // inside a function, so that it is parsed as lazily as the render function, which a deep array overflows later
      new AsyncFunction(`async function $$check() {\n${code}\n}`);
    } catch (err) {
      this.fail(`Invalid JavaScript in ${what}: ${(err as Error).message}`, offset);
    }
  }

  /** A checked expression, wrapped in parentheses. */
  private expr(expression: string, offset: number): string {
    this.check(`return (${expression}\n);`, offset, `'${expression}'`);
    scanNames(expression, this.names);
    // with the line break it was checked with, so a `//` comment doesn't swallow the `)`
    const copy = this.copy(expression, offset);
    // a check reports some errors at the `(`: it is marked as the start of the copy
    return `${this.opts.check ? leadMark(copy) : ''}(${copy}\n)`;
  }

  private emit(line: string): void {
    const text = '  '.repeat(this.level) + line;
    this.code.push(this.opts.check ? markLines([text], this.at)[0] : text);
  }

  /** `text` as a copy of the source at or after `offset`, for a check; unchanged otherwise */
  private copy(text: string, offset: number): string {
    return this.opts.check ? markCopy(this.opts.source, text, offset) : text;
  }

  private block(open: string, body: () => void, close = '}'): void {
    this.emit(open);
    this.level++;
    body();
    this.level--;
    this.emit(close);
  }

  /** above 0 while printing a subtree on one line, which adds no whitespace */
  private inline = 0;

  /** one line of output; inside an inline subtree, no line break is added */
  private line(parts: Part[]): void {
    this.emit(`$$out += ${joinParts(this.inline ? parts : [...parts, { lit: '\n' }])};`);
  }

  /** what starts a line at `depth`: the caller's indentation, then this template's own */
  private pad(depth: number): Part[] {
    return this.inline ? [] : [{ code: '$$ctx.pad' }, { lit: this.indentUnit.repeat(depth) }];
  }

  /**
   * Adds `$$out += value`, where `value` renders a snippet or a component. Their lines start
   * with `$$ctx.pad`, which is raised by `depth` while they run, so text the printer didn't
   * break, such as in pre and textarea, is never indented. Inside an inline subtree, no
   * indentation is added.
   */
  private renderAt(depth: number, value: string): void {
    const pad = this.inline ? "''" : `$$saved + ${JSON.stringify(this.indentUnit.repeat(depth))}`;
    this.block('{', () => {
      this.emit('const $$saved = $$ctx.pad;');
      this.emit(`$$ctx.pad = ${pad};`);
      this.emit(`try { $$out += ${value}; } finally { $$ctx.pad = $$saved; }`);
    });
  }

  private get await(): string {
    return this.async ? 'await ' : '';
  }

  private textParts(node: TextNode): Part[] {
    if (node.raw) return [{ lit: node.value }];
    return splitInterpolation(node.value).map((p) =>
      'text' in p ? { lit: p.text } : { code: `$$esc(${this.expr(p.expression, node.loc.start)})` },
    );
  }

  /** A quoted value with `{expr}` parts as a JavaScript string expression. */
  private stringValue(value: string, offset: number): string {
    const parts = splitInterpolation(value).map((p) =>
      'text' in p ? { lit: p.text } : { code: `$$str(${this.expr(p.expression, offset)})` },
    );
    return parts.length === 1 && 'lit' in parts[0] ? JSON.stringify(parts[0].lit) : `(${joinParts(parts)})`;
  }

  private printNodes(nodes: Node[], depth: number): void {
    for (const node of nodes) this.printNode(node, depth);
  }

  /** a block's body: on one line when its children mix text with other nodes, as an element's are */
  private printBody(nodes: Node[], depth: number): void {
    if (this.inline || !mixedContent(nodes)) return this.printNodes(nodes, depth);
    this.emit(`$$out += ${joinParts(this.pad(depth))};`);
    this.inline++;
    this.printNodes(nodes, depth);
    this.inline--;
    this.emit(`$$out += ${joinParts([{ lit: '\n' }])};`);
  }

  /** the offset of the node being printed, which a check marks its lines with */
  private at = 0;

  private printNode(node: Node, depth: number): void {
    const outer = this.at;
    this.at = node.loc.start;
    this.printNodeAt(node, depth);
    this.at = outer;
  }

  private printNodeAt(node: Node, depth: number): void {
    const pad = this.pad(depth);
    switch (node.type) {
      case 'Text':
        return this.line([...pad, ...this.textParts(node)]);
      case 'Comment':
        return this.line([...pad, { lit: `<!-- ${commentText(node.value)} -->` }]);
      case 'Doctype':
        return this.line([...pad, { lit: doctype(node.value) }]);
      case 'Element':
        // a preview draws the template of any target
        if (node.typeArguments && !this.opts.preview) this.fail(TYPE_ARGUMENTS_ERROR, node.loc.start);
        return node.component ? this.printComponent(node, depth) : this.printElement(node, depth);
      case 'Special':
        switch (node.kind) {
          // read into names before anything is printed, in `compile`
          case 'props':
            return;
          case 'render': {
            // as in Svelte, only a call: its result is inserted unescaped
            if (!/^[\p{ID_Start}_$][\p{ID_Continue}$\s.?]*\([\s\S]*\)$/u.test(node.expression.trim())) {
              this.fail(`'@render ${node.expression}' must call a snippet or function, such as '@render row(item)'`, node.loc.start);
            }
            const value = `${this.await}${this.expr(node.expression, node.expressionLoc?.start ?? node.loc.start)}`;
            const render = () => this.renderAt(depth, `$$render(${value}, ${JSON.stringify(node.expression)}, ${JSON.stringify(this.where(node.loc.start))})`);
            const callee = /^\s*([\p{ID_Start}_$][\p{ID_Continue}$]*)\s*(\?\.)?\s*\(/u.exec(node.expression);
            // a preview has no caller to pass the snippets in
            if (this.opts.preview && callee) return this.block(`if (typeof ${callee[1]} === 'function' && !${callee[1]}.$$ph) {`, render);
            return render();
          }
          case 'html':
            return this.line([...pad, { code: `$$str(${this.expr(node.expression, node.expressionLoc?.start ?? node.loc.start)})` }]);
          case 'const': {
            // a preview reads a rune as the value it is given, see PREVIEW_RUNES
            const rune = this.opts.preview ? null : constRuneError(node.expression, 'html');
            if (rune) this.fail(rune, node.loc.start);
            this.check(`const ${node.expression};`, node.loc.start, `'@const ${node.expression}'`);
            scanNames(node.expression, this.names);
            return this.emit(`const ${this.copy(node.expression, node.expressionLoc?.start ?? node.loc.start)};`);
          }
          case 'debug':
            if (!node.expression) return this.emit('debugger;');
            this.check(`console.log({ ${node.expression} });`, node.loc.start, `'@debug ${node.expression}'`);
            scanNames(node.expression, this.names);
            // a check doesn't need `console`, which a project's `lib` may not have
            if (this.opts.check) return this.emit(`void { ${this.copy(node.expression, node.expressionLoc?.start ?? node.loc.start)} };`);
            return this.emit(`$$debug({ ${node.expression} });`);
        }
        return;
      case 'Switch':
        return this.printNode(switchToIf(node), depth);
      case 'If': {
        const [first, ...others] = node.branches;
        const head = (test: string, loc: { start: number } | undefined) => `if (${this.expr(test, loc?.start ?? node.loc.start)}) {`;
        if (!others.length) return this.block(head(first.test!, first.testLoc), () => this.printBody(first.children, depth));
        // a labeled block of separate `if`s, not `else if` after `else if`: the JavaScript parser nests each of those one
        // level deeper, and 1,500 of them end in a RangeError
        const label = `$$if${this.uid++}`;
        return this.block(`${label}: {`, () => {
          for (const b of node.branches) {
            this.block(b.test === null ? '{' : head(b.test, b.testLoc), () => {
              this.printBody(b.children, depth);
              if (b.test !== null) this.emit(`break ${label};`);
            });
          }
        });
      }
      case 'Each': {
        const n = this.uid++;
        const list = `$$list${n}`;
        const i = `$$i${n}`;
        if (node.pattern) this.check(`let ${node.pattern} = 0;`, node.loc.start, `'${node.pattern}'`);
        if (node.index) this.check(`let ${node.index} = 0;`, node.loc.start, `'${node.index}'`);
        if (node.pattern && node.index) this.check(`let ${node.pattern} = 0, ${node.index} = 0;`, node.loc.start, `'${node.pattern}, ${node.index}'`);
        // the defaults and computed keys of a pattern read names, like any expression
        if (node.pattern) scanNames(node.pattern, this.names);
        return this.block('{', () => {
          const header = node.headerLoc?.start ?? node.loc.start;
          this.emit(`const ${list} = $$each(${this.expr(node.collection, header)}, ${JSON.stringify(this.where(node.loc.start))});`);
          this.block(`for (let ${i} = 0; ${i} < ${list}.length; ${i}++) {`, () => {
            if (node.pattern) this.emit(`const ${this.copy(node.pattern, header)} = ${list}[${i}];`);
            if (node.index) this.emit(`const ${this.copy(node.index, header)} = ${i};`);
            // the key is not used to print, but it is checked, and a check reads it with the names of the item in scope
            if (node.key?.trim()) {
              const key = this.expr(node.key, header);
              if (this.opts.check) this.emit(`void ${key};`);
            }
            this.printBody(node.children, depth);
          });
          if (node.fallback) this.block(`if (${list}.length === 0) {`, () => this.printBody(node.fallback!, depth));
        });
      }
      case 'Await': {
        // the pending branch is skipped: the function waits for the value
        const n = this.uid++;
        const value = `$$value${n}`;
        const ok = `$$ok${n}`;
        for (const name of [node.thenValue, node.catchError]) {
          if (name) {
            this.check(`let ${name} = 0;`, node.loc.start, `'${name}'`);
            scanNames(name, this.names);
          }
        }
        if (this.opts.check) {
          // a check keeps the type of the value for the branch that reads it: `$$value` is a `const`, not a `let` that
          // the error of a `catch` is also assigned to, which would make it `any`
          return this.block('{', () => {
            this.emit(`const ${value} = await ${this.expr(node.expression, node.expressionLoc?.start ?? node.loc.start)};`);
            if (node.then) this.block('{', () => {
              if (node.thenValue) this.emit(`const ${node.thenValue} = ${value};`);
              this.printBody(node.then!, depth);
            });
            if (node.catch) this.block('{', () => {
              if (node.catchError) this.emit(`const ${node.catchError}: any = undefined;`);
              this.printBody(node.catch!, depth);
            });
          });
        }
        return this.block('{', () => {
          this.emit(`let ${value}, ${ok} = true;`);
          this.emit(`try { ${value} = await ${this.expr(node.expression, node.expressionLoc?.start ?? node.loc.start)}; } catch ($$e) { ${ok} = false; ${value} = $$e; }`);
          this.emit(`if (${ok}) {`);
          this.level++;
          if (node.thenValue) this.emit(`const ${node.thenValue} = ${value};`);
          if (node.then) this.printBody(node.then, depth);
          this.level--;
          this.emit('} else {');
          this.level++;
          if (node.catch) {
            if (node.catchError) this.emit(`const ${node.catchError} = ${value};`);
            this.printBody(node.catch, depth);
          } else {
            this.emit(`throw ${value};`);
          }
          this.level--;
          this.emit('}');
        });
      }
      case 'Defer':
        return this.fail("'defer' block is not supported by the html target. It is Angular's", node.loc.start);
      case 'Key':
        // a check keeps the expression, so that its errors are reported
        if (this.opts.check) this.emit(`void ${this.expr(node.expression, node.expressionLoc?.start ?? node.loc.start)};`);
        else this.expr(node.expression, node.loc.start);
        return this.block('{', () => this.printBody(node.children, depth));
      case 'Snippet':
        const signature = jsSignature(node.signature);
        this.check(`function ${signature} {}`, node.loc.start, `'snippet ${node.signature}'`);
        scanNames(signature, this.names);
        // a check keeps the types the signature is written with
        const printed = this.opts.check ? this.copy(node.signature, node.signatureLoc?.start ?? node.loc.start) : signature;
        return this.block(`${this.async ? 'async ' : ''}function ${printed} {`, () => {
          this.emit("let $$out = '';");
          this.printBody(node.children, 0);
          this.emit('return $$out;');
        });
    }
  }

  private printElement(el: ElementNode, depth: number): void {
    if (el.name === 'svelte:element') return this.printDynamicElement(el, depth);
    // what these hold is shown where it is written; the others only listen to events
    if (this.opts.preview && /^svelte:(head|boundary|fragment)$/.test(el.name)) {
      return this.printNodes((el.children ?? []).filter((n) => n.type !== 'Snippet'), depth);
    }
    if (this.opts.preview && /^svelte:(window|document|body|options)$/.test(el.name)) return;
    if (el.name.startsWith('svelte:')) this.fail(`<${el.name}> is not supported by the html target`, el.loc.start);
    this.printTag(el, depth, { lit: el.name }, !el.component && VOID_ELEMENTS.has(el.name.toLowerCase()));
  }

  /** `svelte:element this={tag}`: the name is read from the data and checked when the page renders. */
  private printDynamicElement(el: ElementNode, depth: number): void {
    const at = el.attributes.find((a) => a.kind !== 'spread' && a.kind !== 'attach' && a.name === 'this');
    if (!at || at.kind !== 'expression') this.fail("'svelte:element' needs this={tag}", el.loc.start);
    const tag = `$$tag${this.uid++}`;
    const rest = { ...el, attributes: el.attributes.filter((a) => a !== at) };
    this.block('{', () => {
      this.emit(`const ${tag} = $$tag(${this.expr(at.expression, at.loc.start)}, ${JSON.stringify(this.where(el.loc.start))});`);
      this.printTag(rest, depth, { code: tag }, null, tag);
    });
  }

  /** `isVoid` is null when the name is only known at render time, in `dynamic`. */
  private printTag(el: ElementNode, depth: number, name: Part, isVoid: boolean | null, dynamic?: string): void {
    const pad = this.pad(depth);
    const open: Part[] = [{ lit: '<' }, name, ...this.attributes(el)];
    const closeTag: Part[] = dynamic
      ? [{ code: `($$void(${dynamic}) ? '' : '</' + ${dynamic} + '>')` }]
      : [{ lit: `</${(name as { lit: string }).lit}>` }];
    const children = el.children ?? [];

    if (children.length === 0) {
      const end: Part = dynamic ? { code: `($$void(${dynamic}) ? '>' : '></' + ${dynamic} + '>')` } : { lit: isVoid ? '>' : `></${(name as { lit: string }).lit}>` };
      return this.line([...pad, ...open, end]);
    }
    if (isVoid) this.fail(voidChildrenError(el.name), el.loc.start);
    if (dynamic) this.emit(`if ($$void(${dynamic})) throw $$voidError(${dynamic}, ${JSON.stringify(this.where(el.loc.start))});`);

    // whitespace inside pre and textarea is content, and text next to other nodes has exactly
    // the spaces its quotes contain, so nothing may be added there
    if (this.inline || (!dynamic && /^(pre|textarea)$/i.test(el.name)) || mixedContent(children)) {
      this.inline++;
      this.emit(`$$out += ${joinParts([...pad, ...open, { lit: '>' }])};`);
      this.block('{', () => this.printNodes(children, depth + 1));
      this.inline--;
      return this.line(closeTag);
    }

    const only = children[0];
    if (children.length === 1 && only.type === 'Text' && !only.value.includes('\n')) {
      return this.line([...pad, ...open, { lit: '>' }, ...this.textParts(only), ...closeTag]);
    }

    this.line([...pad, ...open, { lit: '>' }]);
    this.block('{', () => this.printNodes(children, depth + 1));
    this.line([...pad, ...closeTag]);
  }

  /** The value of a `class:x` or `style:x` directive, as an expression. */
  private directiveValue(a: Attribute & { name: string }, name: string): string {
    if (a.kind === 'expression') return this.expr(a.expression, a.loc.start);
    if (a.kind === 'static' && a.value !== null) {
      // "{flag}" alone is the value of flag, not its text: false drops the class, as it does in Svelte
      const parts = splitInterpolation(a.value);
      if (parts.length === 1 && 'expression' in parts[0]) return this.expr(parts[0].expression, a.loc.start);
      return this.stringValue(a.value, a.loc.start);
    }
    return this.expr(name, a.loc.start);
  }

  private attributes(el: ElementNode): Part[] {
    // each attribute's output in source order; class and style are filled in after the loop
    // with a spread, class and style are where their attribute is, and their directives are added at run time
    type Named = { name: string; parts: Part[]; value?: string };
    type Item = Named | { spread: string };
    const items: Item[] = [];
    const idItem = el.id === null ? null : { name: 'id', parts: [{ lit: ` id="${escapeAttr(el.id)}"` }] };
    const classItem: Named = { name: 'class', parts: [] };
    const styleItem: Named = { name: 'style', parts: [] };
    const classes: string[] = el.classes.map((c) => JSON.stringify(c));
    const classDirectives: string[] = [];
    let dynamicClass = false;
    let style: string | null = null;
    let styleAttr: Attribute | null = null;
    const styles: string[] = [];

    if (idItem) items.push(idItem);
    const place = (item: Item) => {
      if (!items.includes(item)) items.push(item);
    };
    const attributes = this.opts.preview ? el.attributes.map(previewAttribute).filter((a) => a !== null) : el.attributes;
    const spread = attributes.some((a) => a.kind === 'spread');
    if (classes.length && !attributes.some((a) => 'name' in a && a.name === 'class')) place(classItem);
    for (const a of attributes) {
      if (a.kind === 'spread') {
        items.push({ spread: this.expr(a.expression, a.loc.start) });
      } else if (a.kind === 'attach') {
        this.fail("'{@attach}' is not supported by the html target", a.loc.start);
      } else if (a.name === 'class') {
        place(classItem);
        if (a.kind === 'expression') {
          classes.push(`$$cls(${this.expr(a.expression, a.loc.start)}, ${JSON.stringify(this.where(a.loc.start))})`);
          dynamicClass = true;
        } else if (a.value) {
          classes.push(this.stringValue(a.value, a.loc.start));
          if (a.value.includes('{')) dynamicClass = true;
        }
      } else if (a.name.startsWith('class:')) {
        if (!spread) place(classItem);
        const name = a.name.slice(6);
        (spread ? classDirectives : classes).push(`{ ${JSON.stringify(name)}: ${this.directiveValue(a, name)} }`);
        dynamicClass = true;
      } else if (a.name.startsWith('style:')) {
        if (!spread) place(styleItem);
        const [name, ...modifiers] = a.name.slice(6).split('|');
        styles.push(`[${JSON.stringify(name)}, ${this.directiveValue(a, name)}${modifiers.includes('important') ? ', 1' : ''}]`);
      } else if (a.name === 'style' && (a.kind === 'expression' || a.value !== null)) {
        place(styleItem);
        styleAttr = a;
        style = a.kind === 'expression' ? this.expr(a.expression, a.loc.start) : this.stringValue(a.value!, a.loc.start);
      } else {
        items.push({ name: a.name, parts: this.plainAttribute(a) });
      }
    }

    if (dynamicClass) {
      classItem.parts.push({ code: `$$attr("class", $$cls([${classes.join(', ')}]) || null)` });
    } else if (classes.length) {
      const names = classes.map((c) => JSON.parse(c) as string);
      classItem.parts.push({ lit: ` class="${escapeAttr(names.join(' '))}"` });
    }
    if (styles.length) {
      const all = style === null ? styles : [`[null, ${style}]`, ...styles];
      styleItem.parts.push({ code: `$$attr("style", $$style([${all.join(', ')}]) || null)` });
    } else if (styleAttr) {
      styleItem.parts.push(...this.plainAttribute(styleAttr));
    }

    if (spread) {
      // merged at runtime, where a later attribute replaces an earlier one, as in Svelte
      if (classDirectives.length) classItem.value = `[${classes.join(', ')}]`;
      if (styles.length && style !== null) styleItem.value = style;
      const list = items.map((i) =>
        'spread' in i ? `[${i.spread}]` : i.value !== undefined ? `[${JSON.stringify(i.name)}, '', ${i.value}]` : `[${JSON.stringify(i.name)}, ${joinParts(i.parts)}]`,
      );
      const directives = `, ${classDirectives.length ? `[${classDirectives.join(', ')}]` : 'null'}, ${styles.length ? `[${styles.join(', ')}]` : 'null'}`;
      return [{ code: `$$attrs([${list.join(', ')}]${directives}, ${JSON.stringify(this.where(el.loc.start))})` }];
    }
    // without one: the id, the class, then the rest as written, with style directives alone last
    const order = [idItem, classItem, ...items.filter((i) => i !== idItem && i !== classItem && (styleAttr || i !== styleItem))];
    if (!styleAttr) order.push(styleItem);
    return order.flatMap((i) => (i && !('spread' in i) ? i.parts : []));
  }

  /** An attribute other than class, style, a spread or an attachment. */
  private plainAttribute(a: Attribute): Part[] {
    if (a.kind === 'spread' || a.kind === 'attach') return [];
    if (SVELTE_DIRECTIVE.test(a.name)) {
      this.fail(`'${a.name.split(':')[0]}:' directives can't be rendered to HTML`, a.loc.start);
    }
    if (a.kind === 'expression') {
      if (/^on[a-z]/i.test(a.name)) {
        this.fail(`Event handlers can't be rendered to HTML. Attach '${a.name}' in client-side code.`, a.loc.start);
      }
      return [{ code: `$$attr(${JSON.stringify(a.name)}, ${this.expr(a.expression, a.loc.start)})` }];
    }
    if (a.value === null) return [{ lit: ` ${a.name}` }];
    if (a.value.includes('{')) {
      const value = splitInterpolation(a.value).map((p) =>
        'text' in p ? { lit: escapeAttr(p.text) } : { code: `$$esc(${this.expr(p.expression, a.loc.start)})` },
      );
      return [{ lit: ` ${a.name}="` }, ...value, { lit: '"' }];
    }
    return [{ lit: ` ${a.name}=${quoteAttr(a.value)}` }];
  }

  /** a component a preview has no source for: its name and its children, in a dashed box */
  private printBox(el: ElementNode, depth: number): void {
    const pad = this.pad(depth);
    this.line([...pad, { lit: `${BOX}<small>${el.name}</small>` }]);
    this.block('{', () => this.printNodes((el.children ?? []).filter((n) => n.type !== 'Snippet'), depth + 1));
    this.line([...pad, { lit: '</div>' }]);
  }

  /** an attribute the component's `@props` doesn't declare is a mistake; a spread isn't checked */
  private checkProps(el: ElementNode, unit: Unit): void {
    const found = propsOf(unit.ast);
    if (!found || found.rest !== null) return;
    const declared = new Set(found.props.map((p) => p.name));
    const check = (name: string, offset: number) => {
      if (declared.has(name) || name === 'children') return;
      const list = declared.size ? `It declares ${[...declared].join(', ')}` : 'It declares none';
      this.fail(`'${el.name}' has no prop '${name}'. ${list}`, offset);
    };
    if (el.id !== null) check('id', el.loc.start);
    if (el.classes.length) check('class', el.loc.start);
    for (const a of el.attributes) {
      // directives are reported or left out on their own
      if ('name' in a && !a.name.includes(':') && !(this.opts.preview && previewAttribute(a) === null)) check(a.name, a.loc.start);
    }
    for (const child of el.children ?? []) {
      if (child.type === 'Snippet') check(splitSnippetSignature(child.signature).name, child.loc.start);
    }
  }

  private printComponent(el: ElementNode, depth: number): void {
    if (this.opts.preview && !this.components.has(el.name)) return this.printBox(el, depth);
    const props: string[] = [];
    // a check marks where each property is written, which is where the checker reports a mistake in it
    const key = (name: string, offset: number) => `${this.opts.check ? markColumn(offset) : ''}${JSON.stringify(name)}`;
    if (el.id !== null) props.push(`${this.opts.check ? markColumn(el.loc.start) : ''}id: ${JSON.stringify(el.id)}`);
    const classes = el.classes.map((c) => JSON.stringify(c));
    let classAt = props.length;
    let bareClass = false;

    const attributes = this.opts.preview ? el.attributes.map(previewAttribute).filter((a) => a !== null) : el.attributes;
    for (const a of attributes) {
      if (a.kind === 'spread') {
        props.push(`...${this.expr(a.expression, a.loc.start)}`);
      } else if (a.kind === 'attach' || a.name.includes(':')) {
        this.fail(`'${a.kind === 'attach' ? '{@attach}' : a.name}' is not supported on a component in the html target`, a.loc.start);
      } else if (a.name === 'class') {
        classAt = props.length;
        if (a.kind === 'expression') classes.push(`$$cls(${this.expr(a.expression, a.loc.start)}, ${JSON.stringify(this.where(a.loc.start))})`);
        else if (a.value) classes.push(this.stringValue(a.value, a.loc.start));
        // `class=""` arrives as '', as a prop does in Svelte
        else if (a.value === '') classes.push('""');
        // a bare `class` is true, as any bare attribute is
        else bareClass = true;
      } else if (a.kind === 'expression') {
        props.push(`${key(a.name, a.loc.start)}: ${this.expr(a.expression, a.loc.start)}`);
      } else {
        props.push(`${key(a.name, a.loc.start)}: ${a.value === null ? 'true' : this.stringValue(a.value, a.loc.start)}`);
      }
    }
    // where the class attribute is, or else before the spreads, so that a later spread's class replaces it, as in Svelte
    // without a spread nothing can replace it, and it stays after the other props
    if (classes.length) {
      const at = attributes.find((a) => 'name' in a && a.name === 'class')?.loc.start ?? el.loc.start;
      props.splice(attributes.some((a) => a.kind === 'spread') ? classAt : props.length, 0, `${this.opts.check ? markColumn(at) : ''}class: $$cls([${classes.join(', ')}])`);
    } else if (bareClass) {
      const at = attributes.find((a) => 'name' in a && a.name === 'class')!.loc.start;
      props.splice(attributes.some((a) => a.kind === 'spread') ? classAt : props.length, 0, `${this.opts.check ? markColumn(at) : ''}class: true`);
    }

    // a component that wasn't resolved to a source is read from the data like any other name
    const resolved = this.components.get(el.name);
    // a check leaves that to the checker, so that the result for a view doesn't depend on another file's source
    if (resolved && !this.opts.check) this.checkProps(el, resolved);
    if (!resolved) {
      // read from the data as written, so it is a JavaScript name, or members of one: `My-Card` would be a subtraction
      if (!COMPONENT_NAME.test(el.name)) this.fail(`'${el.name}' is not a component name: a component that is passed in the data is a JavaScript name, such as Card or Ui.Card`, el.loc.start);
      scanNames(el.name, this.names);
    }
    const children = el.children ?? [];
    const snippets = children.filter((c) => c.type === 'Snippet');
    const body = children.filter((c) => c.type !== 'Snippet');
    const n = this.uid++;
    const propsName = `$$props${n}`;

    this.block('{', () => {
      for (const s of snippets) this.printNode(s, 0);
      const names = snippets.map((s) => (s.type === 'Snippet' ? splitSnippetSignature(s.signature).name : ''));
      const snippetNames = names.map((n, i) => (this.opts.check ? `${markColumn(snippets[i].loc.start)}${n}` : n));
      // the mark is where a missing prop is reported
      const declaration = this.opts.check ? `${markColumn(el.loc.start)}${propsName}${resolved?.type ? `: ${resolved.type}` : ': any'}` : propsName;
      this.emit(`const ${declaration} = { ${[...props, ...snippetNames].join(', ')} };`);
      if (body.length) {
        this.block(`${propsName}.children = ${this.async ? 'async ' : ''}() => {`, () => {
          this.emit("let $$out = '';");
          this.printBody(body, 0);
          this.emit('return $$out;');
        }, '};');
      }
      const name = JSON.stringify(el.name);
      const where = JSON.stringify(this.where(el.loc.start));
      const fn = resolved ? resolved.fn : `$$component(${el.name}, ${name}, $$data, $$globals, ${where})`;
      const call = `${this.await}${fn}(${propsName}, $$globals, $$ctx)`;
      this.renderAt(depth, `$$render(${call}, ${name}, ${where})`);
    });
  }
}

/**
 * A snippet signature as JavaScript: `row<T>(item: T, i?: number = 0)` is `row(item, i = 0)`. The
 * markup of a .svelte, .vue or .tsx component is previewed with the html target, and its snippets
 * may carry types.
 */
function jsSignature(signature: string): string {
  const { name, params } = splitSnippetSignature(signature);
  const parts: string[] = [];
  let start = 0;
  for (const comma of scanParams(params).commas) {
    parts.push(params.slice(start, comma));
    start = comma + 1;
  }
  parts.push(params.slice(start));
  return `${name}(${parts.map((p) => p.trim()).filter(Boolean).map(withoutType).join(', ')})`;
}

/**
 * The top-level commas of a parameter list, and the `:` and `=` of its last parameter. A `<` after the `:` opens
 * type arguments, whose commas and `>` are skipped; before it, or after the `=`, it is less-than.
 */
function scanParams(text: string): { commas: number[]; colon: number; equals: number } {
  const commas: number[] = [];
  let colon = -1;
  let equals = -1;
  let bare = false; // a default came before any type: nothing to remove
  let skipTo = 0;
  walkCode(text, 0, (i, depth) => {
    if (i < skipTo || depth > 0) return;
    const c = text[i];
    if (c === ',') {
      commas.push(i);
      colon = equals = -1;
      bare = false;
    } else if (c === '<' && colon !== -1 && equals === -1) skipTo = Math.max(typeArgumentsEnd(text, i), i + 1);
    else if (c === ':' && colon === -1 && !bare) colon = i;
    else if (c === '=' && text[i + 1] !== '>') {
      if (colon === -1) bare = true;
      else if (equals === -1 && text[i + 1] !== '=') equals = i;
    }
  });
  return { commas, colon, equals };
}

/** `{ a, b }: Props` is `{ a, b }`, `x?: number = 1` is `x = 1` */
function withoutType(param: string): string {
  const { colon, equals } = scanParams(param);
  if (colon === -1) return param.replace(/\?$/, '');
  const pattern = param.slice(0, colon).trim().replace(/\?$/, '');
  return equals === -1 ? pattern : `${pattern} ${param.slice(equals).trim()}`;
}
