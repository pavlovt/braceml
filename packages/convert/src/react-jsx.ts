/** What the React converter and `sameReactCode` both read in Babel's JSX tree. */
import { parse as parseJs } from '@babel/parser';

type N = any;

export const RUNTIME = '@braceml/react';

export function parseFile(code: string, filename: string): N {
  const plugins: ('jsx' | 'typescript')[] = /\.tsx$/.test(filename) ? ['jsx', 'typescript'] : ['jsx'];
  return parseJs(code, { sourceType: 'module', plugins });
}

const isNode = (value: unknown): value is N => typeof value === 'object' && value !== null && typeof (value as N).type === 'string';

export function children(node: N): N[] {
  return Object.entries(node)
    .filter(([key]) => key !== 'loc' && key !== 'extra' && !key.endsWith('Comments'))
    .flatMap(([, value]) => (Array.isArray(value) ? value : [value]))
    .filter(isNode);
}

export const isJsx = (node: N) => node.type === 'JSXElement' || node.type === 'JSXFragment';
export const hasJsx = (node: N): boolean => isJsx(node) || children(node).some(hasJsx);

/** a side of a condition that renders nothing */
export const isNothing = (node: N) => node.type === 'NullLiteral' || (node.type === 'StringLiteral' && node.value === '');

/**
 * What a list callback renders: JSX, nothing (`null`), or a choice between them. `c ? a : b`, `c && a`
 * and `if (c) return a; …` are all a choice. `and` marks `c && a`, which no longer renders a falsy number.
 */
export type Choice = { jsx: N } | null | { test: N; yes: Choice; no: Choice; and: boolean };

/** a value that renders nothing in a list: `null`, `''`, `false`, `undefined` and an empty fragment */
const rendersNothing = (node: N) =>
  isNothing(node) ||
  (node.type === 'BooleanLiteral' && !node.value) ||
  (node.type === 'Identifier' && node.name === 'undefined') ||
  (node.type === 'JSXFragment' && node.children.every(isBlank));

function choose(e: N): Choice | undefined {
  if (rendersNothing(e)) return null;
  if (isJsx(e)) return { jsx: e };
  const logical = e.type === 'LogicalExpression' && e.operator === '&&';
  if ((e.type !== 'ConditionalExpression' && !logical) || hasJsx(logical ? e.left : e.test)) return undefined;
  const yes = choose(logical ? e.right : e.consequent);
  const no = logical ? null : choose(e.alternate);
  // with nothing to render on either side the test would be dropped, and a call in it with it
  if (yes === undefined || no === undefined || (yes === null && no === null)) return undefined;
  return { test: logical ? e.left : e.test, yes, no, and: logical };
}

/** a guard `if (c) return x;`, with the `return` that is its only statement, or undefined */
function guardReturn(statement: N): N | undefined {
  const { consequent } = statement;
  if (consequent.type === 'ReturnStatement') return consequent;
  const [only, more] = consequent.type === 'BlockStatement' && !consequent.directives.length ? consequent.body : [];
  return only?.type === 'ReturnStatement' && !more ? only : undefined;
}

function chooseStatements([first, ...rest]: N[]): Choice | undefined {
  if (first?.type === 'ReturnStatement') return rest.length ? undefined : first.argument ? choose(first.argument) : null;
  if (first?.type !== 'IfStatement' || first.alternate || hasJsx(first.test)) return undefined;
  const found = guardReturn(first);
  const yes = !found ? undefined : found.argument ? choose(found.argument) : null;
  const no = chooseStatements(rest);
  return yes === undefined || no === undefined || (yes === null && no === null) ? undefined : { test: first.test, yes, no, and: false };
}

/**
 * What the callback of a `.map` renders, when that is a condition or a chain of `if (c) return x;` guards, with
 * the `const` lines that come first. Another statement, a `return` that is not JSX, nothing or a condition, or
 * a `const` after a guard gives null.
 */
export function callbackChoice(fn: N): { consts: N[]; choice: Choice } | null {
  const { body } = fn;
  if (body.type !== 'BlockStatement') {
    const choice = choose(body);
    return choice === undefined ? null : { consts: [], choice };
  }
  if (body.directives.length) return null;
  const isConst = (s: N) => s.type === 'VariableDeclaration' && s.kind === 'const' && !s.declare && !hasJsx(s);
  let first = 0;
  while (first < body.body.length && isConst(body.body[first])) first++;
  const consts = body.body.slice(0, first);
  const choice = chooseStatements(body.body.slice(first));
  return choice === undefined ? null : { consts, choice };
}

/** whether a choice has a test somewhere, and is not only an element */
export const decides = (choice: Choice): boolean => choice !== null && 'test' in choice;

