import { existsSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { parseProps } from '@braceml/core';
import type { Node, Props, Template } from '@braceml/core';
import type { TextDocument } from 'vscode-languageserver-textdocument';
import { FoldingRangeKind, SymbolKind } from 'vscode-languageserver';
import type { DocumentSymbol, FoldingRange, Location, Position, Range, WorkspaceEdit } from 'vscode-languageserver';
import { documentKind, findRegions, regionAt } from './regions.js';
import type { Region } from './regions.js';
import {
  bindingAt,
  childLists,
  componentAt,
  componentUses,
  findReferences,
  parseLenient,
  wordAt,
} from './navigation.js';

interface Parsed {
  region: Region;
  ast: Template;
}

function parsedAt(document: TextDocument, position: Position): (Parsed & { offset: number }) | undefined {
  const offset = document.offsetAt(position);
  const region = regionAt(document, offset);
  return region && { region, ast: parseLenient(region.source), offset: region.sourceOffset(offset) };
}

const range = (document: TextDocument, region: Region, start: number, length: number): Range => ({
  start: document.positionAt(region.fileOffset(start)),
  end: document.positionAt(region.fileOffset(start + length)),
});

/** Go to definition: a snippet or `@const`, or the file a component is imported from. */
export function getDefinition(document: TextDocument, position: Position): Location | null {
  const at = parsedAt(document, position);
  if (!at) return null;
  const { region, ast, offset } = at;
  const binding = bindingAt(ast, region.source, offset);
  if (binding) return { uri: document.uri, range: range(document, region, binding.start, binding.name.length) };
  const component = componentAt(ast, offset);
  if (!component) return null;
  return componentProps(document, component.name)?.location ?? componentDefinition(document, component.name);
}

/** What the `@props` of a component's .braceml file declares, the line as written and where it is. */
export function componentProps(document: TextDocument, name: string): (Props & { line: string; location: Location }) | null {
  if (documentKind(document) !== 'braceml') return null;
  let file: Location | null;
  let source: string;
  try {
    file = componentDefinition(document, name);
    if (!file) return null;
    source = readFileSync(fileURLToPath(file.uri), 'utf8');
  } catch {
    return null;
  }
  const node = parseLenient(source).children.find((n) => n.type !== 'Comment');
  if (node?.type !== 'Special' || node.kind !== 'props') return null;
  const before = source.slice(0, node.loc.start).split('\n');
  const start = { line: before.length - 1, character: before[before.length - 1].length };
  return {
    ...parseProps(node.expression),
    line: `@props ${node.expression}`,
    location: { uri: file.uri, range: { start, end: { ...start, character: start.character + '@props'.length } } },
  };
}

/** Find references: every use of a snippet, `@const` or component in the file. */
export function getReferences(document: TextDocument, position: Position, includeDeclaration: boolean): Location[] {
  const at = parsedAt(document, position);
  if (!at) return [];
  const { region, ast, offset } = at;
  const binding = bindingAt(ast, region.source, offset);
  if (binding) {
    const offsets = [...(includeDeclaration ? [binding.start] : []), ...findReferences(binding, region.source)];
    return offsets.map((o) => ({ uri: document.uri, range: range(document, region, o, binding.name.length) }));
  }
  const component = componentAt(ast, offset);
  if (!component) return [];
  const uses = findRegions(document).flatMap((r) =>
    componentUses(parseLenient(r.source), component.name).map((o) => ({ uri: document.uri, range: range(document, r, o, component.name.length) })),
  );
  const imported = includeDeclaration ? importOf(document, component.name.split('.')[0]) : null;
  return imported ? [imported.location, ...uses] : uses;
}

/** The name a rename would change, for `prepareRename`. Only snippets and `@const` names can be renamed. */
export function prepareRename(document: TextDocument, position: Position): Range | null {
  const at = parsedAt(document, position);
  if (!at) return null;
  const binding = bindingAt(at.ast, at.region.source, at.offset);
  if (!binding) return null;
  const word = wordAt(at.region.source, at.offset)!;
  return range(document, at.region, word.start, word.text.length);
}

export function getRename(document: TextDocument, position: Position, newName: string): WorkspaceEdit | null {
  if (!/^[A-Za-z_$][\w$]*$/.test(newName)) throw new Error(`'${newName}' is not a valid name`);
  const at = parsedAt(document, position);
  if (!at) return null;
  const { region, ast, offset } = at;
  const binding = bindingAt(ast, region.source, offset);
  if (!binding) return null;
  const edits = [binding.start, ...findReferences(binding, region.source)].map((o) => ({
    range: range(document, region, o, binding.name.length),
    newText: newName,
  }));
  return { changes: { [document.uri]: edits } };
}

/** Snippets, `@const` names, components and ids, nested as they are in the template. */
export function getDocumentSymbols(document: TextDocument): DocumentSymbol[] {
  return findRegions(document).flatMap((region) => {
    const { source } = region;
    const symbol = (node: Node, name: string, kind: SymbolKind, nameAt: number, children: DocumentSymbol[], detail?: string): DocumentSymbol => ({
      name,
      kind,
      detail,
      range: range(document, region, node.loc.start, node.loc.end - node.loc.start),
      selectionRange: range(document, region, nameAt, name.length),
      children,
    });
    const visit = (list: Node[]): DocumentSymbol[] =>
      list.flatMap((node): DocumentSymbol[] => {
        const children = childLists(node).flatMap(visit);
        if (node.type === 'Snippet') {
          const m = /^snippet\s+([\w$]+)/.exec(source.slice(node.loc.start, node.loc.end));
          if (m) return [symbol(node, m[1], SymbolKind.Function, node.loc.start + m[0].length - m[1].length, children, node.signature)];
        } else if (node.type === 'Special' && node.kind === 'const') {
          const m = /^@const\s+([\w$]+)/.exec(source.slice(node.loc.start, node.loc.end));
          if (m) return [symbol(node, m[1], SymbolKind.Constant, node.loc.start + m[0].length - m[1].length, [])];
        } else if (node.type === 'Element' && (node.component || node.id)) {
          const idAt = node.id ? source.indexOf(`#${node.id}`, node.loc.start) : -1;
          const name = node.component ? `${node.name}${node.id ? `#${node.id}` : ''}` : `${node.name}#${node.id}`;
          const nameAt = node.component || idAt === -1 ? node.loc.start : idAt;
          const nameLength = node.component ? node.name.length : node.id!.length + 1;
          return [
            {
              ...symbol(node, name, node.component ? SymbolKind.Class : SymbolKind.Key, nameAt, children),
              selectionRange: range(document, region, nameAt, nameLength),
            },
          ];
        }
        return children;
      });
    return visit(parseLenient(source).children);
  });
}

/** Children blocks, multi-line text and block comments. The closing line stays visible. */
export function getFoldingRanges(document: TextDocument): FoldingRange[] {
  const ranges: FoldingRange[] = [];
  const line = (region: Region, offset: number) => document.positionAt(region.fileOffset(offset)).line;
  for (const region of findRegions(document)) {
    const { source } = region;
    const add = (start: number, end: number, kind?: FoldingRangeKind) => {
      const startLine = line(region, start);
      const endLine = line(region, end) - 1;
      if (endLine > startLine) ranges.push({ startLine, endLine, ...(kind ? { kind } : {}) });
    };
    const visit = (list: Node[]): void => {
      for (const node of list) {
        if (node.type === 'Text' || (node.type === 'Comment' && node.style !== 'node')) {
          add(node.loc.start, node.loc.end, node.type === 'Comment' ? FoldingRangeKind.Comment : undefined);
        }
        for (const children of childLists(node)) {
          if (children.length === 0) continue;
          // from the `{` before the first child to its `}`
          const open = source.lastIndexOf('{', children[0].loc.start);
          // the `}` follows the last child; the AST ends it, so a quote in a comment or a text can't hide it
          let close = children[children.length - 1].loc.end;
          while (/\s/.test(source[close] ?? '')) close++;
          if (open < node.loc.start || source[close] !== '}') close = -1;
          if (close !== -1) add(open, close);
          visit(children);
        }
      }
    };
    visit(parseLenient(source).children);
  }
  return ranges;
}

/** `import Name from './Name.svelte'`, `import { Name } from 'lib'` and `import { X as Name }` */
function importOf(document: TextDocument, name: string): { specifier: string; location: Location } | null {
  const text = document.getText();
  for (const m of text.matchAll(/\bimport\s+([^'";]+?)\s+from\s+(['"])([^'"]+)\2/g)) {
    const clause = m[1];
    const local = new RegExp(`(?:^|[\\s,{])(?:[\\w$]+\\s+as\\s+)?(${name.replace(/\$/g, '\\$')})(?=$|[\\s,}])`).exec(clause);
    if (!local) continue;
    const at = m.index + m[0].indexOf(clause) + local.index + local[0].length - name.length;
    const position = document.positionAt(at);
    return {
      specifier: m[3],
      location: { uri: document.uri, range: { start: position, end: document.positionAt(at + name.length) } },
    };
  }
  return null;
}

const EXTENSIONS = ['', '.svelte', '.vue', '.astro', '.tsx', '.jsx', '.ts', '.js', '/index.tsx', '/index.jsx', '/index.ts', '/index.js'];

function isFile(path: string): boolean {
  try {
    return statSync(path).isFile();
  } catch {
    return false;
  }
}

/**
 * A component's file. In a .braceml file it's `Name.braceml` in the file's directory or one
 * above it, up to the package root, as the server renderer finds it with its default
 * settings. Elsewhere it's the file the name is imported from, or the import itself when
 * that's a package.
 */
function componentDefinition(document: TextDocument, name: string): Location | null {
  const file = document.uri.startsWith('file:') ? fileURLToPath(document.uri) : null;
  const start = { line: 0, character: 0 };
  const at = (path: string): Location => ({ uri: pathToFileURL(path).href, range: { start, end: start } });

  if (documentKind(document) === 'braceml') {
    if (!file) return null;
    for (let dir = dirname(file); ; dir = dirname(dir)) {
      const candidate = join(dir, `${name.split('.')[0]}.braceml`);
      if (isFile(candidate)) return at(candidate);
      if (existsSync(join(dir, 'package.json')) || dirname(dir) === dir) return null;
    }
  }

  const imported = importOf(document, name.split('.')[0]);
  if (!imported) return null;
  if (file && imported.specifier.startsWith('.')) {
    const base = resolve(dirname(file), imported.specifier);
    const found = EXTENSIONS.map((e) => base + e).find(isFile);
    if (found) return at(found);
  }
  return imported.location;
}
