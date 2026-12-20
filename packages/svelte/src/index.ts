import { findTemplates, formatDiagnostic, joinWithMap, lint, parse, parseAll, printMarkup, printMarkupTracked } from '@braceml/core';
import type { Diagnostic, MappedPiece, MarkdownConverter, Segment, SourceMap } from '@braceml/core';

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
  /** called with each warning about a template that compiles but may not do what it says: `lint` from `@braceml/core` */
  warn?: (message: string) => void;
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
      // a preprocessor has no way to warn but the console
      const result = compileSvelteFile(content, { warn: (message) => console.warn(`[braceml] ${message}`), ...options, filename });
      return result ? { code: result.code, map: result.map } : undefined;
    },
  };
}

/**
 * Compiles the `<template lang="braceml">` blocks of a .svelte file, keeping the rest of
 * the file. Returns null when the file has none. `segments` maps each position of the
 * result back to the file, with `originalOffset` from `@braceml/core`. `warnings` are what
 * `lint` finds in the templates, with positions in the file.
 */
export function compileSvelteFile(
  content: string,
  options: BraceMLPreprocessorOptions & { filename?: string } = {},
): { code: string; map: SourceMap; segments: Segment[][]; warnings: Diagnostic[] } | null {
  if (!content.includes('<template')) return null;
  const { filename } = options;
  const lang = options.lang ?? 'braceml';
  const pieces: MappedPiece[] = [];
  const warnings: Diagnostic[] = [];
  let last = 0;
  for (const t of findTemplates(content, 'svelte', { lang, strict: true, filename })) {
    // keep offsets, and so line numbers in error messages, pointing at the .svelte file
    const padded = content.slice(0, t.start).replace(/[^\n]/g, ' ') + t.source;
    const ast = parseAll(padded, { filename, allowUnknownTags: options.allowUnknownTags, markdown: options.markdown });
    const { code, offsets, segments } = printMarkupTracked(ast, { target: 'svelte', source: padded, filename, indent: options.indent });
    // only a template that compiles is linted, as the editor does; the padding keeps the positions those of the file
    for (const w of lint(ast, padded, { target: 'svelte' })) {
      warnings.push(w);
      options.warn?.(formatDiagnostic(w, padded, filename));
    }
    // the printer ends its markup with a newline, and the template's own end is not part of the page; a space the markup
    // ends with is (`'Hello '` before a `<strong>`), so only that newline goes. The first line starts at column 0, so
    // cutting the end keeps the columns of the segments
    pieces.push({ start: last, end: t.open }, { code: code.endsWith('\n') ? code.slice(0, -1) : code, offsets, segments });
    last = t.close;
  }
  if (last === 0) return null;
  pieces.push({ start: last, end: content.length });
  return { ...joinWithMap(content, pieces, filename), warnings };
}
