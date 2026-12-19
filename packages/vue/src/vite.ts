import { findTemplates, formatDiagnostic, joinWithMap, lint, parseAll, printMarkupTracked } from '@braceml/core';
import { classListHooks } from '@braceml/core/node';
import type { MappedPiece, MarkdownConverter } from '@braceml/core';
import { vueDialect } from './index.js';

export interface BraceMLPluginOptions {
  /** write the classes the templates use to `.braceml/classes.txt` (or this path), for Tailwind's `@source` */
  classes?: boolean | string;
  /** value of the `lang` attribute to look for, default `braceml` */
  lang?: string;
  indent?: string;
  allowUnknownTags?: boolean;
  /** reads `md` texts as full Markdown: `markdown()` from `@braceml/markdown` */
  markdown?: MarkdownConverter;
  /** called with each warning about a template that compiles but may not do what it says; the plugin passes them to Vite */
  warn?: (message: string) => void;
}

/**
 * Replaces `<template lang="braceml">…</template>` in a .vue file with a plain
 * `<template>` holding Vue markup, or returns null if there is none. `segments` maps
 * each position of the result back to the file, with `originalOffset` from `@braceml/core`.
 */
export function transformVue(code: string, filename: string, options: BraceMLPluginOptions = {}) {
  const lang = options.lang ?? 'braceml';
  if (!code.includes('<template')) return null;

  const pieces: MappedPiece[] = [];
  let last = 0;
  for (const t of findTemplates(code, 'vue', { lang, strict: true, filename })) {
    // keep offsets, and so line numbers in error messages, pointing at the .vue file
    const padded = code.slice(0, t.start).replace(/[^\n]/g, ' ') + t.source;
    const ast = parseAll(padded, { filename, allowUnknownTags: options.allowUnknownTags, markdown: options.markdown });
    const { code: markup, offsets, segments } = printMarkupTracked(ast, {
      target: vueDialect(ast),
      source: padded,
      filename,
      indent: options.indent,
    });
    // only a template that compiles is linted, as the editor does
    if (options.warn) for (const w of lint(ast, padded, { target: 'vue' })) options.warn(formatDiagnostic(w, padded, filename));
    const attrs = t.attributes.replace(/\s+/g, ' ').trimEnd();
    pieces.push(
      { start: last, end: t.open },
      { code: `<template${attrs}>\n`, offsets: [null] },
      { code: markup, offsets, segments },
      { code: '</template>', offsets: [null] },
    );
    last = t.close;
  }
  if (last === 0) return null;
  pieces.push({ start: last, end: code.length });
  return joinWithMap(code, pieces, filename);
}

/**
 * Vite plugin. Compiles `<template lang="braceml">` in .vue files. Put it
 * before the Vue plugin.
 *
 * ```js
 * // vite.config.js
 * import vue from '@vitejs/plugin-vue';
 * import { braceml } from '@braceml/vue/vite';
 * export default { plugins: [braceml(), vue()] };
 * ```
 */
export function braceml(options: BraceMLPluginOptions = {}) {
  return {
    name: 'braceml-vue',
    ...classListHooks(options.classes),
    enforce: 'pre' as const,
    transform(code: string, id: string) {
      const self = this as unknown as { warn?(message: string): void };
      const filename = id.split('?')[0];
      // only the whole .vue file; Vue's own sub-requests (?vue&type=…) come after this one
      if (!filename.endsWith('.vue') || id.includes('?') || /[\\/]node_modules[\\/]/.test(filename)) return null;
      const result = transformVue(code, filename, { warn: (message) => (self.warn ? self.warn(message) : console.warn(message)), ...options });
      return result && { code: result.code, map: result.map };
    },
    // the Vue plugin re-reads a changed file for hot updates, so it must see compiled markup too
    handleHotUpdate(ctx: { file: string; read: () => string | Promise<string> }) {
      if (!ctx.file.endsWith('.vue')) return;
      const read = ctx.read;
      ctx.read = async () => {
        const code = await read();
        // the transform hook warned about this file already
        return transformVue(code, ctx.file, { ...options, warn: undefined })?.code ?? code;
      };
    },
  };
}
