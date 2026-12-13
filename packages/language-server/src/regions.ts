import { findTemplates } from '@braceml/core';
import type { FileKind, TemplateRegion } from '@braceml/core';
import type { TextDocument } from 'vscode-languageserver-textdocument';

/** A stretch of a document that holds BraceML source. */
export interface Region extends TemplateRegion {
  /** the target its code compiles for; a .braceml file may be for svelte or for html, and x.component.braceml is for angular */
  target: 'svelte' | 'vue' | 'react' | 'astro' | 'angular' | 'braceml';
}

export function documentKind(document: TextDocument): FileKind {
  if (document.languageId === 'svelte') return 'svelte';
  if (document.languageId === 'vue') return 'vue';
  if (document.languageId === 'astro') return 'astro';
  if (document.languageId === 'javascriptreact' || document.languageId === 'typescriptreact') return 'jsx';
  return 'braceml';
}

/** .braceml files are one region; other files have one per template. */
export function findRegions(document: TextDocument): Region[] {
  const kind = documentKind(document);
  const target =
    kind === 'jsx'
      ? 'react'
      : kind === 'braceml' && /\.component\.braceml$/.test(document.uri.split(/[?#]/)[0])
        ? 'angular'
        : kind === 'vue' || kind === 'astro' || kind === 'braceml'
          ? kind
          : 'svelte';
  return findTemplates(document.getText(), kind).map((region) => ({ ...region, target }));
}

export function regionAt(document: TextDocument, offset: number): Region | undefined {
  return findRegions(document).find((r) => offset >= r.start && offset <= r.end);
}
