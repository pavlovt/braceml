import { BraceMLError, doctype, mixedContent, parse, switchToIf, VOID_ELEMENTS, walk } from '@braceml/core';
import type { Attribute, ElementNode, Node, Template } from '@braceml/core';

/**
 * Compiles a template to the source of a JavaScript function, `render(data)`,
 * that returns the HTML. Names the template uses are read from `data`.
 * Expressions mean what they mean in the svelte target, and their output is
 * HTML-escaped. The layout matches the static html target.
 */

const AsyncFunction = Object.getPrototypeOf(async function () {}).constructor as new (code: string) => unknown;

/** Inlined into every compiled template, so the output needs no runtime. */
const HELPERS = `const $$escapes = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
function $$str(v) { return v == null ? '' : String(v); }
function $$esc(v) { return $$str(v).replace(/[&<>"']/g, (c) => $$escapes[c]); }
function $$attr(name, v) {
  if (v == null || v === false) return '';
  return v === true ? ' ' + name : ' ' + name + '="' + $$esc(v) + '"';
}
function $$cls(v) {
  if (!v) return '';
  if (typeof v === 'string' || typeof v === 'number') return String(v);
  if (Array.isArray(v)) return v.map($$cls).filter(Boolean).join(' ');
  if (typeof v === 'object') return Object.keys(v).filter((k) => v[k]).join(' ');
  return '';
}
function $$style(parts) {
  return parts.filter(([, v]) => v != null && v !== false && v !== '').map(([k, v]) => (k === null ? v : k + ': ' + v)).join('; ');
}
function $$spread(props) {
  let s = '';
  for (const k in props) {
    const v = props[k];
    if (typeof v === 'function' || k.startsWith('$$')) continue;
    s += $$attr(k, k === 'class' ? $$cls(v) || null : v);
  }
  return s;
}
function $$each(v) { return v == null ? [] : Array.isArray(v) ? v : Array.from(v); }
function $$component(c, name) {
  if (typeof c !== 'function') throw new Error("Component '" + name + "' is not defined. Pass it in the data.");
  return c;
}
function $$render(v, what) {
  if (v != null && typeof v.then === 'function') throw new Error("'" + what + "' returned a promise. Use await in this template, or call it from an async one.");
  return $$str(v);
}
function $$indent(s, pad) { return pad ? s.replace(/^(?=.)/gm, pad) : s; }`;

const RESERVED = new Set(
  ('break case catch class const continue debugger default delete do else enum export extends false finally for ' +
    'function if implements import in instanceof interface let new null package private protected public return ' +
    'static super switch this throw true try typeof var void while with yield await arguments eval').split(' '),
);

const SVELTE_DIRECTIVE = /^(bind|use|transition|in|out|animate|on|let):/;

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
  const out: ({ text: string } | { expression: string })[] = [];
  let text = '';
  let i = 0;
  while (i < value.length) {
    if (value[i] !== '{') {
      text += value[i++];
      continue;
    }
    const end = matchingBrace(value, i);
    if (end === -1) {
      text += value.slice(i);
      break;
    }
    if (text) out.push({ text });
    text = '';
    out.push({ expression: value.slice(i + 1, end).trim() });
    i = end + 1;
  }
  if (text) out.push({ text });
  return out;
}

/** Index of the `}` that closes the `{` at `open`, skipping JS strings; -1 if none. */
function matchingBrace(s: string, open: number): number {
  let depth = 0;
  for (let i = open; i < s.length; i++) {
    const c = s[i];
    if (c === '"' || c === "'" || c === '`') {
      i = skipString(s, i);
    } else if (c === '{') depth++;
    else if (c === '}' && --depth === 0) return i;
  }
  return -1;
}

function skipString(s: string, start: number): number {
  const quote = s[start];
  for (let i = start + 1; i < s.length; i++) {
    if (s[i] === '\\') i++;
    else if (quote === '`' && s[i] === '$' && s[i + 1] === '{') {
      const end = matchingBrace(s, i + 1);
      if (end === -1) return s.length;
      i = end;
    } else if (s[i] === quote) return i;
  }
  return s.length;
}

