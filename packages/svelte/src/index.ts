import { joinWithMap, parse, printMarkup, printMarkupTracked } from '@braceml/core';
import type { MappedPiece, MarkdownConverter, Segment, SourceMap } from '@braceml/core';

export interface CompileSvelteOptions {
  filename?: string;
  /** indentation unit, default two spaces */
  indent?: string;
  /** accept any lower-case tag name (default false) */
  allowUnknownTags?: boolean;
  /** reads `md` texts as full Markdown: `markdown()` from `@braceml/markdown` */
  markdown?: MarkdownConverter;
}

/** Compiles BraceML template source to Svelte 5 markup. */
export function compileSvelte(source: string, options: CompileSvelteOptions = {}): string {
  const ast = parse(source, { filename: options.filename, allowUnknownTags: options.allowUnknownTags, markdown: options.markdown });
  return printMarkup(ast, { target: 'svelte', source, filename: options.filename, indent: options.indent });
}

export interface BraceMLPreprocessorOptions {
  /** value of the `lang` attribute to look for, default `braceml` */
  lang?: string;
  indent?: string;
  allowUnknownTags?: boolean;
  /** reads `md` texts as full Markdown: `markdown()` from `@braceml/markdown` */
  markdown?: MarkdownConverter;
}

interface MarkupInput {
  content: string;
  filename?: string;
}

/**
 * Svelte preprocessor. Replaces `<template lang="braceml">…</template>` in a
 * .svelte file with compiled Svelte markup. `<script>` and `<style>` are left
 * untouched, so `lang="ts"` / `lang="scss"` keep working.
 *
 * ```js
 * // svelte.config.js
 * import { braceml } from '@braceml/svelte';
 * export default { preprocess: [braceml()] };
 *
 * // SvelteKit 3, in vite.config.js
 * export default defineConfig({ plugins: [sveltekit({ preprocess: [braceml()] })] });
 * ```
 */
export function braceml(options: BraceMLPreprocessorOptions = {}) {
  return {
    name: 'braceml',
    markup({ content, filename }: MarkupInput) {
      const result = compileSvelteFile(content, { ...options, filename });
      return result ? { code: result.code, map: result.map } : undefined;
    },
  };
}

/**
 * Compiles the `<template lang="braceml">` blocks of a .svelte file, keeping the rest of
 * the file. Returns null when the file has none. `segments` maps each position of the
 * result back to the file, with `originalOffset` from `@braceml/core`.
 */
export function compileSvelteFile(
  content: string,
  options: BraceMLPreprocessorOptions & { filename?: string } = {},
): { code: string; map: SourceMap; segments: Segment[][] } | null {
  if (!content.includes('<template')) return null;
  const { filename } = options;
  const lang = options.lang ?? 'braceml';
  const pattern = new RegExp(
    `<template\\b[^>]*\\blang=["']${escapeRegExp(lang)}["'][^>]*>([\\s\\S]*?)<\\/template>`,
    'g',
  );
  const pieces: MappedPiece[] = [];
  let last = 0;
  for (const match of content.matchAll(pattern)) {
    const innerStart = match.index + match[0].indexOf('>') + 1;
    // keep offsets, and so line numbers in error messages, pointing at the .svelte file
    const padded = content.slice(0, innerStart).replace(/[^\n]/g, ' ') + match[1];
    const ast = parse(padded, { filename, allowUnknownTags: options.allowUnknownTags, markdown: options.markdown });
    const { code, offsets, segments } = printMarkupTracked(ast, { target: 'svelte', source: padded, filename, indent: options.indent });
    // the first line starts at column 0, so trimming only the end keeps the columns of the segments
    pieces.push({ start: last, end: match.index }, { code: code.trimEnd(), offsets, segments });
    last = match.index + match[0].length;
  }
  if (last === 0) return null;
  pieces.push({ start: last, end: content.length });
  return joinWithMap(content, pieces, filename);
}

function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}
