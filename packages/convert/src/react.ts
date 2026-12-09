import { parse as parseJs } from '@babel/parser';
import { formatTemplates, parse as parseBraceml } from '@braceml/core';

export interface ReactConvertOptions {
  /** `.tsx` files are read as TypeScript */
  filename: string;
  indent?: string;
}

export interface ReactConversion {
  /** the file with each converted tree as a braceml`…` template */
  code: string;
  /** how many JSX trees were converted */
  converted: number;
  /** how many pieces were converted inside trees that stay JSX */
  parts: number;
  /** how many `a && <x/>` became `if`, which no longer renders a falsy number such as 0 */
  ands: number;
  /** the trees left as JSX, and why */
  left: { offset: number; reason: string }[];
}

type N = any;

const RUNTIME = '@braceml/react';

/** event props whose lower-case name BraceML turns back into this one, besides `onClick` and other single words */
const EVENTS = new Map(
  [
    'onAnimationEnd', 'onContextMenu', 'onDragEnd', 'onDragEnter', 'onDragLeave', 'onDragOver', 'onDragStart', 'onKeyDown',
    'onKeyPress', 'onKeyUp', 'onMouseDown', 'onMouseEnter', 'onMouseLeave', 'onMouseMove', 'onMouseOut', 'onMouseOver',
    'onMouseUp', 'onPointerDown', 'onPointerEnter', 'onPointerLeave', 'onPointerMove', 'onPointerUp', 'onTouchEnd',
    'onTouchMove', 'onTouchStart', 'onTransitionEnd',
  ].map((name) => [name, name.toLowerCase()]),
);
EVENTS.set('onDoubleClick', 'ondblclick');

/** A piece of JSX that BraceML can't express. */
class Unsupported extends Error {
  constructor(
    message: string,
    readonly offset: number,
  ) {
    super(message);
  }
}

function parseFile(code: string, filename: string): N {
  const plugins: ('jsx' | 'typescript')[] = /\.tsx$/.test(filename) ? ['jsx', 'typescript'] : ['jsx'];
  return parseJs(code, { sourceType: 'module', plugins });
}

const parseModule = (code: string, filename: string): N => parseFile(code, filename).program;

/** comments that the type checker reads, which it can't in a template */
const DIRECTIVE = /@ts-(expect-error|ignore)/;

/**
 * comments that linters and formatters read. They don't read a template either, and don't need to:
 * what they would report is not in their sight. The comment stays where the template has a place for
 * it, and is dropped where it has none.
 */
const LINT_DIRECTIVE = /(eslint|oxlint)-(disable|enable)|(biome|prettier)-ignore/;

/** the type checker's own, which `braceml check` reads in a value that is copied as written */
const TYPE_DIRECTIVE = /^\s*\*?\s*@ts-(expect-error|ignore)/;

/**
 * Whether a directive followed by this text is for the tree: the tree starts on the next line of
 * code, as in `return <x/>`, or only parentheses are between, as in `return (` before it.
 */
