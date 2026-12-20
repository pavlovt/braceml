import { parse } from '@babel/parser';
import { BraceMLError, formatDiagnostic, joinWithMap, lint, parseAll, positionAt, withOthers } from '@braceml/core';
import { classListHooks } from '@braceml/core/node';
import type { MappedPiece, MarkdownConverter } from '@braceml/core';
import { compileJsx } from './compiler.js';

const RUNTIME = '@braceml/react';
const FRAGMENT = '__BraceML_Fragment';
const AWAIT = '__BraceML_Await';
const CX = '__BraceML_cx';
const SUSPENSE = '__BraceML_Suspense';
const RESOLVE = '__BraceML_Resolve';

export interface BraceMLPluginOptions {
  /** write the classes the templates use to `.braceml/classes.txt` (or this path), for Tailwind's `@source` */
  classes?: boolean | string;
  indent?: string;
  allowUnknownTags?: boolean;
  /** reads `md` texts as full Markdown: `markdown()` from `@braceml/markdown` */
  markdown?: MarkdownConverter;
  /** compile `await` to React 19's `<Suspense>` and `use()` (default false) */
  suspense?: boolean;
  /** called with each warning about a template that compiles but may not do what it says; the plugin passes them to Vite */
  warn?: (message: string) => void;
}

interface AstNode {
  type: string;
  start: number;
  end: number;
  [key: string]: unknown;
}

function isNode(value: unknown): value is AstNode {
  return typeof value === 'object' && value !== null && typeof (value as AstNode).type === 'string';
}

function visit(node: AstNode, callback: (node: AstNode) => void): void {
  callback(node);
  for (const [key, value] of Object.entries(node)) {
    if (key === 'loc' || key === 'extra' || key.endsWith('Comments')) continue;
    if (Array.isArray(value)) value.forEach((v) => isNode(v) && visit(v, callback));
    else if (isNode(value)) visit(value, callback);
  }
}

