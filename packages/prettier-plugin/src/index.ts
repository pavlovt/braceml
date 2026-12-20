import { findTemplates, format, formatTemplates } from '@braceml/core';
import type { FileKind, FormatOptions } from '@braceml/core';
import { dirname } from 'node:path';
import { doc, resolveConfigFile } from 'prettier';
import type { AstPath, Options, Parser, ParserOptions, Plugin, Printer, SupportLanguage } from 'prettier';
import { parsers as babelParsers } from 'prettier/plugins/babel';
import { parsers as typescriptParsers } from 'prettier/plugins/typescript';

interface Root {
  type: 'root';
  source: string;
  options: FormatOptions;
}

type AnyParser = Parser<any>;
type AnyPrinter = Printer<any>;
type PluginModule = { parsers?: Record<string, AnyParser>; printers?: Record<string, AnyPrinter> };

/** an optional plugin, or null when it isn't installed */
async function load(name: string): Promise<PluginModule | null> {
  try {
    const module = await import(name);
    return (module.default && typeof module.default === 'object' ? module.default : module) as PluginModule;
  } catch {
    return null;
  }
}

const svelte = await load('prettier-plugin-svelte');
const astro = await load('prettier-plugin-astro');

const TAILWIND = 'prettier-plugin-tailwindcss';
let tailwind: Promise<PluginModule | null> | undefined;

/** whether the Tailwind plugin is in the Prettier config, as a name, path or plugin object */
function tailwindEnabled(options: Options): boolean {
  return (options.plugins ?? []).some((plugin) => {
    const name = typeof plugin === 'string' ? plugin : plugin instanceof URL ? plugin.pathname : (plugin as { name?: string }).name;
    return typeof name === 'string' && name.replace(/\\/g, '/').includes(TAILWIND);
  });
}

/**
 * The parser this plugin wraps. When the Tailwind plugin is enabled, its parser, which wraps
 * the same one, so both plugins run whichever of them is listed last.
 */
async function original(name: string, fallback: AnyParser, options: Options): Promise<AnyParser> {
  if (!tailwindEnabled(options)) return fallback;
  tailwind ??= load(TAILWIND);
  const module = await tailwind;
  // its parsers and printers are async functions that create them on first use
  const resolve = async <T>(value: T | (() => Promise<T>) | undefined) =>
    typeof value === 'function' ? await (value as () => Promise<T>)() : value;
  // parsing comes before printing, which is synchronous, so the printers are resolved here
  for (const astFormat of ['svelte-ast', 'astro']) {
    const printer = await resolve<AnyPrinter>(module?.printers?.[astFormat]);
    if (printer) (tailwindPrinters ??= {})[astFormat] = printer;
  }
  return (await resolve<AnyParser>(module?.parsers?.[name])) ?? fallback;
}

const indentOf = (options: Options): string => (options.useTabs ? '\t' : ' '.repeat(options.tabWidth ?? 2));

interface Sorter {
  sortClassAttributes(lists: string[]): string[];
}
const sorters = new Map<string, Promise<Sorter | null>>();

/**
 * Tailwind's class sorter, when the Tailwind plugin is enabled. Like that plugin, it reads the
 * `tailwindStylesheet` (v4) or `tailwindConfig` (v3) option relative to the Prettier config file.
 */
async function sorterFor(options: Options): Promise<Sorter | null> {
  if (!tailwindEnabled(options)) return null;
  const configFile = options.filepath ? await resolveConfigFile(options.filepath) : null;
  const settings = {
    base: configFile ? dirname(configFile) : process.cwd(),
    filepath: options.filepath,
    stylesheetPath: options.tailwindStylesheet as string | undefined,
    configPath: options.tailwindConfig as string | undefined,
    // sorting only reorders: the formatter checks that every class is still there
    preserveDuplicates: true,
  };
  const key = JSON.stringify({ ...settings, filepath: settings.filepath && dirname(settings.filepath) });
  if (!sorters.has(key)) {
    const created = import(`${TAILWIND}/sorter`)
      .then((module: { createSorter(opts: object): Promise<Sorter> }) => module.createSorter(settings))
      // Tailwind is not installed, or its stylesheet or config can't be read: format without sorting. Only a
      // sorter is kept, so a later format, after the file is fixed, tries again.
      .catch(() => {
        sorters.delete(key);
        return null;
      });
    sorters.set(key, created);
  }
  return sorters.get(key)!;
}

async function formatOptions(options: Options): Promise<FormatOptions> {
  const sorter = await sorterFor(options);
  return {
    indent: indentOf(options),
    printWidth: options.printWidth,
    filename: options.filepath,
    ...(sorter ? { sortClasses: (lists: string[]) => sorter.sortClassAttributes(lists) } : {}),
  };
}

export const languages: SupportLanguage[] = [
  { name: 'BraceML', parsers: ['braceml'], extensions: ['.braceml'], vscodeLanguageIds: ['braceml'] },
];

const bracemlParser: Parser<Root> = {
  astFormat: 'braceml',
  // async, so the Tailwind sorter can be loaded before the synchronous printer runs
  parse: async (source, options) => ({ type: 'root', source, options: await formatOptions(options) }),
  locStart: () => 0,
  locEnd: (root) => root.source.length,
};

/**
 * `babel`, `babel-ts` and `typescript`: Prettier keeps template literals as they are, so the
 * `` braceml`…` `` templates are formatted before the file is parsed.
 */
