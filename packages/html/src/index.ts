import { parse, printMarkup } from '@braceml/core';
import { compileRender } from './render.js';

export interface CompileHtmlOptions {
  filename?: string;
  /** indentation unit, default two spaces */
  indent?: string;
  /** accept any lower-case tag name (default false) */
  allowUnknownTags?: boolean;
}

/**
 * Compiles BraceML to plain HTML. Framework attribute syntax (Vue `@click`,
 * `:prop`, Angular `(click)`, `[prop]`) passes through untouched. Control-flow
 * blocks and `{expression}` values are errors in this target.
 */
export function compileHtml(source: string, options: CompileHtmlOptions = {}): string {
  const ast = parse(source, { filename: options.filename, allowUnknownTags: options.allowUnknownTags });
  return printMarkup(ast, { target: 'html', source, filename: options.filename, indent: options.indent });
}

/** Returns the HTML for `data`; a promise when the template uses `await`. */
export type RenderFunction = (data?: Record<string, unknown>) => string | Promise<string>;

function renderSource(source: string, options: CompileHtmlOptions): string {
  const ast = parse(source, { filename: options.filename, allowUnknownTags: options.allowUnknownTags });
  return compileRender(ast, { source, filename: options.filename, indent: options.indent });
}

/**
 * Compiles BraceML to the source of an ES module whose default export is a
 * render function. Blocks, snippets and `{expression}` values work, and their
 * names are read from the data. The module needs no BraceML runtime.
 */
export function compileHtmlModule(source: string, options: CompileHtmlOptions = {}): string {
  return `${renderSource(source, options)}\n\nexport default render;\n`;
}

/** Like `compileHtmlModule`, but returns the render function itself. */
export function compileHtmlFunction(source: string, options: CompileHtmlOptions = {}): RenderFunction {
  return new Function(`${renderSource(source, options)}\nreturn render;`)() as RenderFunction;
}
