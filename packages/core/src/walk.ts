import type { IfBlock, Loc, Node, SwitchBlock, Template } from './ast.js';

/**
 * A `switch` as the `if` chain the targets print: each case compares the
 * subject with `===`, so the subject is evaluated once per case. `copy` marks the subject and each
 * case value as copied from the source, where it is written at `loc`.
 */
export function switchToIf(node: SwitchBlock, copy: (text: string, loc: Loc | undefined) => string = (text) => text): IfBlock {
  const branches = node.cases.map((c, i) => ({
    test: c.tests === null ? (i === 0 ? 'true' : null) : c.tests.map((t, j) => `(${copy(node.subject, node.subjectLoc)}) === (${copy(t, c.testLocs?.[j])})`).join(' || '),
    children: c.children,
  }));
  return { type: 'If', branches, loc: node.loc };
}

/** Depth-first visit of every node. Return `false` from the visitor to skip a node's children. */
export function walk(root: Template | Node[], visit: (node: Node) => void | false): void {
  const nodes = Array.isArray(root) ? root : root.children;
  for (const node of nodes) {
    if (visit(node) === false) continue;
    for (const list of childLists(node)) walk(list, visit);
  }
}

function childLists(node: Node): Node[][] {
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
