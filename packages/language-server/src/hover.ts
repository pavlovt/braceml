import type { TextDocument } from 'vscode-languageserver-textdocument';
import { MarkupKind } from 'vscode-languageserver';
import type { Hover, Position } from 'vscode-languageserver';
import { contextAt } from './context.js';
import { BLOCKS, CONTINUATIONS, SPECIALS } from './data.js';
import { componentProps } from './features.js';
import { componentAt, parseLenient } from './navigation.js';
import { regionAt } from './regions.js';

const BLOCK_DOCS = new Map(BLOCKS.map((b) => [b.label, b.doc]));
const SPECIAL_DOCS = new Map(SPECIALS.map((s) => [s.label, s.doc]));

export function getHover(document: TextDocument, position: Position): Hover | null {
  const offset = document.offsetAt(position);
  const region = regionAt(document, offset);
  if (!region) return null;
  const inner = region.sourceOffset(offset);
  const { source } = region;

  let start = inner;
  let end = inner;
  while (start > 0 && /\w/.test(source[start - 1])) start--;
  while (end < source.length && /\w/.test(source[end])) end++;
  const word = source.slice(start, end);
  if (!word) return null;

  // a component's name shows what it declares
  const component = componentAt(parseLenient(source), inner);
  if (component) {
    const declared = componentProps(document, component.name);
    if (!declared) return null;
    const at = region.fileOffset(component.start);
    return {
      contents: { kind: MarkupKind.Markdown, value: `\`\`\`braceml\n${declared.line}\n\`\`\`` },
      range: { start: document.positionAt(at), end: document.positionAt(region.fileOffset(component.start + component.name.length)) },
    };
  }

  // `} else if x {`: the `if` belongs to the `else` before it
  const context = contextAt(source, end);
  let doc: string | undefined;
  if (context.kind === 'special') doc = SPECIAL_DOCS.get(word);
  else if (context.kind === 'node' && !context.chained) doc = BLOCK_DOCS.get(word) ?? (Object.hasOwn(CONTINUATIONS, word) ? CONTINUATIONS[word] : undefined);
  if (!doc) return null;

  return {
    contents: { kind: MarkupKind.Markdown, value: doc },
    range: { start: document.positionAt(region.fileOffset(start)), end: document.positionAt(region.fileOffset(end)) },
  };
}
