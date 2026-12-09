import { format } from './format.js';
import type { FormatOptions } from './format.js';

export type FileKind = 'braceml' | 'svelte' | 'vue' | 'astro' | 'jsx';

/** BraceML source inside a file. */
export interface TemplateRegion {
  /** offset of the first BraceML character */
  start: number;
  /** offset after the last character, in the file */
  end: number;
  /** In a .jsx or .tsx file, a backtick, a backslash and `${` are escaped in the file and not here. */
  source: string;
}

/** `<template lang="braceml">` in a .svelte, .vue or .astro file */
const SVELTE_TEMPLATE = /<template\b[^>]*\blang=["']braceml["'][^>]*>([\s\S]*?)<\/template>/g;
const JSX_TEMPLATE = /\bbraceml\s*`/g;

/** The kind of file a name refers to, or null if it can't hold BraceML. */
export function fileKind(filename: string): FileKind | null {
  if (filename.endsWith('.braceml')) return 'braceml';
  if (filename.endsWith('.svelte')) return 'svelte';
  if (filename.endsWith('.vue')) return 'vue';
  if (filename.endsWith('.astro')) return 'astro';
  if (/\.[jt]sx$/.test(filename)) return 'jsx';
  return null;
}

/** .braceml files are one region; other files have one per template. */
export function findTemplates(text: string, kind: FileKind): TemplateRegion[] {
  if (kind === 'braceml') return [{ start: 0, end: text.length, source: text }];
  if (kind === 'svelte' || kind === 'vue' || kind === 'astro') {
    return [...text.matchAll(SVELTE_TEMPLATE)].map((m) => ({
      start: m.index + m[0].indexOf('>') + 1,
      end: m.index + m[0].lastIndexOf('</template>'),
      source: m[1],
    }));
  }
  if (!text.includes('@braceml/react')) return [];

  const regions: TemplateRegion[] = [];
  for (const match of text.matchAll(JSX_TEMPLATE)) {
    const line = text.slice(text.lastIndexOf('\n', match.index) + 1, match.index);
    if (line.includes('//')) continue;
    const start = match.index + match[0].length;
    let end = start;
    while (end < text.length && text[end] !== '`') end += text[end] === '\\' ? 2 : 1;
    regions.push({ start, end, source: text.slice(start, end).replace(/\\([`$\\])/g, '$1') });
  }
  return regions;
}

/** Formats the templates in a file, and leaves everything else alone. */
export function formatTemplates(text: string, kind: FileKind, options: FormatOptions = {}): string {
  const crlf = text.includes('\r\n');
  const input = crlf ? text.replace(/\r\n/g, '\n') : text;
  if (kind === 'braceml') {
    const output = format(input, options);
    return crlf ? output.replace(/\n/g, '\r\n') : output;
  }

  let output = '';
  let last = 0;
  for (const { start, end, source } of findTemplates(input, kind)) {
    if (!source.trim()) continue;
    // the line as it is written out, where an earlier template on it has been indented already
    const before = output + input.slice(last, start);
    const outer = /^[ \t]*/.exec(before.slice(before.lastIndexOf('\n') + 1))![0];
    const unit = options.indent ?? '  ';
    // padding keeps error positions pointing at the file
    const padded = input.slice(0, start).replace(/[^\n]/g, ' ') + source;
    const formatted = format(padded, { ...options, baseIndent: outer + unit });
    // a template literal needs these escaped again
    const body = kind === 'jsx' ? formatted.replace(/[`\\]|\$\{/g, (m) => `\\${m}`) : formatted;
    output += `${input.slice(last, start)}\n${body}${outer}`;
    last = end;
  }
  output += input.slice(last);
  return crlf ? output.replace(/\n/g, '\r\n') : output;
}