/** the elements a choice renders */
export function renders(choice: Choice, out: N[] = []): N[] {
  if (choice && 'jsx' in choice) {
    out.push(choice.jsx);
  } else if (choice) {
    renders(choice.yes, out);
    renders(choice.no, out);
  }
  return out;
}

/** the `key` attribute of an element */
export const keyOf = (jsx: N): N | undefined =>
  jsx.openingElement?.attributes.find((a: N) => a.type === 'JSXAttribute' && a.name.name === 'key');

/** an element without its `key`, which the `each` around the choice has */
export function withoutKey(jsx: N): N {
  if (!jsx.openingElement) return jsx;
  return { ...jsx, openingElement: { ...jsx.openingElement, attributes: jsx.openingElement.attributes.filter((a: N) => a !== keyOf(jsx)) } };
}

/** `a.b.c` as text, or null when it is not a chain of names. `?.` counts as `.`; `plain` leaves it out. */
function chainText(node: N, plain = false): string | null {
  if (node.type === 'Identifier') return node.name;
  if (node.type !== 'MemberExpression' && (plain || node.type !== 'OptionalMemberExpression')) return null;
  const object = node.computed || node.property.type !== 'Identifier' ? null : chainText(node.object, plain);
  return object && `${object}.${node.property.name}`;
}

/** `a.b.c` as `a` and `a.b`, which must not be null for it to be read */
const prefixes = (text: string): string[] => text.split('.').slice(0, -1).map((_, i, names) => names.slice(0, i + 1).join('.'));

/** the chains an expression reads as a value, and not only to read a property of: `!x`, `x.user && …`, not `x.hidden` */
function readValues(node: N, out: Set<string>, asObject = false): void {
  const text = chainText(node);
  if (text !== null) {
    if (!asObject) out.add(text);
    return;
  }
  if ((node.type === 'MemberExpression' || node.type === 'OptionalMemberExpression') && node.computed) {
    readValues(node.object, out, true);
    readValues(node.property, out);
    return;
  }
  for (const child of children(node)) readValues(child, out, (node.type === 'MemberExpression' || node.type === 'OptionalMemberExpression') && child === node.object);
}

/** the chains an expression reads a property of whenever it is evaluated: `x` and `x.user` for `x.user.name > 1 && y.z` */
function dereferenced(node: N, out: Set<string>): void {
  if (/^(Arrow|Function|Optional|Class)/.test(node.type)) return;
  const text = node.type === 'MemberExpression' ? chainText(node, true) : null;
  if (text !== null) {
    const names = text.split('.');
    for (let i = 1; i < names.length; i++) out.add(names.slice(0, i).join('.'));
    return;
  }
  if (node.type === 'LogicalExpression') return dereferenced(node.left, out);
  if (node.type === 'ConditionalExpression') return dereferenced(node.test, out);
  for (const child of children(node)) dereferenced(child, out);
}

const tests = (choice: Choice, out: N[] = []): N[] => {
  if (choice && 'test' in choice) out.push(choice.test, ...tests(choice.yes), ...tests(choice.no));
  return out;
};

const rendersNothingSomewhere = (choice: Choice): boolean =>
  choice === null || ('test' in choice && (rendersNothingSomewhere(choice.yes) || rendersNothingSomewhere(choice.no)));

/**
 * `each` reads the key before the test, where the callback read it only for the items it renders. When some item
 * renders nothing, the key is safe to read first when it only names things that exist for every item: the index, a
 * `const`, or a property of something the first test or a `const` already reads a property of, and no test
 * reads it, or what it is a property of, as a value (`!x` before `x.id`, `!x.id` before `x.id`).
 */
export function keyIsSafe(key: N, consts: N[], choice: Choice, index: string | undefined): boolean {
  if (!rendersNothingSomewhere(choice) || !decides(choice)) return true;
  const read = new Set<string>();
  for (const test of tests(choice)) readValues(test, read);
  const known = new Set<string>();
  for (const declaration of consts.flatMap((c) => c.declarations)) if (declaration.init) dereferenced(declaration.init, known);
  dereferenced((choice as { test: N }).test, known);
  const safe = (node: N): boolean => {
    if (/^(String|Numeric|Boolean|Null)Literal$/.test(node.type)) return true;
    if (node.type === 'TemplateLiteral') return node.expressions.every(safe);
    if (node.type === 'BinaryExpression') return safe(node.left) && safe(node.right);
    const text = chainText(node, true);
    if (text === null) return false;
    if (text === index) return true;
    return !read.has(text) && prefixes(text).every((prefix) => known.has(prefix) && !read.has(prefix));
  };
  return safe(key);
}