function isAbove(between: string): boolean {
  const code = between.replace(/\/\/.*|\/\*[\s\S]*?\*\//g, '');
  return !code.trimStart().includes('\n') || /^[\s(]*$/.test(code);
}

/** a comment as `//` lines, one for each line that has text */
function commentLines(comment: N): string[] {
  const lines: string[] = comment.type === 'CommentLine' ? [comment.value] : comment.value.split('\n').map((l: string) => l.replace(/^\s*\*/, ''));
  return lines.map((line) => line.trim()).filter(Boolean).map((line) => `// ${line}`);
}

/**
 * Why the comments around a tree keep it as JSX, or null. A comment inside it must be in the
 * template, each in a place of its own.
 */
function commentProblem(source: string, comments: N[], root: N, template: string): { offset: number; reason: string } | null {
  const spaces = (text: string) => text.replace(/\s+/g, ' ');
  let written = spaces(template);
  /** takes the text out of the template, so that two comments alike need two copies */
  const found = (text: string) => {
    const at = written.indexOf(spaces(text));
    if (at !== -1) written = written.slice(0, at) + written.slice(at + spaces(text).length);
    return at !== -1;
  };
  const copied = copiedValues(root);
  for (const comment of comments) {
    const inside = comment.start >= root.start && comment.end <= root.end;
    const before = comment.end <= root.start && isAbove(source.slice(comment.end, root.start));
    const kept = TYPE_DIRECTIVE.test(comment.value) && copied.some((v) => comment.start >= v.start && comment.end <= v.end);
    if ((inside || before) && DIRECTIVE.test(comment.value) && !kept) {
      return { offset: comment.start, reason: 'A @ts-expect-error or @ts-ignore comment only works on code' };
    }
    if (!inside) continue;
    const raw = source.slice(comment.start, comment.end);
    // a `{/* … */}` child is written again with one space inside
    const rewritten = `/* ${raw.replace(/^\/\*|\*\/$|^\/\//g, '').trim()} */`;
    if (!found(raw) && !found(rewritten) && !commentLines(comment).every(found) && !LINT_DIRECTIVE.test(comment.value)) {
      return { offset: comment.start, reason: 'A comment in this tree would be lost' };
    }
  }
  return null;
}

const isNode = (value: unknown): value is N => typeof value === 'object' && value !== null && typeof (value as N).type === 'string';

function children(node: N): N[] {
  return Object.entries(node)
    .filter(([key]) => key !== 'loc' && key !== 'extra' && !key.endsWith('Comments'))
    .flatMap(([, value]) => (Array.isArray(value) ? value : [value]))
    .filter(isNode);
}

const isJsx = (node: N) => node.type === 'JSXElement' || node.type === 'JSXFragment';
const hasJsx = (node: N): boolean => isJsx(node) || children(node).some(hasJsx);
/** BraceML reads an expression as JavaScript, where a quote opens a string */
const quoteInJsxText = (node: N): boolean => (node.type === 'JSXText' && /['"`]/.test(node.value)) || children(node).some(quoteInJsxText);
/** a side of a condition that renders nothing */
const isNothing = (node: N) => node.type === 'NullLiteral' || (node.type === 'StringLiteral' && node.value === '');

/** a name or `a.b?.c`, which reads the same twice */
const isName = (node: N): boolean =>
  node.type === 'Identifier' ||
  ((node.type === 'MemberExpression' || node.type === 'OptionalMemberExpression') && !node.computed && isName(node.object));

/** the attribute values and spreads of a tree, which keep their lines and comments in a template */
function copiedValues(node: N): N[] {
  const own =
    node.type === 'JSXSpreadAttribute' ? [node.argument]
    : // a key moves to the head of `each`, on one line
      node.type === 'JSXAttribute' && node.name.name !== 'key' && node.value?.type === 'JSXExpressionContainer' ? [node.value.expression]
    : [];
  return [...own, ...children(node).flatMap(copiedValues)];
}

/** The text JSX renders for a text between tags: lines are trimmed, and empty ones dropped. */
export function cookJsxText(raw: string): string {
  const lines = raw.split(/\r\n|\n|\r/);
  const last = lines.reduce((found, line, i) => (/[^ \t]/.test(line) ? i : found), 0);
  return lines
    .map((line, i) => {
      let text = line.replace(/\t/g, ' ');
      if (i > 0) text = text.replace(/^ +/, '');
      if (i < lines.length - 1) text = text.replace(/ +$/, '');
      return text && i !== last ? `${text} ` : text;
    })
    .join('');
}

function quoteText(body: string): string {
  if (!body.includes("'")) return `'${body}'`;
  if (!body.includes('"')) return `"${body}"`;
  return `'${body.replace(/'/g, "\\'")}'`;
}

/** BraceML reads `\\` as one backslash, in the text of a template and in its expressions */
const escapeBackslashes = (text: string) => text.replace(/\\/g, '\\\\');

const indent = (lines: string[]) => lines.map((line) => `  ${line}`);

/** a piece of a run of text: literal text as it is written in a template, or an expression */
type Part = { text: string } | { expression: string };

/** One JSX tree as lines of BraceML. */
class Converter {
  ands = 0;

  constructor(
    private readonly src: string,
    private readonly comments: N[],
  ) {}

  /** the comments between two places of the source, as `//` lines */
  private between(from: number, to: number): string[] {
    return this.comments.filter((c) => c.start >= from && c.end <= to).flatMap(commentLines);
  }

  private fail(message: string, node: N): never {
    throw new Unsupported(message, node.start);
  }

  private slice(node: N): string {
    return this.src.slice(node.start, node.end);
  }

  /** an expression for a text or a block header, which are on one line */
  private oneLine(node: N): string {
    const text = this.slice(node);
    let out = '';
    for (let i = 0; i < text.length; i++) {
      const c = text[i];
      if (c === '"' || c === "'" || c === '`') {
        let j = i + 1;
        while (j < text.length && text[j] !== c) j += text[j] === '\\' ? 2 : 1;
        const literal = text.slice(i, j + 1);
        if (literal.includes('\n')) this.fail('A string over several lines is not supported there', node);
        out += literal;
        i = j;
      } else if (c === '/' && text[i + 1] === '/') {
        this.fail('A line comment inside an expression is not supported there', node);
      } else if (c === '\n' || c === '\r' || c === '\t') {
        while (/\s/.test(text[i + 1] ?? 'x')) i++;
        out = out.trimEnd();
        // a method chain written over lines stays one chain: `users.filter(…)`
        if (!/^(\?\.|\.[^.\d]|\))/.test(text.slice(i + 1)) && !out.endsWith('(')) out += ' ';
      } else {
        out += c;
      }
    }
    return out.trim();
  }

  /** an element or a fragment as the lines of the nodes it is */
  tree(node: N): string[] {
    if (node.type === 'JSXFragment') return this.siblings(node.children);
    const name = this.name(node.openingElement.name);
    if (name === 'Fragment' || name === 'React.Fragment') {
      const key = node.openingElement.attributes[0];
      if (!key) return this.siblings(node.children);
      if (node.openingElement.attributes.length > 1 || key.name?.name !== 'key' || key.value?.type !== 'JSXExpressionContainer') {
        this.fail('A Fragment with these attributes is not supported', node);
      }
      return [`key ${this.oneLine(key.value.expression)} {`, ...indent(this.siblings(node.children)), '}'];
    }
    return this.element(node, name, node.openingElement.attributes);
  }

  private name(node: N): string {
    if (node.type === 'JSXIdentifier') return node.name;
    if (node.type === 'JSXMemberExpression') return `${this.name(node.object)}.${this.name(node.property)}`;
    return this.fail(`The element '<${this.slice(node)}>' is not supported`, node);
  }

  private element(node: N, name: string, attributes: N[]): string[] {
    const types = typeArguments(node.openingElement);
    if (name.includes('.') && !name.split('.').every((part) => /^[A-Z]/.test(part))) {
      this.fail(`BraceML reads '${name}' as a tag with a class. Give the component an upper-case name`, node);
    }
    // BraceML takes their text as written, which JSX can't say without a string expression
    if ((name === 'script' || name === 'style') && node.children.length) this.fail(`The text of <${name}> is not converted`, node);
    const component = /^[A-Z]/.test(name);
    if (types && !component) this.fail(`BraceML takes type arguments on a component, not on <${name}>`, node);
    // `<T>` goes with the name
    const written = types ? name + this.oneLine(types) : name;
    let spread = false;
    const parts = attributes.map((a) => {
      if (a.type === 'JSXSpreadAttribute') {
        spread = true;
        return `{...${this.slice(a.argument)}}`;
      }
      return this.attribute(a, component, spread);
    });
    // a comment between the attributes goes before the one that follows it, in `tag(` … `)`
    const opening = node.openingElement;
    const loose = this.comments.filter(
      (c) => c.start >= opening.start && c.end <= opening.end && !opening.attributes.some((a: N) => c.start >= a.start && c.end <= a.end),
    );
    const lines: string[] = [];
    let next = 0;
    for (const [i, part] of parts.entries()) {
      for (; next < loose.length && loose[next].start < attributes[i].start; next++) lines.push(...commentLines(loose[next]));
      lines.push(part);
    }
    lines.push(...loose.slice(next).flatMap(commentLines));
    // with no attribute there is no group to hold them
    const commented = parts.length > 0 && lines.length > parts.length;
    const grouped = commented || parts.some((p) => p.includes('\n'));
    const head = grouped ? [`${written}(`, ...indent(commented ? lines : parts), ')'] : [[written, ...parts].join(' ')];

    const fn = component ? renderProp(node) : null;
    const body = fn ? this.snippetChildren(fn) : this.siblings(node.children);
    const last = head.length - 1;
    if (body.length === 0) return head;
    if (body.length === 1 && /^['"]/.test(body[0])) return [...head.slice(0, last), `${head[last]} ${body[0]}`];
    return [...head.slice(0, last), `${head[last]} {`, ...indent(body), '}'];
  }

  /** what an arrow function returns, with its `const` lines as `@const`, or null for other statements */
  private returned(fn: N): { consts: string[]; value: N } | null {
    if (fn.body.type !== 'BlockStatement') return { consts: [], value: fn.body };
    const last = fn.body.body.at(-1);
    if (fn.body.directives.length || last?.type !== 'ReturnStatement' || !last.argument) return null;
    const consts: string[] = [];
    for (const statement of fn.body.body.slice(0, -1)) {
      if (statement.type !== 'VariableDeclaration' || statement.kind !== 'const' || statement.declare || hasJsx(statement)) return null;
      const { declarations } = statement;
      consts.push(`@const ${this.oneLine({ start: declarations[0].start, end: declarations.at(-1).end })}`);
    }
    return { consts, value: last.argument };
  }

  /** a render prop as `snippet children(…)`, which compiles to the same function */
  private snippetChildren(fn: N): string[] {
    const returned = !fn.async && !fn.returnType && !fn.typeParameters ? this.returned(fn) : null;
    const value = returned?.value;
    const lines = !value ? null : isJsx(value) ? this.tree(value) : value.type === 'NullLiteral' ? [] : this.block(value);
    if (!lines) this.fail('A render prop stays JSX when it has statements other than const, or returns no JSX or condition', fn);
    const params = fn.params.map((param: N) => this.oneLine(param)).join(', ');
    return [`snippet children(${params}) {`, ...indent([...returned!.consts, ...lines]), '}'];
  }

  private attribute(a: N, component: boolean, afterSpread: boolean): string {
    const written: string = a.name.type === 'JSXNamespacedName' ? this.slice(a.name) : a.name.name;
    const value = a.value;
    let name = written;
    if (!component) {
      if (written === 'htmlFor') name = 'for';
      else if (EVENTS.has(written)) name = EVENTS.get(written)!;
      else if (/^on[A-Z][a-z]+$/.test(written)) name = written.toLowerCase();
      // `class` is printed before the other attributes, so after a spread it would lose to it; an
      // expression in `class` goes through cx(), and an empty one is dropped
      else if (written === 'className' && !afterSpread && value?.type === 'StringLiteral' && value.value && !value.value.includes('{')) name = 'class';
    }
    if (!value) return name;
    if (value.type === 'StringLiteral') {
      const inner = this.src.slice(value.start + 1, value.end - 1);
      // a `{` in a quoted value would be an expression, and a line break would be re-indented
      if (inner.includes('{') || inner.includes('\n')) return `${name}={${JSON.stringify(value.value)}}`;
      const quote = inner.includes('"') ? "'" : '"';
      return `${name}=${quote}${escapeBackslashes(inner)}${quote}`;
    }
    if (value.type === 'JSXExpressionContainer') {
      if (quoteInJsxText(value.expression)) {
        this.fail('JSX in an attribute has a quote in its text, which BraceML would read as the start of a string', a);
      }
      // a quoted `style` would become an object
      const quoted = name === 'style' ? null : this.quotedValue(value.expression);
      return quoted ? `${name}=${quoted}` : `${name}={${this.slice(value.expression)}}`;
    }
    return this.fail(`The value of '${written}' is not supported`, a);
  }

  /** `` `a ${b} c` `` as the quoted value `"a {b} c"`, which needs no escapes, or null */
  private quotedValue(e: N): string | null {
    if (e.type !== 'TemplateLiteral' || this.comments.some((c) => c.start >= e.start && c.end <= e.end)) return null;
    const texts: string[] = e.quasis.map((quasi: N) => quasi.value.raw);
    const values: string[] = e.expressions.map((x: N) => this.slice(x));
    const quote = texts.some((text) => text.includes('"')) ? "'" : '"';
    // with no text, the value would be the expression itself and not a string
    if (!texts.some(Boolean) || values.length === 0) return null;
    // `$` before an expression would be printed back as `\$`
    const plain = (text: string, i: number) => !/[\\`{}\n]/.test(text) && !text.includes(quote) && !(i < values.length && text.endsWith('$'));
    if (!texts.every(plain) || values.some((value) => /[\\`{}\n]/.test(value))) return null;
    return `${quote}${texts.map((text, i) => (i < values.length ? `${text}{${values[i]}}` : text)).join('')}${quote}`;
  }

  /**
   * The children of an element: runs of text and expressions are one quoted text each. Each
   * stays a child of its own, as react-i18next numbers the children of a Trans by position.
   */
  private siblings(nodes: N[]): string[] {
    const out: string[] = [];
    let run: Part[] = [];
    const flush = () => {
      const text = this.textLine(run);
      if (text) out.push(text);
      run = [];
    };
    // two strings side by side are two texts, or, with no space between them, the second is in `{…}`
    const add = (text: string) => {
      const previous = run.at(-1);
      if (previous && 'text' in previous) {
        if (!/\s$/.test(previous.text) && !/^\s/.test(text)) return void run.push({ expression: JSON.stringify(text) });
        flush();
      }
      run.push({ text });
    };
    for (const node of nodes) {
      if (node.type === 'JSXText') {
        const text = cookJsxText(node.extra?.raw ?? this.slice(node));
        if (text) add(text);
      } else if (node.type === 'JSXExpressionContainer' && node.expression.type !== 'JSXEmptyExpression' && !hasJsx(node.expression)) {
        const e = node.expression;
        // `{' '}` and the like are text; a string with these characters means something else as text
        if (e.type === 'StringLiteral' && e.value && !/[<>{}&\n\r]/.test(e.value)) add(e.value);
        else run.push({ expression: this.oneLine(e) });
      } else {
        flush();
        if (node.type === 'JSXExpressionContainer') out.push(...this.expression(node));
        else if (isJsx(node)) out.push(...this.tree(node));
        else this.fail(`'${node.type}' is not supported`, node);
      }
    }
    flush();
    return out;
  }

  private textLine(parts: Part[]): string {
    if (parts.length === 0) return '';
    // BraceML keeps one plain space at each end of a text; more, or other spaces, are an expression
    const edge = (index: number, pattern: RegExp) => {
      const part = parts[index];
      if (!part || !('text' in part)) return;
      const space = pattern.exec(part.text)?.[0];
      if (!space || space === ' ') return;
      parts[index] = { expression: JSON.stringify(part.text) };
    };
    edge(0, /^\s+/);
    edge(parts.length - 1, /\s+$/);
    const body = parts.map((p) => ('text' in p ? escapeBackslashes(p.text) : `{${escapeBackslashes(p.expression)}}`)).join('');
    return body ? quoteText(body) : '';
  }

  /** a `{…}` child that holds JSX, or only a comment */
  private expression(container: N): string[] {
    const e = container.expression;
    if (e.type === 'JSXEmptyExpression') {
      const comment = this.src.slice(container.start + 1, container.end - 1).trim();
      if (!comment) return [];
      const text = comment.replace(/^\/\*|\*\/$/g, '').replace(/^\/\//, '').trim();
      if (text.includes('*/')) this.fail('This comment is not supported', container);
      return [`/* ${text} */`];
    }
    return this.block(e) ?? this.fail(whyJsx(e), container);
  }

  /** `&&`, `? :` and `.map` over JSX as blocks, or null for anything else */
  private block(e: N): string[] | null {
    if (e.type === 'LogicalExpression' && e.operator === '&&' && !hasJsx(e.left)) {
      const body = this.branch(e.right);
      if (!body) return null;
      this.ands++;
      return [`if ${this.oneLine(e.left)} {`, ...indent([...this.between(e.left.end, e.right.start), ...body]), '}'];
    }
    if (e.type === 'ConditionalExpression' && !hasJsx(e.test)) {
      const out: string[] = [];
      let current = e;
      for (let first = true; ; first = false) {
        const body = this.branch(current.consequent);
        if (!body) return null;
        const above = this.between(current.test.end, current.consequent.start);
        out.push(`${first ? '' : '} else '}if ${this.oneLine(current.test)} {`, ...indent([...above, ...body]));
        const alternate = current.alternate;
        if (isNothing(alternate)) break;
        // a comment before a nested `? :` has no place, and keeps the tree as JSX
        if (alternate.type === 'ConditionalExpression' && hasJsx(alternate) && !hasJsx(alternate.test)) {
          current = alternate;
          continue;
        }
        const otherwise = this.branch(alternate);
        if (!otherwise) return null;
        out.push('} else {', ...indent([...this.between(current.consequent.end, alternate.start), ...otherwise]));
        break;
      }
      return [...out, '}'];
    }
    // `a ?? <x/>` renders `a` or the fallback, so `a` is written twice
    if (e.type === 'LogicalExpression' && (e.operator === '??' || e.operator === '||') && isName(e.left) && hasJsx(e.right)) {
      const fallback = this.branch(e.right);
      if (!fallback) return null;
      const name = this.oneLine(e.left);
      const shown = indent([this.textLine([{ expression: name }])]);
      return [`if ${name}${e.operator === '??' ? ' != null' : ''} {`, ...shown, '} else {', ...indent(fallback), '}'];
    }
    return this.each(e);
  }

  /** what one side of a condition renders */
  private branch(e: N): string[] | null {
    if (isJsx(e)) return this.tree(e);
    if (isNothing(e)) return [];
    if (hasJsx(e)) return this.block(e);
    if (e.type === 'StringLiteral' && e.value && !/[<>{}&\n\r]/.test(e.value)) return [this.textLine([{ text: e.value }])];
    return [this.textLine([{ expression: this.oneLine(e) }])];
  }

  private each(e: N): string[] | null {
    const call = e.type === 'CallExpression' || e.type === 'OptionalCallExpression' ? e : null;
    const callee = call?.callee;
    if (!callee || (callee.type !== 'MemberExpression' && callee.type !== 'OptionalMemberExpression')) return null;
    const from = callee.object.name === 'Array' && callee.property.name === 'from' && call.arguments.length === 2;
    if (callee.computed || (!from && (callee.property.name !== 'map' || call.arguments.length !== 1))) return null;
    let [collection, fn] = from ? call.arguments : [callee.object, call.arguments[0]];
    // `each` reads nothing as an empty list by itself
    if (from && orEmpty(collection)) collection = collection.left;
    if (hasJsx(collection) || collection.type === 'SpreadElement') return null;
    if (fn.type !== 'ArrowFunctionExpression' || fn.async || fn.params.length < 1 || fn.params.length > 2) return null;
    if (fn.returnType || fn.typeParameters) return null;
    const [item, index] = fn.params;
    if (index && index.type !== 'Identifier') return null;
    const returned = this.returned(fn);
    if (!returned || !isJsx(returned.value)) return null;

    const body = returned.value;
    const opening = body.openingElement;
    const key = opening?.attributes.find((a: N) => a.type === 'JSXAttribute' && a.name.name === 'key');
    if (key?.value?.type !== 'JSXExpressionContainer') this.fail('A list item needs a key={…} to become each', body);
    const name = this.name(opening.name);
    const rest = opening.attributes.filter((a: N) => a !== key);
    const fragment = name === 'Fragment' || name === 'React.Fragment';
    // a keyed Fragment is what each prints around several nodes
    if (fragment && (rest.length || body.children.filter((c: N) => c.type !== 'JSXText' || cookJsxText(c.value)).length < 2)) return null;
    // a key after a spread would override it, which the printed order would change
    if (opening.attributes.slice(0, opening.attributes.indexOf(key)).some((a: N) => a.type === 'JSXSpreadAttribute')) return null;

    const list = this.oneLine(collection);
    // `each` ends the list at its own ` as `
    let head = `each ${/\s(as|satisfies)\s/.test(list) ? `(${list})` : list} as ${this.oneLine(item)}`;
    if (index) head += `, ${this.oneLine(index)}`;
    head += ` (${this.oneLine(key.value.expression)})`;
    const inner = fragment ? this.siblings(body.children) : this.element(body, name, rest);
    return [`${head} {`, ...indent([...returned.consts, ...inner]), '}'];
  }
}

/** why `block` has nothing for an expression that holds JSX */
function whyJsx(e: N): string {
  // a condition is held up by one of its sides
  if (e.type === 'LogicalExpression' || e.type === 'ConditionalExpression') {
    const side = [e.right, e.consequent, e.alternate].find((s) => s && !isJsx(s) && hasJsx(s));
    if (side) return whyJsx(side);
  }
  if (e.type === 'ArrowFunctionExpression' || e.type === 'FunctionExpression') {
    return 'A function as a child stays JSX unless it is an arrow function and the only child of a component';
  }
  if (e.type === 'CallExpression' || e.type === 'OptionalCallExpression') {
    if (e.callee.property?.name === 'map') return 'A .map whose callback has statements other than const, or returns a condition, stays JSX';
    if (e.arguments.some(hasJsx)) return 'A call with JSX in its arguments, such as renderCollection(…), stays JSX';
  }
  return "JSX inside '{…}' in a form the converter doesn't convert";
}

const isBlank = (node: N) => node.type === 'JSXText' && !cookJsxText(node.value);

/** the only child of a component when it is a function that renders JSX: a render prop */
function renderProp(node: N): N | null {
  const [only, more] = node.children.filter((c: N) => !isBlank(c));
  if (more || only?.expression?.type !== 'ArrowFunctionExpression' || !hasJsx(only.expression)) return null;
  // a `children` attribute as well would be two of the same
  return node.openingElement.attributes.some((a: N) => a.name?.name === 'children') ? null : only.expression;
}

/** the outermost JSX of a module */
function jsxRoots(node: N, out: N[] = []): N[] {
  if (isJsx(node)) out.push(node);
  else for (const child of children(node)) jsxRoots(child, out);
  return out;
}

/** the outermost JSX inside a tree that is where JavaScript expects an expression, so a template can be */
function innerRoots(node: N, out: N[] = []): N[] {
  const inJsx = isJsx(node) || node.type === 'JSXAttribute';
  for (const child of children(node)) {
    if (isJsx(child) && !inJsx) out.push(child);
    else innerRoots(child, out);
  }
  return out;
}

/** the range a tree is replaced in: with its parentheses, when only space is between them */
function replacedRange(source: string, node: N): [number, number] {
  const open = node.extra?.parenStart;
  if (open === undefined || source.slice(open + 1, node.start).trim()) return [node.start, node.end];
  const close = /^\s*\)/.exec(source.slice(node.end));
  return close ? [open, node.end + close[0].length] : [node.start, node.end];
}

/** `Fragment` in `import { Fragment } from 'react'` */
const isFragmentImport = (declaration: N, s: N) =>
  declaration.source.value === 'react' && s.type === 'ImportSpecifier' && s.imported.name === 'Fragment' && s.local.name === 'Fragment';

/** takes `Fragment` out of the import from react once nothing else names it */
function dropFragmentImport(code: string, filename: string): string {
  const node = parseFile(code, filename).program.body.find(
    (n: N) => n.type === 'ImportDeclaration' && n.specifiers.some((s: N) => isFragmentImport(n, s)),
  );
  // a `.Fragment` is a member of something else; the word anywhere else keeps the import
  if (!node || /(?<![.\w$])Fragment(?![\w$])/.test(code.slice(0, node.start) + code.slice(node.end))) return code;
  const others = node.specifiers.filter((s: N) => !isFragmentImport(node, s));
  if (others.length === 0) return code.slice(0, node.start) + code.slice(node.end).replace(/^\n/, '');
  const declaration = code.slice(node.start, node.end);
  const without = others.some((s: N) => s.type === 'ImportSpecifier')
    ? declaration.replace(/\bFragment\b\s*,\s*|,\s*\bFragment\b/, '')
    : declaration.replace(/\s*,\s*\{[^}]*\}/, '');
  return code.slice(0, node.start) + without + code.slice(node.end);
}

/**
 * Converts the JSX of a .jsx or .tsx file to braceml`…` templates. A tree that holds something
 * BraceML can't express stays JSX and is listed. Returns null when the file has no JSX or already
 * uses BraceML. The caller should compile the result and compare it with `sameReactCode`.
 */
export function reactToBraceml(source: string, options: ReactConvertOptions): ReactConversion | null {
  const input = source.replace(/\r\n/g, '\n');
  const { program, comments } = parseFile(input, options.filename);
  const imports = program.body.filter((n: N) => n.type === 'ImportDeclaration');
  if (imports.some((n: N) => n.source.value === RUNTIME && n.specifiers.some((s: N) => s.imported?.name === 'braceml'))) return null;
  const roots = jsxRoots(program);
  if (roots.length === 0) return null;

  const result: ReactConversion = { code: input, converted: 0, parts: 0, ands: 0, left: [] };
  const replacements: { range: [number, number]; text: string }[] = [];
  // a tree that stays JSX is looked into for pieces that need not
  const queue = roots.map((root) => ({ root, part: false }));
  for (const { root, part } of queue) {
    const converter = new Converter(input, comments);
    try {
      const body = converter.tree(root).join('\n');
      if (!body.trim()) throw new Unsupported('An empty fragment has nothing to write', root.start);
      try {
        parseBraceml(body);
      } catch (error) {
        throw new Unsupported((error as Error).message.split('\n')[0].replace(/^.*?\d+:\d+:\s*/, ''), root.start);
      }
      const problem = commentProblem(input, comments, root, body);
      if (problem) throw new Unsupported(problem.reason, problem.offset);
      // the template is in a template literal, which needs these escaped
      const escaped = body.replace(/[`\\]|\$\{/g, (m) => `\\${m}`);
      replacements.push({ range: replacedRange(input, root), text: `braceml\`\n${escaped}\n\`` });
      if (part) result.parts++;
      else result.converted++;
      result.ands += converter.ands;
    } catch (error) {
      if (!(error instanceof Unsupported)) throw error;
      // the tree is listed once, not each piece of it that stays as well
      if (!part) result.left.push({ offset: error.offset, reason: error.message });
      queue.push(...innerRoots(root).map((inner) => ({ root: inner, part: true })));
    }
  }
  if (replacements.length === 0) return result;

  let code = input;
  // from the end, so the places before stay where they are
  for (const { range, text } of replacements.sort((a, b) => b.range[0] - a.range[0])) code = code.slice(0, range[0]) + text + code.slice(range[1]);
  // after the imports, or after directives such as 'use client'
  const after = (imports.at(-1) ?? program.directives.at(-1))?.end ?? 0;
  const line = `import { braceml } from '${RUNTIME}';`;
  code = after ? `${code.slice(0, after)}\n${line}${code.slice(after)}` : `${line}\n${code}`;
  code = dropFragmentImport(formatTemplates(code, 'jsx', { indent: options.indent }), options.filename);
  result.code = source.includes('\r\n') ? code.replace(/\n/g, '\r\n') : code;
  return result;
}

const POSITION_KEYS = new Set(['start', 'end', 'loc', 'range', 'extra', 'comments', 'leadingComments', 'trailingComments', 'innerComments']);
const FRAGMENTS = new Set(['', 'Fragment', 'React.Fragment', '__BraceML_Fragment']);

function jsxName(node: N): string {
  if (node.type === 'JSXMemberExpression') return `${jsxName(node.object)}.${jsxName(node.property)}`;
  if (node.type === 'JSXNamespacedName') return `${node.namespace.name}:${node.name.name}`;
  return node.name;
}

function normalizeAttributes(attributes: N[]): unknown[] {
  const out: unknown[] = [];
  let run: { name: string; value: unknown }[] = [];
  const flush = () => {
    out.push(...run.sort((a, b) => a.name.localeCompare(b.name)));
    run = [];
  };
  for (const a of attributes) {
    if (a.type === 'JSXSpreadAttribute') {
      flush();
      out.push({ spread: normalize(a.argument) });
      continue;
    }
    let value = a.value;
    if (value?.type === 'JSXExpressionContainer') value = value.expression;
    run.push({ name: jsxName(a.name), value: value === null ? true : value.type === 'StringLiteral' ? value.value : normalize(value) });
  }
  flush();
  return out;
}

/** the `<T>` of `<List<T>>`, which Babel versions name differently */
function typeArguments(opening: N): N {
  return opening?.typeArguments ?? opening?.typeParameters;
}

/** JSX children as React gets them, one for each string, with fragments that have no key left out */
function normalizeChildren(nodes: N[]): unknown[] {
  const out: unknown[] = [];
  const add = (item: any) => {
    if (item.T !== '') out.push(item);
  };
  for (const node of nodes) {
    if (node.type === 'JSXText') add({ T: cookJsxText(node.value) });
    else if (node.type === 'JSXExpressionContainer') {
      if (node.expression.type === 'JSXEmptyExpression') continue;
      if (node.expression.type === 'StringLiteral') add({ T: node.expression.value });
      else add({ E: normalize(node.expression) });
    } else {
      const child = normalizeJsx(node);
      if (child.J === '' && child.attributes.length === 0) child.children.forEach(add);
      else add(child);
    }
  }
  return out;
}

function normalizeJsx(node: N): { J: string; attributes: unknown[]; children: any[] } {
  const opening = node.openingElement;
  const name = opening ? jsxName(opening.name) : '';
  let attributes: N[] = opening?.attributes ?? [];
  let kids: N[] = node.children;
  // `<X>{f}</X>` is `<X children={f} />` when no spread after it could replace it
  const last = attributes.at(-1);
  if (last?.name?.name === 'children' && last.value?.type === 'JSXExpressionContainer' && kids.every(isBlank)) {
    attributes = attributes.slice(0, -1);
    kids = [last.value];
  }
  return {
    J: FRAGMENTS.has(name) ? '' : name,
    attributes: normalizeAttributes(attributes),
    ...(typeArguments(opening) && { types: normalize(typeArguments(opening)) }),
    children: normalizeChildren(kids),
  };
}

/** one side of a condition: a string is text, and a fragment around one node is that node */
function normalizeBranch(node: N): unknown {
  if (isNothing(node)) return null;
  if (node.type === 'StringLiteral') return { T: node.value };
  if (!isJsx(node)) return normalize(node);
  const jsx = normalizeJsx(node);
  if (jsx.J !== '' || jsx.attributes.length) return jsx;
  if (jsx.children.length === 0) return null;
  if (jsx.children.length > 1) return jsx;
  const [only] = jsx.children;
  return only.E !== undefined ? only.E : only;
}

/**
 * `a ?? <x/>` and `a != null ? a : <x/>`, or `a || <x/>` and `a ? a : <x/>`, where `a` is a name:
 * the form of both, or null.
 */
function fallback(node: N): unknown {
  if (node.type === 'LogicalExpression' && (node.operator === '??' || node.operator === '||')) {
    if (!isName(node.left) || !hasJsx(node.right)) return null;
    return { Or: node.operator, value: normalize(node.left), else: normalizeBranch(node.right) };
  }
  if (node.type !== 'ConditionalExpression' || !hasJsx(node.alternate)) return null;
  const { test } = node;
  const nullish = test.type === 'BinaryExpression' && test.operator === '!=' && test.right.type === 'NullLiteral';
  const name = nullish ? test.left : test;
  if (!isName(name) || JSON.stringify(normalizeBranch(node.consequent)) !== JSON.stringify(normalize(name))) return null;
  return { Or: nullish ? '??' : '||', value: normalize(name), else: normalizeBranch(node.alternate) };
}

function normalize(value: N): unknown {
  if (Array.isArray(value)) return value.map(normalize);
  if (value === null || typeof value !== 'object') return value;
  if (isJsx(value)) return normalizeBranch(value);
  const or = fallback(value);
  if (or) return or;
  // `a && <x/>` and `a ? <x/> : null` are the same condition
  if (value.type === 'LogicalExpression' && value.operator === '&&' && hasJsx(value.right)) {
    return { If: normalize(value.left), then: normalizeBranch(value.right), else: null };
  }
  if (value.type === 'ConditionalExpression' && hasJsx(value)) {
    return { If: normalize(value.test), then: normalizeBranch(value.consequent), else: normalizeBranch(value.alternate) };
  }
  // `=> { return x; }` is `=> x`
  const body = value.type === 'ArrowFunctionExpression' && value.body.type === 'BlockStatement' ? value.body : null;
  if (body && !body.directives.length && body.body.length === 1 && body.body[0].type === 'ReturnStatement' && body.body[0].argument) {
    return normalize({ ...value, body: body.body[0].argument });
  }
  const map = mapCall(value);
  if (map) return { Map: normalize(map[0]), fn: normalize(map[1]) };
  const out: Record<string, unknown> = {};
  for (const [key, v] of Object.entries(value)) if (!POSITION_KEYS.has(key)) out[key] = normalize(v as N);
  return out;
}

/** `xs ?? []` */
const orEmpty = (node: N) => node.type === 'LogicalExpression' && node.operator === '??' && node.right.type === 'ArrayExpression' && !node.right.elements.length;

/** the list of `[...(xs ?? [])]`, `xs ?? []` or `xs`, which each loops over the same way */
function listOf(node: N): N {
  let list = node.type === 'ArrayExpression' && node.elements.length === 1 && node.elements[0]?.type === 'SpreadElement' ? node.elements[0].argument : node;
  // `(xs ?? []).map(…)` is `each xs ?? []`, which compiles to `[...((xs ?? []) ?? [])]`
  while (orEmpty(list)) list = list.left;
  return list;
}

/** `xs.map(f)`, `[...(xs ?? [])].map(f)` or `Array.from(xs ?? [], f)` as each prints it, where `f` renders JSX */
function mapCall(node: N): [N, N] | null {
  if (node.type !== 'CallExpression' && node.type !== 'OptionalCallExpression') return null;
  const callee = node.callee;
  if (callee.type !== 'MemberExpression' && callee.type !== 'OptionalMemberExpression') return null;
  const [first, second] = node.arguments;
  if (callee.object.name === 'Array' && callee.property.name === 'from' && second && hasJsx(second)) {
    return [listOf(first), second];
  }
  if (callee.property.name === 'map' && node.arguments.length === 1 && hasJsx(first)) return [listOf(callee.object), first];
  return null;
}

/** whether the normalized code reads the name `Fragment`; a `<Fragment>` tag is no longer one */
function readsFragment(value: unknown): boolean {
  if (!value || typeof value !== 'object') return false;
  const node = value as N;
  return (node.type === 'Identifier' && node.name === 'Fragment') || Object.values(node).some(readsFragment);
}

function normalizeModule(code: string, filename: string): unknown {
  const program = parseModule(code, filename);
  const fragment = readsFragment(normalize(program.body.filter((node: N) => node.type !== 'ImportDeclaration')));
  // the tag and the helpers a compiled template imports
  program.body = program.body.filter((node: N) => {
    if (node.type === 'EmptyStatement') return false;
    if (node.type !== 'ImportDeclaration' || !node.specifiers.length) return true;
    node.specifiers = node.specifiers.filter(
      (s: N) =>
        !s.local.name.startsWith('__BraceML_') &&
        !(node.source.value === RUNTIME && s.imported?.name === 'braceml') &&
        !(!fragment && isFragmentImport(node, s)),
    );
    return node.specifiers.length > 0;
  });
  return normalize(program);
}

/**
 * True when two modules differ only in ways that render the same: layout and quotes, the order of
 * attributes, `&&` against `? : null`, `??` and `||` against a condition over the same name, `.map`
 * against `Array.from`, fragments without a key, an
 * import of `Fragment` that nothing reads, a `children` attribute against the child itself, and `=> { return x }` against `=> x`.
 */
export function sameReactCode(a: string, b: string, filename: string): boolean {
  return JSON.stringify(normalizeModule(a, filename)) === JSON.stringify(normalizeModule(b, filename));
}
