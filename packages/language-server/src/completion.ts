import { KNOWN_TAGS } from '@braceml/core';
import type { TextDocument } from 'vscode-languageserver-textdocument';
import { CompletionItemKind, InsertTextFormat, MarkupKind } from 'vscode-languageserver';
import type { CompletionItem, Position, Range } from 'vscode-languageserver';
import { contextAt } from './context.js';
import type { Context } from './context.js';
import {
  ATTRIBUTE_VALUES,
  BLOCKS,
  BOOLEAN_ATTRIBUTES,
  DIRECTIVES,
  EVENTS,
  GLOBAL_ATTRIBUTES,
  SPECIALS,
  SVELTE_ELEMENTS,
  TAG_ATTRIBUTES,
} from './data.js';
import { componentProps } from './features.js';
import { findBindings, parseLenient } from './navigation.js';
import { regionAt } from './regions.js';

const RETRIGGER = { title: 'Suggest', command: 'editor.action.triggerSuggest' };

export function getCompletions(document: TextDocument, position: Position): CompletionItem[] {
  const offset = document.offsetAt(position);
  const region = regionAt(document, offset);
  if (!region) return [];
  const context = contextAt(region.source, region.sourceOffset(offset));
  if (context.kind === 'none') return [];

  const range: Range = {
    start: document.positionAt(offset - context.prefix.length),
    end: position,
  };
  return itemsFor(context, document, region.source).map(({ insert, ...item }) => ({
    ...item,
    textEdit: { range, newText: insert ?? item.label },
    insertTextFormat: insert ? InsertTextFormat.Snippet : InsertTextFormat.PlainText,
  }));
}

type Item = CompletionItem & { insert?: string };

function itemsFor(context: Exclude<Context, { kind: 'none' }>, document: TextDocument, source: string): Item[] {
  switch (context.kind) {
    case 'node':
      return nodeItems(document, context.chained);
    case 'special':
      return SPECIALS.map(({ label, snippet, doc }) => ({
        label,
        kind: CompletionItemKind.Keyword,
        insert: snippet,
        documentation: { kind: MarkupKind.Markdown, value: doc },
      }));
    case 'render':
      return snippetNames(source).map((label) => ({ label, kind: CompletionItemKind.Function, insert: `${label}($1)` }));
    case 'attribute':
      return /^[A-Z]/.test(context.tag) ? propItems(document, context.tag) : attributeItems(context.tag);
    case 'value': {
      const key = `${context.tag}.${context.attribute}`;
      return (Object.hasOwn(ATTRIBUTE_VALUES, key) ? ATTRIBUTE_VALUES[key] : []).map((label) => ({
        label,
        kind: CompletionItemKind.Value,
      }));
    }
  }
}

function nodeItems(document: TextDocument, chained: boolean): Item[] {
  const items: Item[] = [...KNOWN_TAGS, ...SVELTE_ELEMENTS].map((label) => ({
    label,
    kind: CompletionItemKind.Property,
  }));
  for (const label of importedComponents(document)) items.push({ label, kind: CompletionItemKind.Class });
  if (!chained) {
    for (const { label, snippet, doc } of BLOCKS) {
      items.push({
        label,
        kind: CompletionItemKind.Keyword,
        insert: snippet,
        documentation: { kind: MarkupKind.Markdown, value: doc },
      });
    }
  }
  return items;
}

/** the attributes a component declares with `@props` */
function propItems(document: TextDocument, tag: string): Item[] {
  return (componentProps(document, tag)?.props ?? []).map(({ name, type, default: value }) => ({
    label: name,
    kind: CompletionItemKind.Property,
    detail: [type, value === null ? undefined : `= ${value}`].filter(Boolean).join(' ') || undefined,
    insert: `${name}="$1"`,
  }));
}

function attributeItems(tag: string): Item[] {
  const names = [...(Object.hasOwn(TAG_ATTRIBUTES, tag) ? TAG_ATTRIBUTES[tag] : []), ...GLOBAL_ATTRIBUTES];
  const items: Item[] = [...new Set(names)].map((label) => {
    if (BOOLEAN_ATTRIBUTES.has(label)) return { label, kind: CompletionItemKind.Property };
    const enumerated = Object.hasOwn(ATTRIBUTE_VALUES, `${tag}.${label}`);
    return {
      label,
      kind: CompletionItemKind.Property,
      insert: enumerated ? `${label}=` : `${label}="$1"`,
      command: enumerated ? RETRIGGER : undefined,
    };
  });
  for (const label of EVENTS) items.push({ label, kind: CompletionItemKind.Event, insert: `${label}={$1}` });
  for (const { label, snippet } of DIRECTIVES) items.push({ label, kind: CompletionItemKind.Keyword, insert: snippet });
  return items;
}

/** components imported by the file's `<script>` block, by their local names */
function importedComponents(document: TextDocument): string[] {
  const names = new Set<string>();
  for (const m of document.getText().matchAll(/^\s*import\s+(?:type\s+)?([\w$\s,{}*]+?)\s+from\s/gm)) {
    if (/^\s*import\s+type\b/.test(m[0])) continue;
    const named = /\{([^}]*)\}/.exec(m[1])?.[1] ?? '';
    const locals = [
      ...m[1].replace(/\{[^}]*\}/, '').split(','),
      // `type Props` is a type, and `Modal as Dialog` is called Dialog here
      ...named.split(',').filter((specifier) => !/^\s*type\s/.test(specifier)),
    ].map((part) => part.trim().split(/\s+as\s+/).pop()!);
    for (const name of locals) if (/^[A-Z]/.test(name)) names.add(name);
  }
  return [...names];
}

/** `children`, and the snippets of the template, wherever they are declared: generic, or inside a component or an element */
function snippetNames(source: string): string[] {
  const names = new Set(['children']);
  for (const binding of findBindings(parseLenient(source), source)) if (binding.kind === 'snippet') names.add(binding.name);
  // a snippet that is still being written, with no `{` yet, is not in the tree
  for (const m of source.matchAll(/^\s*snippet\s+([\w$]+)\s*[(<]/gm)) names.add(m[1]);
  return [...names];
}