/**
 * A choice with nothing on its first side, `c ? null : x`, is `!c ? x : null`: the test as what is written
 * and whether `!` goes before it. `!a` turned round is `a`, which tests the same.
 */
export function turned(choice: { test: N; yes: Choice; no: Choice }): { test: N; not: boolean; yes: Choice; no: Choice } {
  const { test, yes, no } = choice;
  if (yes !== null || no === null) return { test, not: false, yes, no };
  const inner = test.type === 'UnaryExpression' && test.operator === '!' ? test.argument : null;
  const plain = inner && !/^(Sequence|Assignment|ArrowFunction|Yield|TSAs|TSSatisfies)/.test(inner.type);
  return { test: plain ? inner : test, not: !plain, yes: no, no: null };
}

/** a name or `a.b?.c`, which reads the same twice */
export const isName = (node: N): boolean =>
  node.type === 'Identifier' ||
  ((node.type === 'MemberExpression' || node.type === 'OptionalMemberExpression') && !node.computed && isName(node.object));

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

export const isBlank = (node: N) => node.type === 'JSXText' && !cookJsxText(node.value);

/** `Fragment` in `import { Fragment } from 'react'` */
export const isFragmentImport = (declaration: N, s: N) =>
  declaration.source.value === 'react' && s.type === 'ImportSpecifier' && s.imported.name === 'Fragment' && s.local.name === 'Fragment';

/** the `<T>` of `<List<T>>`, which Babel versions name differently */
export function typeArguments(opening: N): N {
  return opening?.typeArguments ?? opening?.typeParameters;
}

/** `xs ?? []` */
export const orEmpty = (node: N) => node.type === 'LogicalExpression' && node.operator === '??' && node.right.type === 'ArrayExpression' && !node.right.elements.length;

/** a name that a parameter or a declaration binds, and the part of the source where it hides the module's own */
export type LocalBinding = { name: string; start: number; end: number };

/** the names a pattern binds: `a`, `{ a, b: [c] }`, `a = 1`, `...rest` */
function patternNames(node: N, out: string[] = []): string[] {
  if (!node) return out;
  if (node.type === 'Identifier') out.push(node.name);
  else if (node.type === 'ObjectPattern') for (const p of node.properties) patternNames(p.type === 'RestElement' ? p.argument : p.value, out);
  else if (node.type === 'ArrayPattern') for (const e of node.elements) patternNames(e, out);
  else if (node.type === 'AssignmentPattern') patternNames(node.left, out);
  else if (node.type === 'RestElement') patternNames(node.argument, out);
  else if (node.type === 'TSParameterProperty') patternNames(node.parameter, out);
  return out;
}

const FUNCTIONS = new Set(['FunctionDeclaration', 'FunctionExpression', 'ArrowFunctionExpression', 'ObjectMethod', 'ClassMethod', 'ClassPrivateMethod']);
const BLOCKS = new Set(['BlockStatement', 'StaticBlock', 'SwitchStatement', 'ForStatement', 'ForInStatement', 'ForOfStatement', 'CatchClause']);

/**
 * Every binding that is not at the top of the module: a parameter, a `var` (in its function), a `let`, `const`, class or
 * function declaration (in its block), a catch parameter, and the name of a function or class expression (in itself).
 * A tag that reads one of these names, inside its range, reads that and not the import or function of the module.
 */
export function localBindings(program: N): LocalBinding[] {
  const out: LocalBinding[] = [];
  const bind = (names: string[], scope: N | null) => {
    if (scope) for (const name of names) out.push({ name, start: scope.start, end: scope.end });
  };
  const visit = (node: N, fn: N | null, block: N | null): void => {
    let [f, b] = [fn, block];
    if (FUNCTIONS.has(node.type)) {
      bind(node.params.flatMap((p: N) => patternNames(p)), node);
      if (node.type === 'FunctionDeclaration' && node.id) bind([node.id.name], block);
      else if (node.id) bind([node.id.name], node);
      [f, b] = [node, node];
    } else if (BLOCKS.has(node.type)) {
      if (node.type === 'CatchClause') bind(patternNames(node.param), node);
      b = node;
    } else if (node.type === 'VariableDeclaration') {
      for (const d of node.declarations) bind(patternNames(d.id), node.kind === 'var' ? fn : block);
    } else if (node.type === 'ClassDeclaration' && node.id) bind([node.id.name], block);
    else if (node.type === 'ClassExpression' && node.id) bind([node.id.name], node);
    for (const child of children(node)) visit(child, f, b);
  };
  visit(program, null, null);
  return out;
}

/** whether a binding of the name covers the place */
export const shadowed = (bindings: LocalBinding[], name: string, at: number): boolean => bindings.some((b) => b.name === name && b.start <= at && at < b.end);
