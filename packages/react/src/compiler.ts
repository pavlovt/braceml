import { parse } from '@braceml/core';
import type { MarkdownConverter } from '@braceml/core';
import { printJsx } from './print.js';
import type { JsxOutput } from './print.js';

export type { JsxOutput };
export type { JsxPrinterOptions } from './print.js';
/** for targets that print JSX-like markup, such as astro */
export { camelCase, interpolate, isDeclaration, JsxPrinter, keepsLineBreaks, printJsx, quoteAttr, singleQuote } from './print.js';

export interface CompileReactOptions {
  filename?: string;
  /** indentation unit, default two spaces */
  indent?: string;
  /** accept any lower-case tag name (default false) */
  allowUnknownTags?: boolean;
  /** reads `md` texts as full Markdown: `markdown()` from `@braceml/markdown` */
  markdown?: MarkdownConverter;
}

/** Compiles BraceML to one JSX expression, and reports the helpers it needs. */
export function compileJsx(
  source: string,
  options: CompileReactOptions & { names?: { Fragment?: string; Await?: string; cx?: string }; track?: boolean } = {},
): JsxOutput {
  const ast = parse(source, { filename: options.filename, allowUnknownTags: options.allowUnknownTags, markdown: options.markdown });
  return printJsx(ast, { source, filename: options.filename, indent: options.indent, names: options.names, track: options.track });
}

/**
 * Compiles BraceML to JSX, with an import for each helper the output uses. The
 * expressions refer to the variables of the code you paste it into.
 */
export function compileReact(source: string, options: CompileReactOptions = {}): string {
  const { code, uses } = compileJsx(source, options);
  const imports: string[] = [];
  if (uses.Fragment) imports.push("import { Fragment } from 'react';");
  const runtime = [uses.Await && 'Await', uses.cx && 'cx'].filter(Boolean);
  if (runtime.length) imports.push(`import { ${runtime.join(', ')} } from '@braceml/react';`);
  return imports.length ? `${imports.join('\n')}\n\n${code}` : code;
}
