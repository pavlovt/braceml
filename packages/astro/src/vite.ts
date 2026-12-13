import { findTemplates, joinWithMap, parse } from '@braceml/core';
import { classListHooks } from '@braceml/core/node';
import type { MappedPiece, MarkdownConverter } from '@braceml/core';
import { printAstro } from './index.js';

export interface BraceMLAstroOptions {
  /** write the classes the templates use to `.braceml/classes.txt` (or this path), for Tailwind's `@source` */
  classes?: boolean | string;
  /** value of the `lang` attribute to look for, default `braceml` */
  lang?: string;
  indent?: string;
  allowUnknownTags?: boolean;
  /** reads `md` texts as full Markdown: `markdown()` from `@braceml/markdown` */
  markdown?: MarkdownConverter;
}

/**
 * Replaces `<template lang="braceml">…</template>` in an .astro file with Astro markup, or
 * returns null if there is none. The frontmatter and everything else stay as they are, and
 * the source map points each line of the markup at its BraceML source.
 */
export function transformAstro(code: string, filename: string, options: BraceMLAstroOptions = {}) {
  const lang = options.lang ?? 'braceml';
  if (!code.includes('<template')) return null;
  const pieces: MappedPiece[] = [];
  let last = 0;
  for (const t of findTemplates(code, 'astro', { lang, strict: true, filename })) {
    // keep offsets, and so line numbers in error messages, pointing at the .astro file
    const padded = code.slice(0, t.start).replace(/[^\n]/g, ' ') + t.source;
    const ast = parse(padded, { filename, allowUnknownTags: options.allowUnknownTags, markdown: options.markdown });
    const { code: markup, offsets, segments } = printAstro(ast, { source: padded, filename, indent: options.indent, track: true });
    pieces.push({ start: last, end: t.open }, { code: markup.trimEnd(), offsets, segments });
    last = t.close;
  }
  if (last === 0) return null;
  pieces.push({ start: last, end: code.length });
  return joinWithMap(code, pieces, filename);
}

/**
 * Vite plugin for .astro files. It runs before Astro's compiler, which sees plain markup.
 * The integration from `@braceml/astro` adds it; add it to `vite.plugins` yourself only
 * without the integration.
 */
export function braceml(options: BraceMLAstroOptions = {}) {
  return {
    name: 'braceml-astro',
    ...classListHooks(options.classes),
    enforce: 'pre' as const,
    transform: {
      // Astro compiles .astro files in its own `pre` transform, which comes first among plugins
      // with the same enforce; a hook ordered `pre` runs before it either way
      order: 'pre' as const,
      handler(code: string, id: string) {
        const filename = id.split('?')[0];
        // the whole .astro file, with or without a query; Astro's own sub-requests
        // (?astro&type=style…) come from its compiled output, not from this source
        if (!filename.endsWith('.astro') || /[?&]astro(&|=|$)/.test(id) || /[\\/]node_modules[\\/]/.test(filename)) return null;
        const result = transformAstro(code, filename, options);
        return result && { code: result.code, map: result.map };
      },
    },
  };
}
