/** `sameReactCode`: whether a converted module renders what the original did. */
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
  type LocalBinding,
  orEmpty,
  parseFile,
  renders,
  RUNTIME,
  shadowed,
  turned,
  typeArguments,
  withoutKey,
} from './react-jsx.js';
import { sortBetween } from './shared.js';

type N = any;

const parseModule = (code: string, filename: string): N => parseFile(code, filename).program;

const POSITION_KEYS = new Set(['start', 'end', 'loc', 'range', 'extra', 'comments', 'leadingComments', 'trailingComments', 'innerComments']);
const FRAGMENTS = new Set(['', 'Fragment', 'React.Fragment', '__BraceML_Fragment']);

function jsxName(node: N): string {
  if (node.type === 'JSXMemberExpression') return `${jsxName(node.object)}.${jsxName(node.property)}`;
  if (node.type === 'JSXNamespacedName') return `${node.namespace.name}:${node.name.name}`;
  return node.name;
}

function normalizeAttributes(attributes: N[]): unknown[] {
  const items = attributes.map((a) => {
    if (a.type === 'JSXSpreadAttribute') return { spread: normalize(a.argument) };
    let value = a.value;
    if (value?.type === 'JSXExpressionContainer') value = value.expression;
    return { name: jsxName(a.name), value: value === null ? true : value.type === 'StringLiteral' ? value.value : normalize(value) };
  });
  return sortBetween(items, (item) => 'spread' in item, (item) => ('name' in item ? (item.name as string) : ''));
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

/** the tag a name stands for in the module being normalized, see `memberAlias` */
let aliasNames = new Map<string, string>();
/** the bindings that are not at the top of that module: a tag inside one reads that, not the member the alias names */
let localNames: LocalBinding[] = [];

function normalizeJsx(node: N): { J: string; attributes: unknown[]; children: any[] } {
  const opening = node.openingElement;
  const written = opening ? jsxName(opening.name) : '';
  const target = aliasNames.get(written);
  // `AnimatedDiv` is `animated.div` of the module, which a local `animated` around the tag hides
  const name = target !== undefined && !shadowed(localNames, target.split('.')[0], opening.name.start) ? target : written;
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
  if (map) return { Map: map[2] ? { ArrayFrom: normalize(map[0]) } : normalize(map[0]), fn: normalizeCallback(map[1]) };
  return normalizeFields(value);
}

/** a node's fields normalized, with the normal form of some given instead */
function normalizeFields(value: N, given: Record<string, unknown> = {}): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [key, v] of Object.entries(value)) if (!POSITION_KEYS.has(key)) out[key] = key in given ? given[key] : normalize(v as N);
  return out;
}

/** the test of a choice: with `!` before it when the choice was turned round, see `turned` */
const testOf = (test: N, not: boolean) => normalize(not ? { type: 'UnaryExpression', operator: '!', prefix: true, argument: test } : test);

function normalizeChoice(choice: Choice): unknown {
  if (choice === null) return null;
  if ('jsx' in choice) return normalizeBranch(withoutKey(choice.jsx));
  const { test, not, yes, no } = turned(choice);
  return { If: testOf(test, not), then: normalizeChoice(yes), else: normalizeChoice(no) };
}

/**
 * The callback of a `.map` that returns a condition or has guards, with the same key on every element it
 * renders, is what `each` prints: the key on a Fragment around the condition, with the elements without it.
 * Any other callback is read as it is.
 */
function normalizeCallback(fn: N): unknown {
  const parsed = fn.type === 'ArrowFunctionExpression' ? callbackChoice(fn) : null;
  if (!parsed || !decides(parsed.choice)) return normalize(fn);
  const keys = renders(parsed.choice).map(keyOf);
  const [first] = keys;
  const written = (key: N) => JSON.stringify(normalizeAttributes([key]));
  if (!first || keys.some((key) => !key || written(key) !== written(first))) return normalize(fn);
  // the key above the condition is read for the items that render nothing too, so it must be safe to
  const index = fn.params[1]?.type === 'Identifier' ? fn.params[1].name : undefined;
  const value = first.value?.type === 'JSXExpressionContainer' ? first.value.expression : first.value;
  if (!value || !keyIsSafe(value, parsed.consts, parsed.choice, index)) return normalize(fn);
  const keyed = { J: '', attributes: normalizeAttributes([first]), children: [{ E: normalizeChoice(parsed.choice) }] };
  if (!parsed.consts.length) return normalizeFields(fn, { body: keyed });
  const block = normalizeFields(fn.body, { body: [...parsed.consts.map(normalize), { type: 'ReturnStatement', argument: keyed }] });
  return normalizeFields(fn, { body: block });
}