/** Adds the identifiers an expression reads (not property names) to `names`. Extra names are harmless. */
function scanNames(code: string, names: Set<string>): void {
  let i = 0;
  while (i < code.length) {
    const c = code[i];
    if (c === '"' || c === "'") {
      i = skipString(code, i) + 1;
    } else if (c === '`') {
      // only the ${…} parts of a template literal are code
      const end = skipString(code, i);
      const body = code.slice(i + 1, end);
      for (let j = 0; j < body.length; j++) {
        if (body[j] === '\\') j++;
        else if (body[j] === '$' && body[j + 1] === '{') {
          const close = matchingBrace(body, j + 1);
          scanNames(body.slice(j + 2, close === -1 ? body.length : close), names);
          j = close === -1 ? body.length : close;
        }
      }
      i = end + 1;
    } else if (c === '/' && code[i + 1] === '/') {
      const nl = code.indexOf('\n', i);
      i = nl === -1 ? code.length : nl;
    } else if (c === '/' && code[i + 1] === '*') {
      const close = code.indexOf('*/', i + 2);
      i = close === -1 ? code.length : close + 2;
    } else if (/[0-9]/.test(c)) {
      while (i < code.length && /[\w.]/.test(code[i])) i++;
    } else if (/[A-Za-z_$]/.test(c)) {
      const start = i;
      while (i < code.length && /[\w$]/.test(code[i])) i++;
      let p = start - 1;
      while (p >= 0 && /\s/.test(code[p])) p--;
      const property = code[p] === '.' && code.slice(p - 2, p + 1) !== '...';
      if (!property) names.add(code.slice(start, i));
    } else {
      i++;
    }
  }
}

