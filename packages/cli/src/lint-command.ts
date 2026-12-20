import { readdirSync } from 'node:fs';
import { isAbsolute, join, relative, resolve } from 'node:path';
import { angularDialect } from '@braceml/angular';
import { printAstro } from '@braceml/astro';
import { BraceMLError, diagnose, fileKind, findTemplates, formatDiagnostic, printMarkup } from '@braceml/core';
import type { FileKind, LintTarget, MarkdownConverter, ParseOptions, Template } from '@braceml/core';
import { compileHtmlModule } from '@braceml/html';
import { printJsx } from '@braceml/react/compiler';
import { vueDialect } from '@braceml/vue';

/** one problem of `braceml lint --json`; line and column are 1-based */
export interface LintRecord {
  file: string;
  line: number;
  column: number;
  endLine: number;
  endColumn: number;
  severity: 'error' | 'warning';
  message: string;
}

export interface LintCommandOptions {
  /** overrides the target the file name says */
  target?: LintTarget;
  markdown?: MarkdownConverter;
  allowUnknownTags?: ParseOptions['allowUnknownTags'];
}

export const LINT_TARGETS: readonly string[] = ['html', 'svelte', 'react', 'angular', 'vue', 'astro'];

/** the target a file is for, as the language server reads it: .braceml has none of its own, x.component.braceml is angular */
export function fileTarget(file: string, kind: FileKind): LintTarget {
  if (kind === 'jsx') return 'react';
  if (kind === 'braceml') return /\.component\.braceml$/.test(file) ? 'angular' : 'braceml';
  return kind;
}

/** folders `lint` leaves out, as `check` and `copy-jsx` do: dependencies, version control and build output (dot folders too) */
const SKIP = new Set(['node_modules', '.git', 'build', 'dist']);

/** every file under `dir` that can hold BraceML, in name order, skipping node_modules, build output and dot directories */
export function lintableFiles(dir: string): string[] {
  const entries = readdirSync(dir, { withFileTypes: true }).sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
  return entries.flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return SKIP.has(entry.name) || entry.name.startsWith('.') ? [] : lintableFiles(path);
    return fileKind(entry.name) ? [path] : [];
  });
}

/** the name a file goes by in the output: relative to the current folder when under it, with `/`; stdin stays `<stdin>` */
export function displayName(file: string): string {
  if (file === '<stdin>') return file;
  const rel = relative(process.cwd(), resolve(file));
  return (rel && !rel.startsWith('..') && !isAbsolute(rel) ? rel : file).replaceAll('\\', '/');
}

/** 1-based line and column of `offset` in `text` */
function position(text: string, offset: number): { line: number; column: number } {
  let line = 1;
  let last = -1;
  for (let i = text.indexOf('\n'); i !== -1 && i < offset; i = text.indexOf('\n', i + 1)) {
    line++;
    last = i;
  }
  return { line, column: offset - last };
}

/**
 * Every problem of the templates in `text`, with positions in the file, and each one as it prints for a person:
 * the message, `file:line:column` and a code frame. Runs the parser, the target's printer and the lint, and no type checker.
 * `kind` and `target` are those of the file.
 */
export function lintText(text: string, file: string, kind: FileKind, target: LintTarget, options: LintCommandOptions = {}): { records: LintRecord[]; printed: string[] } {
  const input = text.replace(/\r\n/g, '\n');
  file = displayName(file);
  const found: { record: LintRecord; printed: string; start: number; end: number }[] = [];
  const add = (severity: 'error' | 'warning', message: string, start: number, end: number) => {
    const from = position(input, start);
    const to = position(input, end);
    found.push({
      record: { file, ...from, endLine: to.line, endColumn: to.column, severity, message },
      start,
      end,
      printed: (severity === 'warning' ? 'Warning: ' : '') + formatDiagnostic({ message, severity, start, end, ...from }, input, file),
    });
  };
  // findTemplates skips a block with no end tag; strict reading says where it opens (as the language server does)
  try {
    findTemplates(input, kind, { strict: true });
  } catch (err) {
    if (!(err instanceof BraceMLError)) throw err;
    add('error', 'The <template lang="braceml"> block is never closed', err.offset, input.indexOf('>', err.offset) + 1 || err.offset + 9);
  }
  for (const region of findTemplates(input, kind)) {
    if (!region.source.trim()) continue;
    const { source } = region;
    const problems = diagnose(source, {
      filename: file,
      markdown: options.markdown,
      allowUnknownTags: options.allowUnknownTags,
      target,
      print: printer(target, source, options),
    });
    for (const d of problems) add(d.severity, d.message, region.fileOffset(d.start), region.fileOffset(d.end));
  }
  // in the order of the positions, as the file reads, whichever was found first
  found.sort((a, b) => a.start - b.start || a.end - b.end);
  return { records: found.map((d) => d.record), printed: found.map((d) => d.printed) };
}

/**
 * The printer of the target, to find what only it rejects, such as a void element with a body. The language server
 * has the same code, in packages/language-server/src/diagnostics.ts: keep them alike. Differences: this one also
 * takes `-t html` (printed as html, or as a view when it starts with @props); the view is compiled with the same
 * `markdown` and `allowUnknownTags` as the parse before it.
 */
function printer(target: LintTarget, source: string, options: LintCommandOptions): (ast: Template) => unknown {
  return (ast) => {
    if (target === 'react') printJsx(ast, { source });
    else if (target === 'astro') printAstro(ast, { source });
    else if (target === 'vue') printMarkup(ast, { target: vueDialect(ast), source });
    else if (target === 'angular') printMarkup(ast, { target: angularDialect(ast), source });
    else if ((target === 'braceml' || target === 'html') && startsWithProps(ast)) {
      // a component or view for the html target: it declares its names with @props
      // compileHtmlModule types the option as a boolean, but the parser it passes it to takes a list too
      compileHtmlModule(source, { allowUnknownTags: options.allowUnknownTags as boolean | undefined, markdown: options.markdown });
    } else if (target === 'html') {
      printMarkup(ast, { target: 'html', source });
    } else {
      // a .braceml file is checked as svelte, but may also be an html page that starts with a doctype
      const children = target === 'braceml' ? ast.children.filter((n) => n.type !== 'Doctype') : ast.children;
      printMarkup({ ...ast, children }, { target: 'svelte', source });
    }
  };
}

function startsWithProps(ast: Template): boolean {
  const first = ast.children.find((n) => n.type !== 'Comment');
  return first?.type === 'Special' && first.kind === 'props';
}