/** the list of `[...(xs ?? [])]`, `xs ?? []` or `xs`, which each loops over the same way */
function listOf(node: N): N {
  let list = node.type === 'ArrayExpression' && node.elements.length === 1 && node.elements[0]?.type === 'SpreadElement' ? node.elements[0].argument : node;
  // `(xs ?? []).map(…)` is `each xs ?? []`, which compiles to `[...((xs ?? []) ?? [])]`
  while (orEmpty(list)) list = list.left;
  return list;
}

/** `Array.from(xs)`, which reads an array-like such as `{ length: n }` and an iterable */
const isArrayFrom = (node: N, count: number): boolean =>
  (node.type === 'CallExpression' || node.type === 'OptionalCallExpression') &&
  (node.callee.type === 'MemberExpression' || node.callee.type === 'OptionalMemberExpression') &&
  !node.callee.computed &&
  node.callee.object.name === 'Array' &&
  node.callee.property.name === 'from' &&
  node.arguments.length === count &&
  node.arguments[0].type !== 'SpreadElement';

/**
 * `xs.map(f)` or `[...(xs ?? [])].map(f)`, which each prints, or `Array.from(xs, f)` or `[...(Array.from(xs) ?? [])].map(f)`,
 * where `f` renders JSX: the list, the callback and whether the list is read by `Array.from`. `Array.from(xs, f)` is not
 * `xs.map(f)`: an array-like, which only `Array.from` reads, is not an iterable, and a Set has no `.map`.
 */
function mapCall(node: N): [N, N, boolean] | null {
  if (node.type !== 'CallExpression' && node.type !== 'OptionalCallExpression') return null;
  const callee = node.callee;
  if (callee.type !== 'MemberExpression' && callee.type !== 'OptionalMemberExpression') return null;
  const [first, second] = node.arguments;
  if (isArrayFrom(node, 2) && hasJsx(second)) return [first, second, true];
  if (callee.property.name === 'map' && node.arguments.length === 1 && hasJsx(first)) {
    const list = listOf(callee.object);
    return isArrayFrom(list, 1) ? [list.arguments[0], first, true] : [list, first, false];
  }
  return null;
}

/** whether the normalized code reads the name `Fragment`; a `<Fragment>` tag is no longer one */
function readsFragment(value: unknown): boolean {
  if (!value || typeof value !== 'object') return false;
  const node = value as N;
  return (node.type === 'Identifier' && node.name === 'Fragment') || Object.values(node).some(readsFragment);
}

/** `const AnimatedDiv = animated.div;` or `const Chat = _Chat;` at the top of a module: the name and what it is */
function memberAlias(node: N): [string, string] | null {
  const [only, more] = node.type === 'VariableDeclaration' && node.kind === 'const' ? node.declarations : [];
  if (!only || more || only.id.type !== 'Identifier' || !/^[A-Z]/.test(only.id.name) || only.id.typeAnnotation) return null;
  const parts: string[] = [];
  let at = only.init;
  for (; at?.type === 'MemberExpression' && !at.computed && at.property.type === 'Identifier'; at = at.object) parts.unshift(at.property.name);
  // `const Chat = _Chat;` is the one a name with an underscore gets, which BraceML can't write as a tag
  return at?.type === 'Identifier' && (parts.length || /^[_$]/.test(at.name)) ? [only.id.name, [at.name, ...parts].join('.')] : null;
}

/** whether code reads a name, as a variable and not as the name of a tag, outside one statement */
function readsName(value: unknown, name: string, except: unknown): boolean {
  if (!value || typeof value !== 'object' || value === except) return false;
  const node = value as N;
  return (node.type === 'Identifier' && node.name === name) || Object.values(node).some((v) => readsName(v, name, except));
}

