import { formatTemplates, parse as parseBraceml, walkCode } from '@braceml/core';
import {
  callbackChoice,
  children,
  type Choice,
  cookJsxText,
  decides,
  hasJsx,
  isBlank,
  isFragmentImport,
  isJsx,
  isName,
  isNothing,
  keyIsSafe,
  keyOf,
  localBindings,
  parseFile,
  renders,
  RUNTIME,
  shadowed,
  turned,
  typeArguments,
  withoutKey,
} from './react-jsx.js';
import { quoteText, UnsupportedError } from './shared.js';

export { cookJsxText } from './react-jsx.js';
export { sameReactCode } from './react-same.js';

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

const LINE_COMMENT = 'A line comment inside an expression is not supported there';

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

/** the text of a comment that is a `{…}` child, without the marks around it */
const jsxCommentText = (comment: string) => {
  const text = comment.trim();
  return (text.startsWith('/*') ? text.replace(/^\/\*|\*\/$/g, '') : text.replace(/^\/\//, '')).trim();
};
/** a comment child as it is written, with no spaces when it is empty */
const jsxCommentChild = (text: string) => (text ? `/* ${text} */` : '/**/');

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
  const placed = placedDirectives(source, comments, root);
  for (const comment of comments) {
    const inside = comment.start >= root.start && comment.end <= root.end;
    const before = comment.end <= root.start && isAbove(source.slice(comment.end, root.start));
    const kept = TYPE_DIRECTIVE.test(comment.value) && (placed.has(comment) || copied.some((v) => comment.start >= v.start && comment.end <= v.end));
    if ((inside || before) && DIRECTIVE.test(comment.value) && !kept) {
      return { offset: comment.start, reason: 'A @ts-expect-error or @ts-ignore comment only works on code' };
    }
    if (!inside) continue;
    // a blank line (`//` alone) has nothing to lose, and looking for it would take a `//` of another comment
    if (commentLines(comment).length === 0) continue;
    const raw = source.slice(comment.start, comment.end);
    // a `{/* … */}` child is written again with one space inside
    const rewritten = `/* ${jsxCommentText(raw)} */`;
    if (!found(raw) && !found(rewritten) && !commentLines(comment).every(found) && !LINT_DIRECTIVE.test(comment.value)) {
      return { offset: comment.start, reason: 'A comment in this tree would be lost' };
    }
  }
  return null;
}

/**
 * The `@ts-expect-error` and `@ts-ignore` comments of a tree that the react target prints on the line above the
 * same code, which is where `braceml check` has the type checker read them:
 * - one before an attribute that has a line of its own, in the head of an element: the target prints each
 *   attribute on its own line when one has such a comment, so the comment covers just that attribute. Not
 *   before a `key`, which moves to the head of `each`, nor before `class` or `style`, which are printed first,
 *   nor one whose value starts on a line after the attribute's name (`a={` and the value on the next line);
 * - one that is a `{/* … *\/}` child on a line of its own, right above an element whose opening tag is on one line:
 *   the comment child is printed on the line above the element, and the tag stays on one line. Its children are
 *   elements or nothing: a text or an expression would be printed on the line of the tag.
 * `sameReactCode` checks that the compiled copy has each of them above the same code.
 */
function placedDirectives(source: string, comments: N[], root: N): Set<N> {
  const placed = new Set<N>();
  const directives = comments.filter(
    (c) => TYPE_DIRECTIVE.test(c.value) && !c.value.includes('\n') && c.start >= root.start && c.end <= root.end,
  );
  if (directives.length === 0) return placed;
  const visit = (node: N): void => {
    if (node.type === 'JSXOpeningElement') {
      const attributes: N[] = node.attributes;
      for (const [i, a] of attributes.entries()) {
        const name = a.type === 'JSXSpreadAttribute' ? '' : source.slice(a.name.start, a.name.end);
        if (/^(key|className|class|style)$|^(class|style):/.test(name)) continue;
        // no other attribute starts on its line: the comment would cover it too
        if (attributes.some((other) => other !== a && other.loc.start.line === a.loc.start.line)) continue;
        // the value starts on the line of the attribute: BraceML trims `a={`, a line break and the value, so
        // the copy would have the value on that line, and the comment would cover it
        const value = a.type === 'JSXSpreadAttribute' ? a.argument : a.value?.type === 'JSXExpressionContainer' ? a.value.expression : null;
        if (value && value.loc.start.line !== a.loc.start.line) continue;
        // a template literal over lines becomes the quoted value `"a {x}"`, which is on one line
        if (value?.type === 'TemplateLiteral' && value.loc.end.line !== value.loc.start.line) continue;
        const from = i ? attributes[i - 1].end : (typeArguments(node) ?? node.name).end;
        for (const c of directives) {
          if (c.start >= from && c.end <= a.start && c.loc.end.line < a.loc.start.line) placed.add(c);
        }
      }
    } else if (node.type === 'JSXElement' || node.type === 'JSXFragment') {
      const kids: N[] = node.children;
      for (const [i, kid] of kids.entries()) {
        if (kid.type !== 'JSXExpressionContainer' || kid.expression.type !== 'JSXEmptyExpression' || kid.loc.start.line !== kid.loc.end.line) continue;
        const [only, ...more] = comments.filter((c) => c.start >= kid.start && c.end <= kid.end);
        if (!only || more.length || !directives.includes(only)) continue;
        const lineEnd = source.indexOf('\n', kid.end);
        const alone = !source.slice(source.lastIndexOf('\n', kid.start) + 1, kid.start).trim() && !source.slice(kid.end, lineEnd === -1 ? source.length : lineEnd).trim();
        const next = kids.slice(i + 1).find((k) => !(k.type === 'JSXText' && !k.value.trim()));
        if (!alone || next?.type !== 'JSXElement' || next.loc.start.line !== kid.loc.end.line + 1) continue;
        const { name, loc } = next.openingElement;
        const tag = source.slice(name.start, name.end);
        // a text or an expression as the only child is printed after the tag on its line (`<Box a={1}>{x}</Box>`),
        // where the comment covers it: only elements, which go on lines of their own, are allowed as children
        const plain = (k: N) => (k.type === 'JSXText' && !k.value.trim()) || (k.type === 'JSXElement' && !/^(React\.)?Fragment$/.test(source.slice(k.openingElement.name.start, k.openingElement.name.end)));
        if (tag !== 'Fragment' && tag !== 'React.Fragment' && loc.start.line === loc.end.line && next.children.every(plain)) placed.add(only);
      }
    }
    for (const child of children(node)) visit(child);
  };
  visit(root);
  return placed;
}

/** the JSXText nodes inside a node */
const jsxTexts = (node: N): N[] => (node.type === 'JSXText' ? [node] : children(node).flatMap(jsxTexts));

/** the attribute values and spreads of a tree, which keep their lines and comments in a template */
function copiedValues(node: N): N[] {
  const own =
    node.type === 'JSXSpreadAttribute' ? [node.argument]
    : // a key moves to the head of `each`, on one line
      // with its braces, for a comment before the expression
      node.type === 'JSXAttribute' && node.name.name !== 'key' && node.value?.type === 'JSXExpressionContainer' ? [node.value]
    : [];
  return [...own, ...children(node).flatMap(copiedValues)];
}

/** BraceML reads `\\` as one backslash, in the text of a template and in its expressions */
const escapeBackslashes = (text: string) => text.replace(/\\/g, '\\\\');

const indent = (lines: string[]) => lines.map((line) => `  ${line}`);

/** a piece of a run of text: literal text as it is written in a template, or an expression */
type Part = { text: string } | { expression: string };

/** One JSX tree as lines of BraceML. */
class Converter {
  ands = 0;
  /** whether the children being written belong to an HTML element, or a fragment in one */
  private host = false;
  /** the members this tree writes as an upper-case name, each as the name it got */
  usedAliases = new Map<string, string>();

  constructor(
    private readonly src: string,
    private readonly comments: N[],
    /** the upper-case name for a lower-case member such as `animated.div`, or null when its head is not an import */
    private readonly alias: (member: string, at: number) => string | null = () => null,
  ) {}

  /** the comments between two places of the source, as `//` lines */
  private between(from: number, to: number): string[] {
    return this.comments.filter((c) => c.start >= from && c.end <= to).flatMap(commentLines);
  }

  private fail(message: string, node: N): never {
    throw new UnsupportedError(message, node.start);
  }

  private slice(node: N): string {
    return this.src.slice(node.start, node.end);
  }

  /** an expression for a text or a block header, which are on one line */
  private oneLine(node: N): string {
    return this.joined(this.slice(node), node).trim();
  }

  /**
   * `text` with each line break outside a literal as a space. A string and a template literal are copied as
   * they are, and fail when they hold a line break; a line break inside the `${…}` of a template is code, so
   * it is joined.
   */
  private joined(text: string, node: N): string {
    const literals: { kind: string; start: number; end: number; holes: [number, number][] }[] = [];
    const scan = walkCode(text, 0, () => {}, { literal: (kind, start, end, holes) => void literals.push({ kind, start, end, holes }) });
    if (scan.unclosed) this.fail('A string over several lines is not supported there', node);
    let out = '';
    /** the code between two literals */
    const code = (from: number, to: number) => {
      for (let i = from; i < to; i++) {
        const c = text[i];
        if (c === '\n' || c === '\r' || c === '\t') {
          while (i + 1 < to && /\s/.test(text[i + 1])) i++;
          out = out.trimEnd();
          // a method chain written over lines stays one chain: `users.filter(…)`
          if (!/^(\?\.|\.[^.\d]|\))/.test(text.slice(i + 1)) && !out.endsWith('(')) out += ' ';
        } else {
          out += c;
        }
      }
    };
    let at = 0;
    for (const { kind, start, end, holes } of literals) {
      code(at, start);
      at = end;
      if (kind === 'comment' && text.startsWith('//', start)) this.fail(LINE_COMMENT, node);
      if (kind === 'comment') code(start, end);
      else if (kind === 'template' && holes.length) {
        // the text between the holes is copied, the code in them is joined
        let from = start;
        for (const [open, close] of holes) {
          this.copied(text.slice(from, open), node);
          out += text.slice(from, open) + this.joined(text.slice(open, close), node).trim();
          from = close;
        }
        this.copied(text.slice(from, end), node);
        out += text.slice(from, end);
      } else {
        this.copied(text.slice(start, end), node);
        out += text.slice(start, end);
      }
    }
    code(at, text.length);
    return out;
  }

  /** a literal or the text of a template, which a line break would change */
  private copied(text: string, node: N): void {
    if (/[\r\n]/.test(text)) this.fail('A string over several lines is not supported there', node);
  }

  /** an element or a fragment as the lines of the nodes it is */
  tree(node: N): string[] {
    if (node.type === 'JSXFragment') return this.siblings(node.children);
    const name = this.name(node.openingElement.name);
    if (name === 'Fragment' || name === 'React.Fragment') {
      const key = node.openingElement.attributes[0];
      if (!key) return this.siblings(node.children);
      // `key="a"` is the string `a`, as JavaScript writes it: JSX has no escapes, and decodes entities
      const value = key.value?.type === 'StringLiteral' ? JSON.stringify(key.value.value) : key.value?.type === 'JSXExpressionContainer' ? this.oneLine(key.value.expression) : null;
      if (node.openingElement.attributes.length > 1 || key.name?.name !== 'key' || value === null) {
        this.fail('A Fragment with these attributes is not supported', node);
      }
      return [`key ${value} {`, ...indent(this.siblings(node.children)), '}'];
    }
    return this.element(node, name, node.openingElement.attributes);
  }

  /** the name of a tag as it is written, with no alias */
  private written(node: N): string {
    if (node.type === 'JSXIdentifier') return node.name;
    if (node.type === 'JSXMemberExpression') return `${this.written(node.object)}.${node.property.name}`;
    return this.fail(`The element '<${this.slice(node)}>' is not supported`, node);
  }

  private name(node: N): string {
    if (node.type === 'JSXIdentifier') {
      // `_Chat` is a component, which BraceML can't read: `const Chat = _Chat` names it
      const alias = /^[_$]/.test(node.name) ? this.alias(node.name, node.start) : null;
      if (alias) this.usedAliases.set(node.name, alias);
      return alias ?? node.name;
    }
    if (node.type === 'JSXMemberExpression') {
      // a property is the name of a member, not a binding: `Icons._Arrow` is not `Icons.Arrow` when `_Arrow` is imported
      const written = `${this.written(node.object)}.${node.property.name}`;
      const upper = (name: string) => name.split('.').every((part) => /^[A-Z]/.test(part));
      // `animated.div` is read as a tag with a class: `const AnimatedDiv = animated.div` names it. A member with a
      // property that is not upper-case is looked up as it is written, before its head is renamed: `_UI.button`
      // is a member of the import `_UI`
      const whole = written.split('.').slice(1).every((part) => /^[A-Z]/.test(part)) ? null : this.alias(written, node.start);
      if (whole) {
        this.usedAliases.set(written, whole);
        return whole;
      }
      const member = `${this.name(node.object)}.${node.property.name}`;
      const alias = upper(member) ? null : this.alias(member, node.start);
      if (alias) this.usedAliases.set(member, alias);
      return alias ?? member;
    }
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
    // a comment between the attributes goes before the one that follows it, in `tag(` … `)`
    const opening = node.openingElement;
    const loose = this.comments.filter(
      (c) => c.start >= opening.start && c.end <= opening.end && !opening.attributes.some((a: N) => c.start >= a.start && c.end <= a.end),
    );
    let spread = false;
    const parts = attributes.map((a) => {
      if (a.type === 'JSXSpreadAttribute') {
        spread = true;
        return `{...${this.slice(a.argument)}}`;
      }
      return this.attribute(a, component, spread);
    });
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
    const outer = this.host;
    this.host = !component;
    const body = fn ? this.snippetChildren(fn) : this.siblings(node.children);
    this.host = outer;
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
    const statements = fn.body.body.slice(0, -1);
    if (statements.some((s: N) => s.type !== 'VariableDeclaration' || s.kind !== 'const' || s.declare || hasJsx(s))) return null;
    // the comments before the `return` are the last lines of the consts, above the tree
    const above = this.above(statements.at(-1)?.end ?? fn.body.start, last.argument.start, statements.length > 0);
    return { consts: [...this.constLines(statements, fn.body.start), ...above], value: last.argument };
  }

  /** the comments above a node, which fail when one is at the end of the line of the statement before it */
  private above(from: number, to: number, afterStatement: boolean): string[] {
    const first = this.comments.find((c) => c.start >= from && c.end <= to);
    if (afterStatement && first && !/\n/.test(this.src.slice(from, first.start))) {
      throw new UnsupportedError('A comment in this tree would be lost', first.start);
    }
    return this.between(from, to);
  }

  /** `const` statements as `@const` lines, each after the comments that were above it */
  private constLines(statements: N[], from: number): string[] {
    return statements.flatMap(({ declarations, start }, i) => [
      ...this.above(i === 0 ? from : statements[i - 1].end, start, i > 0),
      `@const ${this.oneLine({ start: declarations[0].start, end: declarations.at(-1).end })}`,
    ]);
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
      // a quoted `style` would become an object
      const e = value.expression;
      // a comment before or after the expression is in the braces, which are copied as they are
      // (one after it would swallow the closing brace)
      const aside = this.comments.some((c) => c.start >= value.start && c.end <= e.start);
      const quoted = name === 'style' || aside ? null : this.quotedValue(e);
      return quoted ? `${name}=${quoted}` : `${name}={${this.withEntities(e, aside ? { start: value.start + 1, end: value.end - 1 } : e)}}`;
    }
    return this.fail(`The value of '${written}' is not supported`, a);
  }

  /**
   * The source of an expression. BraceML reads it as JavaScript, where a quote in the text of JSX
   * opens a string, so a quote there is written as the entity JSX reads back as the same character.
   */
  private withEntities(e: N, range: { start: number; end: number } = e): string {
    const texts = jsxTexts(e).filter((t) => /['"`]/.test(this.slice(t)));
    let out = this.src.slice(range.start, range.end);
    for (const t of texts.sort((a, b) => b.start - a.start)) {
      const raw = this.slice(t).replace(/['"`]/g, (q) => ({ '"': '&quot;', "'": '&apos;', '`': '&#96;' })[q]!);
      out = out.slice(0, t.start - range.start) + raw + out.slice(t.end - range.start);
    }
    return out;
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
      out.push(...this.textLine(run, nodes[0]));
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
        else run.push(this.textPart(e));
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

  /**
   * An expression for a text. When it has a `//` comment it keeps its lines, and the text is a multi-line
   * one: the lines after the first lose the indentation they all have, which is only layout in code.
   */
  private textPart(e: N): Part {
    try {
      return { expression: this.oneLine(e) };
    } catch (error) {
      if (!(error instanceof UnsupportedError) || error.message !== LINE_COMMENT) throw error;
    }
    const text = this.slice(e);
    // a line break inside a string or a template literal would change with the indentation
    const unsafe = (kind: string, start: number, end: number) => kind !== 'comment' && /[\r\n]/.test(text.slice(start, end));
    const scan = walkCode(text, 0, () => {}, { literal: (kind, start, end) => unsafe(kind, start, end) });
    if (scan.unclosed || scan.end < text.length) this.fail('A string over several lines is not supported there', e);
    const [first, ...rest] = text.split(/\r?\n/);
    const base = Math.min(...rest.filter((line) => line.trim()).map((line) => line.length - line.trimStart().length));
    return { expression: [first, ...rest.map((line) => line.slice(Math.min(base, line.length - line.trimStart().length)).trimEnd())].join('\n') };
  }

  /** a run of text as a quoted text, or as a multi-line one when an expression has lines. Empty for no text */
  private textLine(parts: Part[], at?: N): string[] {
    if (parts.length === 0) return [];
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
    if (!body) return [];
    if (!body.includes('\n')) return [quoteText(body)];
    // a space at the edge of a multi-line text has no place in it, and `'''` ends it
    const [head, tail] = [parts[0], parts[parts.length - 1]];
    if (('text' in head && /^\s/.test(head.text)) || ('text' in tail && /\s$/.test(tail.text)) || body.includes("'''")) {
      this.fail(LINE_COMMENT, at ?? { start: 0 });
    }
    return ["'''", ...body.split('\n'), "'''"];
  }

  /** a `{…}` child that holds JSX, or only a comment */
  private expression(container: N): string[] {
    const e = container.expression;
    if (e.type === 'JSXEmptyExpression') {
      const comment = this.src.slice(container.start + 1, container.end - 1).trim();
      if (!comment) return [];
      const text = jsxCommentText(comment);
      if (text.includes('*/')) this.fail('This comment is not supported', container);
      return [jsxCommentChild(text)];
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
      const shown = indent(this.textLine([{ expression: name }]));
      return [`if ${name}${e.operator === '??' ? ' != null' : ''} {`, ...shown, '} else {', ...indent(fallback), '}'];
    }
    return this.each(e);
  }

  /** what one side of a condition renders */
  private branch(e: N): string[] | null {
    if (isJsx(e)) return this.tree(e);
    if (isNothing(e)) return [];
    if (hasJsx(e)) return this.block(e);
    if (e.type === 'StringLiteral' && e.value && !/[<>{}&\n\r]/.test(e.value)) return this.textLine([{ text: e.value }]);
    return this.textLine([this.textPart(e)], e);
  }

  private each(e: N): string[] | null {
    const call = e.type === 'CallExpression' || e.type === 'OptionalCallExpression' ? e : null;
    const callee = call?.callee;
    if (!callee || (callee.type !== 'MemberExpression' && callee.type !== 'OptionalMemberExpression')) return null;
    const from = callee.object.name === 'Array' && callee.property.name === 'from' && call.arguments.length === 2;
    if (callee.computed || (!from && (callee.property.name !== 'map' || call.arguments.length !== 1))) return null;
    const [collection, fn] = from ? call.arguments : [callee.object, call.arguments[0]];
    if (hasJsx(collection) || collection.type === 'SpreadElement') return null;
    if (fn.type !== 'ArrowFunctionExpression' || fn.async || fn.params.length < 1 || fn.params.length > 2) return null;
    if (fn.returnType || fn.typeParameters) return null;
    const [item, index] = fn.params;
    if (index && index.type !== 'Identifier') return null;
    const returned = this.returned(fn);
    const parsed = returned && isJsx(returned.value) ? null : callbackChoice(fn);
    if (!parsed && (!returned || !isJsx(returned.value))) return null;

    let key: N;
    let consts: string[];
    let inner: string[];
    if (parsed) {
      const choice = this.choice(parsed.choice, parsed.consts, index);
      if (!choice) return null;
      ({ key, lines: inner } = choice);
      consts = this.constLines(parsed.consts, fn.body.start);
    } else {
      const body = returned!.value;
      const opening = body.openingElement;
      key = keyOf(body);
      if (key?.value?.type !== 'JSXExpressionContainer') this.fail('A list item needs a key={…} to become each', body);
      const name = this.name(opening.name);
      const rest = opening.attributes.filter((a: N) => a !== key);
      const fragment = name === 'Fragment' || name === 'React.Fragment';
      // a keyed Fragment is what each prints around several nodes
      if (fragment && (rest.length || body.children.filter((c: N) => c.type !== 'JSXText' || cookJsxText(c.value)).length < 2)) return null;
      // a key after a spread would override it, which the printed order would change
      if (opening.attributes.slice(0, opening.attributes.indexOf(key)).some((a: N) => a.type === 'JSXSpreadAttribute')) return null;
      consts = returned!.consts;
      inner = fragment ? this.siblings(body.children) : this.element(body, name, rest);
    }

    let list = this.oneLine(collection);
    // `each xs` spreads xs, which an array-like such as `{ length: n }` in a variable is not: `Array.from(xs, fn)` reads it,
    // and so does `each Array.from(xs)`. An object literal is what the react target prints as `Array.from`
    if (from && collection.type !== 'ObjectExpression') list = `Array.from(${list})`;
    // `each` ends the list at its own ` as `
    let head = `each ${/\s(as|satisfies)\s/.test(list) ? `(${list})` : list} as ${this.oneLine(item)}`;
    if (index) head += `, ${this.oneLine(index)}`;
    head += ` (${this.oneLine(key.value.expression)})`;
    return [`${head} {`, ...indent([...consts, ...inner]), '}'];
  }

  /**
   * What a list callback with a condition or a guard becomes: the key every element it renders has, which
   * goes on the `each`, and the elements in `if` blocks. Null when it is not a choice with a key.
   */
  private choice(choice: Choice, consts: N[], index: N | undefined): { key: N; lines: string[] } | null {
    if (!decides(choice)) return null;
    const elements = renders(choice);
    const keys = elements.map(keyOf);
    const missing = keys.findIndex((k) => k?.value?.type !== 'JSXExpressionContainer');
    if (missing !== -1) this.fail('A list item needs a key={…} to become each', elements[missing]);
    const texts = keys.map((k) => this.oneLine(k.value.expression));
    if (texts.some((text) => text !== texts[0])) this.fail('Every element a list item renders needs the same key={…} to become each', elements[0]);
    // a key after a spread would override it, which the printed order would change
    const spread = elements.some((e, i) => e.openingElement.attributes.slice(0, e.openingElement.attributes.indexOf(keys[i])).some((a: N) => a.type === 'JSXSpreadAttribute'));
    if (spread) this.fail('A key after a spread would override it, which the order each prints would change', elements[0]);
    if (!keyIsSafe(keys[0].value.expression, consts, choice, index?.name)) {
      this.fail(
        'The key={…} of a list item that renders nothing for some items would be read for them too: it stays JSX unless it is the index, a const, or a property of something the first test already reads a property of',
        elements[0],
      );
    }
    // the Fragment that holds the key is a child of the parent in place of the elements
    if (!this.host) this.fail('A .map that returns a condition becomes a Fragment around an if, which a component that reads its children would see: it is converted only inside an HTML element', elements[0]);
    return { key: keys[0], lines: this.choiceLines(choice) };
  }

  /** a choice as `if` blocks, with `else if` for a second test where the first has nothing else */
  private choiceLines(choice: Choice): string[] {
    if (choice === null) return [];
    if ('jsx' in choice) return this.tree(withoutKey(choice.jsx));
    const out: string[] = [];
    for (let current: Choice = choice, first = true; current && 'test' in current; first = false) {
      if (current.and) this.ands++;
      const { test, not, yes, no } = turned(current);
      const text = this.oneLine(test);
      const plain = /^(Identifier|Member|OptionalMember|Call|OptionalCall)/.test(test.type);
      // a test that is itself a `? :` would swallow the `? :` it is printed in
      const head = not ? (plain ? `!${text}` : `!(${text})`) : /^(Conditional|Assignment|ArrowFunction|Sequence|Yield)/.test(test.type) ? `(${text})` : text;
      out.push(`${first ? '' : '} else '}if ${head} {`, ...indent(this.choiceLines(yes)));
      if (no && 'test' in no) {
        current = no;
        continue;
      }
      if (no) out.push('} else {', ...indent(this.choiceLines(no)));
      break;
    }
    return [...out, '}'];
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
    if (e.callee.property?.name === 'map') {
      if (e.arguments[0]?.params?.length > 2) return 'A .map whose callback has a third parameter stays JSX: each has the item and the index';
      return 'A .map whose callback has a statement other than const lines and `if (…) return` guards, or returns something other than JSX, null or a condition of them, stays JSX';
    }
    if (e.arguments.some(hasJsx)) return 'A call with JSX in its arguments, such as renderCollection(…), stays JSX';
  }
  return "JSX inside '{…}' in a form the converter doesn't convert";
}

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

/** takes `Fragment` out of the import from react once nothing else names it */
function dropFragmentImport(code: string, filename: string): string {
  // a type import is the user's own, and is not what `<Fragment>` reads
  const named = (n: N, s: N) => isFragmentImport(n, s) && s.importKind !== 'type' && n.importKind !== 'type';
  const node = parseFile(code, filename).program.body.find((n: N) => n.type === 'ImportDeclaration' && n.specifiers.some((s: N) => named(n, s)));
  // a `.Fragment` is a member of something else; the word anywhere else keeps the import
  if (!node || /(?<![.\w$])Fragment(?![\w$])/.test(code.slice(0, node.start) + code.slice(node.end))) return code;
  const at = node.specifiers.findIndex((s: N) => named(node, s));
  const others = node.specifiers.filter((s: N) => !named(node, s));
  if (others.length === 0) return code.slice(0, node.start) + code.slice(node.end).replace(/^\n/, '');
  const [from, to] = [node.specifiers[at], node.specifiers[at + 1]];
  // the specifier and the comma after it, or the comma before it when it is the last
  const range = others.some((s: N) => s.type === 'ImportSpecifier')
    ? to ? [from.start, to.start] : [node.specifiers[at - 1].end, from.end]
    : null;
  if (range) return code.slice(0, range[0]) + code.slice(range[1]);
  // `import React, { Fragment } from 'react'`
  const declaration = code.slice(node.start, node.end);
  return code.slice(0, node.start) + declaration.replace(/\s*,\s*\{[^}]*\}/, '') + code.slice(node.end);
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
  // a lower-case member of an import, such as `animated.div`, or a name with an underscore, bound once to a name nothing else in
  // the file uses. An import is there before the line that binds it, and so is a function declaration, but a member of one is
  // set later (`f.Item = …`), and a const is not there.
  const imported = new Set<string>(imports.flatMap((n: N) => n.specifiers.map((s: N) => s.local.name)));
  const functions = new Set<string>();
  for (const node of program.body) {
    const declaration = node.type === 'ExportNamedDeclaration' || node.type === 'ExportDefaultDeclaration' ? node.declaration : node;
    if (declaration?.type === 'FunctionDeclaration' && declaration.id) functions.add(declaration.id.name);
  }
  const aliases = new Map<string, string>();
  // a name that a parameter or a local binding of the same name hides from the module-level alias
  const locals = localBindings(program);
  const alias = (member: string, at: number): string | null => {
    const [head, ...members] = member.split('.');
    if (!imported.has(head) && !(functions.has(head) && !members.length)) return null;
    if (shadowed(locals, head, at)) return null;
    if (!aliases.has(member)) {
      const base = member.replace(/^[_$]+/, '').replace(/(^|\.)(\w)/g, (_, __, c: string) => c.toUpperCase());
      if (!/^[A-Z]/.test(base)) return null;
      let name = base;
      for (let n = 2; new RegExp(`(?<![\\w$])${name.replace(/\$/g, '\\$')}(?![\\w$])`).test(input) || [...aliases.values()].includes(name); n++) name = base + n;
      aliases.set(member, name);
    }
    return aliases.get(member)!;
  };
  const bound = new Set<string>();
  for (const { root, part } of queue) {
    const converter = new Converter(input, comments, alias);
    try {
      const body = converter.tree(root).join('\n');
      if (!body.trim()) throw new UnsupportedError('An empty fragment has nothing to write', root.start);
      try {
        parseBraceml(body);
      } catch (error) {
        throw new UnsupportedError((error as Error).message.split('\n')[0].replace(/^.*?\d+:\d+:\s*/, ''), root.start);
      }
      const problem = commentProblem(input, comments, root, body);
      if (problem) throw new UnsupportedError(problem.reason, problem.offset);
      // the template is in a template literal, which needs these escaped
      const escaped = body.replace(/[`\\]|\$\{/g, (m) => `\\${m}`);
      replacements.push({ range: replacedRange(input, root), text: `braceml\`\n${escaped}\n\`` });
      if (part) result.parts++;
      else result.converted++;
      result.ands += converter.ands;
      for (const member of converter.usedAliases.keys()) bound.add(member);
    } catch (error) {
      if (!(error instanceof UnsupportedError)) throw error;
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
  const line = [`import { braceml } from '${RUNTIME}';`, ...[...bound].map((member) => `const ${aliases.get(member)} = ${member};`)].join('\n');
  code = after ? `${code.slice(0, after)}\n${line}${code.slice(after)}` : `${line}\n${code}`;
  code = dropFragmentImport(formatTemplates(code, 'jsx', { indent: options.indent }), options.filename);
  result.code = source.includes('\r\n') ? code.replace(/\n/g, '\r\n') : code;
  return result;
}