/** Replaces each braceml`…` tagged template in `code`, or returns null if there are none. */
export function transformBraceML(code: string, filename: string, options: BraceMLPluginOptions = {}) {
  if (!code.includes(RUNTIME)) return null;

  const plugins: ('jsx' | 'typescript')[] = /\.tsx$/.test(filename) ? ['jsx', 'typescript'] : ['jsx'];
  const file = parse(code, { sourceType: 'module', plugins });
  const program = file.program as unknown as AstNode;

  // only the name imported from @braceml/react counts, under any alias
  const tags = new Set<string>();
  visit(program, (node) => {
    if (node.type !== 'ImportDeclaration' || (node.source as { value: string }).value !== RUNTIME) return;
    for (const spec of node.specifiers as AstNode[]) {
      const imported = spec.imported as { name?: string } | undefined;
      if (spec.type === 'ImportSpecifier' && imported?.name === 'braceml') tags.add((spec.local as { name: string }).name);
    }
  });
  if (tags.size === 0) return null;

  const pieces: MappedPiece[] = [];
  const uses = { Fragment: false, Await: false, cx: false, Suspense: false };
  let last = 0;

  visit(program, (node) => {
    if (node.type !== 'TaggedTemplateExpression') return;
    const tag = node.tag as AstNode & { name?: string };
    if (tag.type !== 'Identifier' || !tags.has(tag.name!)) return;

    const quasi = node.quasi as AstNode & { quasis: (AstNode & { value: { raw: string } })[] };
    if (quasi.quasis.length > 1) {
      const offset = quasi.quasis[0].end;
      throw new BraceMLError('Use {expression} in a BraceML template, not ${expression}', code, offset, filename);
    }

    const start = quasi.quasis[0].start;
    // keep line numbers in error messages pointing at the source file
    const padding = code.slice(0, start).replace(/[^\n]/g, ' ');
    // offsets in the template without its escapes, where each one removed a backslash
    const removed: number[] = [];
    // from the file itself: Babel's `raw` turns each \r\n into \n, which would shift every offset after it
    const template = code.slice(start, quasi.quasis[0].end).replace(/\\([`$\\])/g, (_, c: string, at: number) => {
      removed.push(padding.length + at - removed.length);
      return c;
    });
    const padded = padding + template;
    const inFile = (offset: number) => offset + removed.filter((at) => at <= offset).length;
    let output: ReturnType<typeof compileJsx>;
    try {
      output = compileJsx(padded, {
        filename,
        indent: options.indent,
        allowUnknownTags: options.allowUnknownTags,
        markdown: options.markdown,
        suspense: options.suspense,
        names: { Fragment: FRAGMENT, Await: AWAIT, cx: CX, Suspense: SUSPENSE, Resolve: RESOLVE },
        track: true,
      });
    } catch (err) {
      // an error offset counts the characters of the template without its escapes
      if (err instanceof BraceMLError) {
        const mapped = (e: BraceMLError) => new BraceMLError(e.reason, code, inFile(e.offset), e.filename);
        throw withOthers(mapped(err), (err.others ?? []).map(mapped));
      }
      throw err;
    }
    // linted here and not by compileJsx, which would report positions in the template without its escapes
    if (options.warn) {
      const ast = parseAll(padded, { filename, allowUnknownTags: options.allowUnknownTags, markdown: options.markdown });
      for (const w of lint(ast, padded, { target: 'react' })) {
        const start = inFile(w.start);
        options.warn(formatDiagnostic({ ...w, start, end: inFile(w.end), ...positionAt(code, start) }, code, filename));
      }
    }
    uses.Fragment ||= output.uses.Fragment;
    uses.Await ||= output.uses.Await;
    uses.cx ||= output.uses.cx;
    uses.Suspense ||= output.uses.Suspense;
    pieces.push({ start: last, end: node.start });
    const offsets = output.offsets!.slice(0, -1).map((offset) => (offset === null ? null : inFile(offset)));
    const segments = output.segments!.slice(0, -1).map((line) => line.map((s) => ({ column: s.column, offset: inFile(s.offset) })));
    pieces.push({ code: `(\n${output.code})`, offsets: [null, ...offsets, null], segments: [[], ...segments, []] });
    last = node.end;
  });
  if (last === 0) return null;
  pieces.push({ start: last, end: code.length });

  const imports: string[] = [];
  const react = [uses.Fragment && `Fragment as ${FRAGMENT}`, uses.Suspense && `Suspense as ${SUSPENSE}`].filter(Boolean);
  if (react.length) imports.push(`import { ${react.join(', ')} } from 'react';`);
  if (uses.Suspense) imports.push(`import { Resolve as ${RESOLVE} } from '${RUNTIME}/use';`);
  const runtime = [uses.Await && `Await as ${AWAIT}`, uses.cx && `cx as ${CX}`].filter(Boolean);
  if (runtime.length) imports.push(`import { ${runtime.join(', ')} } from '${RUNTIME}';`);
  if (imports.length) {
    // after directives such as 'use client', which only count when nothing comes before them
    const after = (program.directives as AstNode[] | undefined)?.at(-1)?.end;
    // and after the comments at the top, where a pragma such as `// @ts-nocheck` only counts when no code comes before it
    const firstCode = (program.body as AstNode[])[0]?.start ?? code.length;
    const comment = after === undefined ? (file.comments ?? []).filter((c) => c.end! <= firstCode).at(-1) : undefined;
    if (comment?.type === 'CommentLine') {
      // on a line of its own: the next line starts after the comment
      const next = code.indexOf('\n', comment.end) + 1;
      const first = pieces[0] as { start: number; end: number };
      pieces.splice(0, 1, { start: first.start, end: next }, { code: imports.join(' ') + '\n', offsets: [null] }, { start: next, end: first.end });
    } else if (comment) {
      const first = pieces[0] as { start: number; end: number };
      pieces.splice(0, 1, { start: first.start, end: comment.end! }, { code: ' ' + imports.join(' '), offsets: [null] }, { start: comment.end!, end: first.end });
    } else if (after === undefined) pieces.unshift({ code: imports.join(' ') + ' ', offsets: [null] });
    else {
      const first = pieces[0] as { start: number; end: number };
      pieces.splice(0, 1, { start: first.start, end: after }, { code: `;${imports.join(' ')} `, offsets: [null] }, { start: after, end: first.end });
    }
  }
  return joinWithMap(code, pieces, filename);
}

/**
 * Vite plugin. Compiles braceml`…` templates in .jsx and .tsx files. Put it
 * before the React plugin.
 *
 * ```js
 * // vite.config.js
 * import react from '@vitejs/plugin-react';
 * import { braceml } from '@braceml/react/vite';
 * export default { plugins: [braceml(), react()] };
 * ```
 */
export function braceml(options: BraceMLPluginOptions = {}) {
  return {
    name: 'braceml',
    ...classListHooks(options.classes),
    enforce: 'pre' as const,
    transform(code: string, id: string) {
      const self = this as unknown as { warn?(message: string): void };
      const filename = id.split('?')[0];
      if (!/\.[jt]sx$/.test(filename) || /[\\/]node_modules[\\/]/.test(filename)) return null;
      return transformBraceML(code, filename, { warn: (message) => (self.warn ? self.warn(message) : console.warn(message)), ...options });
    },
  };
}