function normalizeModule(code: string, filename: string): unknown {
  const program = parseModule(code, filename);
  // `const AnimatedDiv = animated.div` that only names a tag is the tag `animated.div`
  const names = new Map<string, string>();
  for (const node of program.body) {
    const alias = memberAlias(node);
    if (alias && !readsName(program.body, alias[0], node)) {
      names.set(...alias);
      program.body = program.body.filter((other: N) => other !== node);
    }
  }
  aliasNames = names;
  localNames = localBindings(program);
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

/** a comment that the type checker reads: it covers the next line of code */
const TYPE_DIRECTIVE = /^\s*\*?\s*@ts-(expect-error|ignore)/;

/**
 * A line of code without its spaces, and without the closers of a template at its end: the last line of a value
 * that is copied into the copy is followed there by `}` and `>`, which have no type error of their own.
 */
const closed = (line: string) => line.replace(/\s+/g, '').replace(/(?:[}>]|\/>|<\/[\w.]+>)+$/, '');

/**
 * The code each `@ts-expect-error` and `@ts-ignore` covers, one string for each, in the order of the comments:
 * the comment, and the names of the tags, attributes, identifiers, `{` containers and texts that start on the next line that is not blank or a `//`
 * comment, or that line's text without its spaces when none starts there. The type checker
 * reads the comment in the compiled copy `braceml check` makes, so a comment that ended up above other code, or
 * above more of it, would hide an error silently.
 */
function directiveTargets(code: string, filename: string): string[] {
  if (!/@ts-(expect-error|ignore)/.test(code)) return [];
  const text = code.replace(/\r\n/g, '\n');
  const file = parseFile(text, filename);
  const lines = text.split('\n');
  const names: { line: number; start: number; name: string }[] = [];
  const visit = (node: N): void => {
    // an expression that starts on a later line than its attribute is not covered by the comment: `{` or `{…}` alone
    // on the line is another thing than the whole attribute on it
    const apart = (value: N | null | undefined, from: N) => (value && value.loc.start.line !== from.loc.start.line ? '↓' : '');
    if (node.type === 'JSXOpeningElement') names.push({ line: node.loc.start.line, start: node.start, name: `<${jsxName(node.name)}` });
    else if (node.type === 'JSXAttribute') {
      const value = node.value?.type === 'JSXExpressionContainer' ? node.value.expression : null;
      names.push({ line: node.loc.start.line, start: node.start, name: jsxName(node.name) + apart(value, node) });
    } else if (node.type === 'JSXSpreadAttribute') names.push({ line: node.loc.start.line, start: node.start, name: '...' + apart(node.argument, node) });
    // what else starts on the line: a child or a value that the copy moved onto it is covered by the comment too
    else if (node.type === 'Identifier') names.push({ line: node.loc.start.line, start: node.start, name: node.name });
    else if (node.type === 'JSXExpressionContainer') names.push({ line: node.loc.start.line, start: node.start, name: '{' });
    else if (node.type === 'JSXText' && node.value.trim()) names.push({ line: node.loc.start.line, start: node.start, name: `"${node.value.trim().replace(/\s+/g, ' ')}` });
    for (const child of children(node)) visit(child);
  };
  visit(file.program);
  return file.comments
    .filter((comment: N) => TYPE_DIRECTIVE.test(comment.value))
    .map((comment: N) => {
      let line = comment.loc.end.line + 1;
      while (line <= lines.length && (lines[line - 1].trim() === '' || lines[line - 1].trimStart().startsWith('//'))) line++;
      const tokens = names.filter((n) => n.line === line).sort((x, y) => x.start - y.start).map((n) => n.name);
      return `${comment.value.replace(/^\s*\*?/, '').trim()} -> ${tokens.length ? tokens.join(' ') : closed(lines[line - 1] ?? '')}`;
    });
}

/**
 * True when two modules differ only in ways that render the same: layout and quotes, the order of
 * attributes, `&&` against `? : null`, `??` and `||` against a condition over the same name, `.map`
 * against `Array.from`, fragments without a key, an
 * import of `Fragment` that nothing reads, a `children` attribute against the child itself, and `=> { return x }` against `=> x`.
 * Each `@ts-expect-error` and `@ts-ignore` must also cover the same code.
 */
export function sameReactCode(a: string, b: string, filename: string): boolean {
  return (
    JSON.stringify(normalizeModule(a, filename)) === JSON.stringify(normalizeModule(b, filename)) &&
    JSON.stringify(directiveTargets(a, filename)) === JSON.stringify(directiveTargets(b, filename))
  );
}
