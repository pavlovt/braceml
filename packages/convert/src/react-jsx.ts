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