function escapeAttr(value: string): string {
  return value.replace(/"/g, '&quot;');
}

function quoteAttr(value: string): string {
  if (value.includes('"') && !value.includes("'")) return `'${value}'`;
  return `"${escapeAttr(value)}"`;
}

/** The expressions a node itself holds, without its children. */
function* expressionsOf(node: Node): Generator<string> {
  const interpolated = function* (value: string) {
    for (const part of splitInterpolation(value)) if ('expression' in part) yield part.expression;
  };
  switch (node.type) {
    case 'Text':
      yield* interpolated(node.value);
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
      break;
    case 'Await':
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
    for (const e of expressionsOf(node)) if (/\bawait\b/.test(e)) found = true;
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
  resolveComponent?: ComponentResolver;
}

/** A template compiled to one function of the output: the page, or a component it uses. */
interface Unit {
  fn: string;
  ast: Template;
  source: string;
  filename?: string;
  /** components this template uses that were resolved to sources, by tag name */
  components: Map<string, Unit>;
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
      const found = resolve(node.name, unit.filename);
      if (!found) return;
      const depKey = found.filename ?? `\0${node.name}`;
      let dep = compiled.get(depKey);
      if (!dep) {
        const fn = `$$c${units.length}_${node.name.replace(/[^\w$]/g, '_')}`;
        const depAst = parse(found.source, { filename: found.filename, allowUnknownTags: options.allowUnknownTags });
        dep = { fn, ast: depAst, source: found.source, filename: found.filename, components: new Map() };
        // registered before its own components are added, so a component can use itself
        unit.components.set(node.name, dep);
        add(dep, depKey);
      }
      unit.components.set(node.name, dep);
    });
  };
  add({ fn: 'render', ast, source: options.source, filename: options.filename, components: new Map() }, options.filename ?? '\0');

  const async = units.some((u) => usesAwait(u.ast));
  const functions = units.map((u) =>
    new RenderCompiler({ ...options, source: u.source, filename: u.filename }, async, u.components).compile(u.ast, u.fn),
  );
  return ["'use strict';", HELPERS, ...functions].join('\n');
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
    const names = [...this.names].filter((n) => !RESERVED.has(n) && !n.startsWith('$$') && !(n in globalThis));
    return [
      // globals are a scope behind the data, shared with every component
      `${this.async ? 'async ' : ''}function ${fn}($$data, $$globals) {`,
      names.length ? `  const { ${names.join(', ')} } = { ...$$globals, ...$$data };` : '',
      "  let $$out = '';",
      '  {',
      ...this.code,
      '  }',
      '  return $$out;',
      '}',
    ]
      .filter((line) => line !== '')
      .join('\n');
  }

  private fail(message: string, offset: number): never {
    throw new BraceMLError(message, this.opts.source, offset, this.opts.filename);
  }

  /** Checks that `code` is valid JavaScript, reporting at `offset` if not. */
  private check(code: string, offset: number, what: string): void {
    try {
      new AsyncFunction(code);
    } catch (err) {
      this.fail(`Invalid JavaScript in ${what}: ${(err as Error).message}`, offset);
    }
  }

  /** A checked expression, wrapped in parentheses. */
  private expr(expression: string, offset: number): string {
    this.check(`return (${expression}\n);`, offset, `'${expression}'`);
    scanNames(expression, this.names);
    return `(${expression})`;
  }

  private emit(line: string): void {
    this.code.push('  '.repeat(this.level) + line);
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

  private pad(depth: number): string {
    return this.inline ? '' : this.indentUnit.repeat(depth);
  }

  private get await(): string {
    return this.async ? 'await ' : '';
  }

  private textParts(value: string, offset: number): Part[] {
    return splitInterpolation(value).map((p) =>
      'text' in p ? { lit: p.text } : { code: `$$esc(${this.expr(p.expression, offset)})` },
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

  private printNode(node: Node, depth: number): void {
    const pad = this.pad(depth);
    switch (node.type) {
      case 'Text':
        return this.line([{ lit: pad }, ...this.textParts(node.value, node.loc.start)]);
      case 'Comment':
        return this.line([{ lit: `${pad}<!-- ${node.value} -->` }]);
      case 'Doctype':
        return this.line([{ lit: pad + doctype(node.value) }]);
      case 'Element':
        return node.component ? this.printComponent(node, depth) : this.printElement(node, depth);
      case 'Special':
        switch (node.kind) {
          case 'render': {
            const value = `${this.await}${this.expr(node.expression, node.loc.start)}`;
            return this.emit(`$$out += $$indent($$render(${value}, ${JSON.stringify(node.expression)}), ${JSON.stringify(pad)});`);
          }
          case 'html':
            return this.line([{ lit: pad }, { code: `$$str(${this.expr(node.expression, node.loc.start)})` }]);
          case 'const':
            this.check(`let ${node.expression};`, node.loc.start, `'@const ${node.expression}'`);
            scanNames(node.expression, this.names);
            return this.emit(`const ${node.expression};`);
          case 'debug':
            if (!node.expression) return this.emit('debugger;');
            this.check(`console.log({ ${node.expression} });`, node.loc.start, `'@debug ${node.expression}'`);
            scanNames(node.expression, this.names);
            return this.emit(`console.log({ ${node.expression} });`);
        }
        return;
      case 'Switch':
        return this.printNode(switchToIf(node), depth);
      case 'If': {
        node.branches.forEach((b, i) => {
          const head = b.test === null ? 'else {' : `${i === 0 ? 'if' : 'else if'} (${this.expr(b.test, node.loc.start)}) {`;
          this.emit(i === 0 ? head : `} ${head}`);
          this.level++;
          this.printNodes(b.children, depth);
          this.level--;
        });
        return this.emit('}');
      }
      case 'Each': {
        const n = this.uid++;
        const list = `$$list${n}`;
        const i = `$$i${n}`;
        if (node.pattern) this.check(`let ${node.pattern} = 0;`, node.loc.start, `'${node.pattern}'`);
        if (node.index) this.check(`let ${node.index} = 0;`, node.loc.start, `'${node.index}'`);
        return this.block('{', () => {
          this.emit(`const ${list} = $$each(${this.expr(node.collection, node.loc.start)});`);
          this.block(`for (let ${i} = 0; ${i} < ${list}.length; ${i}++) {`, () => {
            if (node.pattern) this.emit(`const ${node.pattern} = ${list}[${i}];`);
            if (node.index) this.emit(`const ${node.index} = ${i};`);
            this.printNodes(node.children, depth);
          });
          if (node.fallback) this.block(`if (${list}.length === 0) {`, () => this.printNodes(node.fallback!, depth));
        });
      }
      case 'Await': {
        // the pending branch is skipped: the function waits for the value
        const n = this.uid++;
        const value = `$$value${n}`;
        const ok = `$$ok${n}`;
        for (const name of [node.thenValue, node.catchError]) {
          if (name) this.check(`let ${name} = 0;`, node.loc.start, `'${name}'`);
        }
        return this.block('{', () => {
          this.emit(`let ${value}, ${ok} = true;`);
          this.emit(`try { ${value} = await ${this.expr(node.expression, node.loc.start)}; } catch ($$e) { ${ok} = false; ${value} = $$e; }`);
          this.emit(`if (${ok}) {`);
          this.level++;
          if (node.thenValue) this.emit(`const ${node.thenValue} = ${value};`);
          if (node.then) this.printNodes(node.then, depth);
          this.level--;
          this.emit('} else {');
          this.level++;
          if (node.catch) {
            if (node.catchError) this.emit(`const ${node.catchError} = ${value};`);
            this.printNodes(node.catch, depth);
          } else {
            this.emit(`throw ${value};`);
          }
          this.level--;
          this.emit('}');
        });
      }
      case 'Key':
        this.expr(node.expression, node.loc.start);
        return this.block('{', () => this.printNodes(node.children, depth));
      case 'Snippet':
        this.check(`function ${node.signature} {}`, node.loc.start, `'snippet ${node.signature}'`);
        return this.block(`${this.async ? 'async ' : ''}function ${node.signature} {`, () => {
          this.emit("let $$out = '';");
          this.printNodes(node.children, 0);
          this.emit('return $$out;');
        });
    }
  }

  private printElement(el: ElementNode, depth: number): void {
    const pad = this.pad(depth);
    if (el.name.startsWith('svelte:')) this.fail(`<${el.name}> is not supported by the html target`, el.loc.start);
    const open: Part[] = [{ lit: `<${el.name}` }, ...this.attributes(el)];
    const children = el.children ?? [];
    // a component named like a void element, such as `Input`, is still a component
    const isVoid = !el.component && VOID_ELEMENTS.has(el.name.toLowerCase());

    if (children.length === 0) {
      return this.line([{ lit: pad }, ...open, { lit: isVoid ? '>' : `></${el.name}>` }]);
    }
    if (isVoid) this.fail(`<${el.name}> is a void element and cannot have children`, el.loc.start);

    // whitespace inside pre and textarea is content, and text next to other nodes has exactly
    // the spaces its quotes contain, so nothing may be added there
    if (this.inline || /^(pre|textarea)$/i.test(el.name) || mixedContent(children)) {
      this.inline++;
      this.emit(`$$out += ${joinParts([{ lit: pad }, ...open, { lit: '>' }])};`);
      this.block('{', () => this.printNodes(children, depth + 1));
      this.inline--;
      return this.line([{ lit: `</${el.name}>` }]);
    }

    const only = children[0];
    if (children.length === 1 && only.type === 'Text' && !only.value.includes('\n')) {
      return this.line([{ lit: pad }, ...open, { lit: '>' }, ...this.textParts(only.value, only.loc.start), { lit: `</${el.name}>` }]);
    }

    this.line([{ lit: pad }, ...open, { lit: '>' }]);
    this.block('{', () => this.printNodes(children, depth + 1));
    this.line([{ lit: `${pad}</${el.name}>` }]);
  }

  /** The value of a `class:x` or `style:x` directive, as an expression. */
  private directiveValue(a: Attribute & { name: string }, name: string): string {
    if (a.kind === 'expression') return this.expr(a.expression, a.loc.start);
    if (a.kind === 'static' && a.value !== null) return this.stringValue(a.value, a.loc.start);
    return this.expr(name, a.loc.start);
  }

  private attributes(el: ElementNode): Part[] {
    const parts: Part[] = [];
    const rest: Attribute[] = [];
    const classes: string[] = el.classes.map((c) => JSON.stringify(c));
    let dynamicClass = false;
    let style: string | null = null;
    const styles: string[] = [];

    for (const a of el.attributes) {
      if (a.kind === 'spread' || a.kind === 'attach') {
        rest.push(a);
      } else if (a.name === 'class') {
        if (a.kind === 'expression') {
          classes.push(`$$cls(${this.expr(a.expression, a.loc.start)})`);
          dynamicClass = true;
        } else if (a.value) {
          classes.push(this.stringValue(a.value, a.loc.start));
          if (a.value.includes('{')) dynamicClass = true;
        }
      } else if (a.name.startsWith('class:')) {
        const name = a.name.slice(6);
        classes.push(`{ ${JSON.stringify(name)}: ${this.directiveValue(a, name)} }`);
        dynamicClass = true;
      } else if (a.name.startsWith('style:')) {
        const name = a.name.slice(6).split('|')[0];
        styles.push(`[${JSON.stringify(name)}, ${this.directiveValue(a, name)}]`);
      } else if (a.name === 'style' && a.kind === 'static' && a.value !== null) {
        style = this.stringValue(a.value, a.loc.start);
        rest.push(a);
      } else if (a.name === 'style' && a.kind === 'expression') {
        style = this.expr(a.expression, a.loc.start);
        rest.push(a);
      } else {
        rest.push(a);
      }
    }

    if (el.id !== null) parts.push({ lit: ` id="${escapeAttr(el.id)}"` });
    if (dynamicClass) {
      parts.push({ code: `$$attr("class", $$cls([${classes.join(', ')}]) || null)` });
    } else if (classes.length) {
      const names = classes.map((c) => JSON.parse(c) as string);
      parts.push({ lit: ` class="${escapeAttr(names.join(' '))}"` });
    }

    for (const a of rest) {
      if (a.kind === 'spread') {
        parts.push({ code: `$$spread(${this.expr(a.expression, a.loc.start)})` });
      } else if (a.kind === 'attach') {
        this.fail("'{@attach}' is not supported by the html target", a.loc.start);
      } else if (SVELTE_DIRECTIVE.test(a.name)) {
        this.fail(`'${a.name.split(':')[0]}:' directives can't be rendered to HTML`, a.loc.start);
      } else if (a.name === 'style' && styles.length) {
        parts.push({ code: `$$attr("style", $$style([[null, ${style}], ${styles.join(', ')}]) || null)` });
        styles.length = 0;
      } else if (a.kind === 'expression') {
        if (/^on[a-z]/i.test(a.name)) {
          this.fail(`Event handlers can't be rendered to HTML. Attach '${a.name}' in client-side code.`, a.loc.start);
        }
        parts.push({ code: `$$attr(${JSON.stringify(a.name)}, ${this.expr(a.expression, a.loc.start)})` });
      } else if (a.value === null) {
        parts.push({ lit: ` ${a.name}` });
      } else if (a.value.includes('{')) {
        const value = splitInterpolation(a.value).map((p) =>
          'text' in p ? { lit: escapeAttr(p.text) } : { code: `$$esc(${this.expr(p.expression, a.loc.start)})` },
        );
        parts.push({ lit: ` ${a.name}="` }, ...value, { lit: '"' });
      } else {
        parts.push({ lit: ` ${a.name}=${quoteAttr(a.value)}` });
      }
    }
    if (styles.length) parts.push({ code: `$$attr("style", $$style([${styles.join(', ')}]) || null)` });
    return parts;
  }

  private printComponent(el: ElementNode, depth: number): void {
    const props: string[] = [];
    if (el.id !== null) props.push(`id: ${JSON.stringify(el.id)}`);
    const classes = el.classes.map((c) => JSON.stringify(c));

    for (const a of el.attributes) {
      if (a.kind === 'spread') {
        props.push(`...${this.expr(a.expression, a.loc.start)}`);
      } else if (a.kind === 'attach' || a.name.includes(':')) {
        this.fail(`'${a.kind === 'attach' ? '{@attach}' : a.name}' is not supported on a component in the html target`, a.loc.start);
      } else if (a.name === 'class') {
        if (a.kind === 'expression') classes.push(`$$cls(${this.expr(a.expression, a.loc.start)})`);
        else if (a.value) classes.push(this.stringValue(a.value, a.loc.start));
      } else if (a.kind === 'expression') {
        props.push(`${JSON.stringify(a.name)}: ${this.expr(a.expression, a.loc.start)}`);
      } else {
        props.push(`${JSON.stringify(a.name)}: ${a.value === null ? 'true' : this.stringValue(a.value, a.loc.start)}`);
      }
    }
    if (classes.length) props.push(`class: $$cls([${classes.join(', ')}])`);

    // a component that wasn't resolved to a source is read from the data like any other name
    const resolved = this.components.get(el.name);
    if (!resolved) scanNames(el.name, this.names);
    const children = el.children ?? [];
    const snippets = children.filter((c) => c.type === 'Snippet');
    const body = children.filter((c) => c.type !== 'Snippet');
    const n = this.uid++;
    const propsName = `$$props${n}`;

    this.block('{', () => {
      for (const s of snippets) this.printNode(s, 0);
      const names = snippets.map((s) => (s.type === 'Snippet' ? s.signature.slice(0, s.signature.indexOf('(')).trim() : ''));
      this.emit(`const ${propsName} = { ${[...props, ...names].join(', ')} };`);
      if (body.length) {
        this.block(`${propsName}.children = ${this.async ? 'async ' : ''}() => {`, () => {
          this.emit("let $$out = '';");
          this.printNodes(body, 0);
          this.emit('return $$out;');
        }, '};');
      }
      const name = JSON.stringify(el.name);
      const fn = resolved ? resolved.fn : `$$component(${el.name}, ${name})`;
      const call = `${this.await}${fn}(${propsName}, $$globals)`;
      this.emit(`$$out += $$indent($$render(${call}, ${name}), ${JSON.stringify(this.pad(depth))});`);
    });
  }
}