function scriptParser(name: string, base: AnyParser): AnyParser {
  return {
    ...base,
    async preprocess(text, options) {
      const parser = await original(name, base, options);
      const formatted = formatTemplates(text, 'jsx', await formatOptions(options));
      return parser.preprocess ? parser.preprocess(formatted, options) : formatted;
    },
    async parse(text, options) {
      return (await original(name, base, options)).parse(text, options);
    },
  };
}

const BRACEML_TEMPLATE = /^<template\b[^>]*\blang=["']braceml["']/;

interface WithTemplates {
  /** the formatted BraceML of each template, in order */
  __bracemlTemplates?: string[];
}

/**
 * `svelte` and `astro`: their parsers read the template as markup and fail on BraceML. The
 * templates are formatted and emptied before the file is parsed, and the printer puts the
 * formatted BraceML back.
 */
function markupParser(name: string, kind: FileKind, base: AnyParser): AnyParser {
  return {
    ...base,
    async preprocess(text, options) {
      const parser = await original(name, base, options);
      const formatted = formatTemplates(text, kind, await formatOptions(options));
      const found = findTemplates(formatted, kind);
      let emptied = '';
      let last = 0;
      for (const t of found) {
        emptied += formatted.slice(last, t.start);
        last = t.end;
      }
      emptied += formatted.slice(last);
      (options as WithTemplates).__bracemlTemplates = found.map((t) => t.source);
      return parser.preprocess ? parser.preprocess(emptied, options) : emptied;
    },
    async parse(text, options) {
      return (await original(name, base, options)).parse(text, options);
    },
  };
}

/** The printer for `astFormat`, printing emptied BraceML templates with their formatted text. */
function markupPrinter(astFormat: string, kind: FileKind, base: AnyPrinter): AnyPrinter {
  return {
    ...base,
    print(path: AstPath, options: ParserOptions, print, args) {
      const printer = currentPrinter(astFormat, base, options);
      const node = path.node;
      const start = isTemplate(node) ? options.locStart(node) : NaN;
      const text = Number.isFinite(start) ? options.originalText.slice(start, options.locEnd(node)) : '';
      if (!BRACEML_TEMPLATE.test(text)) return printer.print(path, options, print, args);

      // the nth template in the file
      const index = findTemplates(options.originalText, kind).findIndex((t) => t.open === start);
      const body = (options as WithTemplates).__bracemlTemplates?.[index];
      if (body === undefined) return text;
      const open = text.slice(0, text.indexOf('>') + 1);
      const { join, literalline } = doc.builders;
      // the formatter has indented every line, so literal lines keep its indentation
      return [open, join(literalline, body.split('\n')), '</template>'];
    },
    embed(path, embedOptions) {
      // Prettier passes the parser options here too
      const options = embedOptions as ParserOptions;
      const node = path.node;
      const start = isTemplate(node) ? options.locStart(node) : NaN;
      if (Number.isFinite(start) && BRACEML_TEMPLATE.test(options.originalText.slice(start, options.locEnd(node)))) return null;
      return currentPrinter(astFormat, base, options).embed?.(path, options) ?? null;
    },
  };
}

/**
 * A `<template>` element: `{ name }` in the Svelte AST, a JSX element in prettier-plugin-astro's.
 * The node's text isn't enough, since the file's root starts with the template too.
 */
function isTemplate(node: unknown): boolean {
  if (!node || typeof node !== 'object') return false;
  const { name, openingElement } = node as { name?: unknown; openingElement?: { name?: { name?: unknown } } };
  return name === 'template' || openingElement?.name?.name === 'template';
}

let tailwindPrinters: Record<string, AnyPrinter> | undefined;

/** The Tailwind plugin wraps the Svelte printer too; use its printer when it's enabled. */
function currentPrinter(astFormat: string, base: AnyPrinter, options: Options): AnyPrinter {
  if (!tailwindEnabled(options)) return base;
  return tailwindPrinters?.[astFormat] ?? base;
}

export const parsers: Record<string, AnyParser> = {
  braceml: bracemlParser,
  babel: scriptParser('babel', babelParsers.babel),
  'babel-ts': scriptParser('babel-ts', babelParsers['babel-ts']),
  typescript: scriptParser('typescript', typescriptParsers.typescript),
};
export const printers: Record<string, AnyPrinter> = {
  braceml: {
    print(path, options) {
      // Prettier's Vue printer doesn't indent the block, so indent it here, as `braceml fmt` does
      const embedded = options.parentParser === 'vue';
      const root = path.node as Root;
      const output = format(root.source, {
        ...root.options,
        ...(embedded ? { baseIndent: indentOf(options) } : {}),
      });
      const { join, literalline } = doc.builders;
      // literal lines: the formatter has already indented everything
      return join(literalline, output.split('\n'));
    },
  },
};

if (svelte?.parsers?.svelte && svelte.printers?.['svelte-ast']) {
  parsers.svelte = markupParser('svelte', 'svelte', svelte.parsers.svelte);
  printers['svelte-ast'] = markupPrinter('svelte-ast', 'svelte', svelte.printers['svelte-ast']);
}
if (astro?.parsers?.astro && astro.printers?.astro) {
  parsers.astro = markupParser('astro', 'astro', astro.parsers.astro);
  printers.astro = markupPrinter('astro', 'astro', astro.printers.astro);
}

const plugin: Plugin = { languages, parsers, printers };
export default plugin;
