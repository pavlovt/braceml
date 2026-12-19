import { formatDiagnostic, lint, parseAll } from '@braceml/core';
import type { MarkdownConverter } from '@braceml/core';
import { printJsx } from './print.js';
import type { JsxOutput, JsxPrinterOptions } from './print.js';

export type { JsxOutput };
export type { JsxPrinterOptions } from './print.js';
/** for targets that print JSX-like markup, such as astro */
export { camelCase, interpolate, isDeclaration, JsxPrinter, keepsLineBreaks, printJsx } from './print.js';
export { quoteAttr, singleQuote } from '@braceml/core';

export interface CompileReactOptions {
  filename?: string;
  /** indentation unit, default two spaces */
  indent?: string;
  /** accept any lower-case tag name (default false) */
  allowUnknownTags?: boolean;
  /** reads `md` texts as full Markdown: `markdown()` from `@braceml/markdown` */
  markdown?: MarkdownConverter;
  /**
   * compile `await` to React 19's `<Suspense>` and `use()`, for promises a framework or a
   * cache keeps between renders. A `catch` branch is then an error (default false).
   */
  suspense?: boolean;
  /** called with each warning about a template that compiles but may not do what it says: `lint` from `@braceml/core` */
  warn?: (message: string) => void;
}

/** Compiles BraceML to one JSX expression, and reports the helpers it needs. */
export function compileJsx(
  source: string,
  options: CompileReactOptions & { names?: JsxPrinterOptions['names']; track?: boolean } = {},
): JsxOutput {
  const ast = parseAll(source, { filename: options.filename, allowUnknownTags: options.allowUnknownTags, markdown: options.markdown });
  const { filename, indent, names, track, suspense } = options;
  const output = printJsx(ast, { source, filename, indent, names, track, suspense });
  // only a template that compiles is linted, as the editor does
  if (options.warn) for (const w of lint(ast, source, { target: 'react' })) options.warn(formatDiagnostic(w, source, filename));
  return output;
}

/**
 * Compiles BraceML to JSX, with an import for each helper the output uses. The
 * expressions refer to the variables of the code you paste it into.
 */
export function compileReact(source: string, options: CompileReactOptions = {}): string {
  const { code, uses } = compileJsx(source, options);
  const imports: string[] = [];
  const react = [uses.Fragment && 'Fragment', uses.Suspense && 'Suspense'].filter(Boolean);
  if (react.length) imports.push(`import { ${react.join(', ')} } from 'react';`);
  if (uses.Suspense) imports.push("import { Resolve } from '@braceml/react/use';");
  const runtime = [uses.Await && 'Await', uses.cx && 'cx'].filter(Boolean);
  if (runtime.length) imports.push(`import { ${runtime.join(', ')} } from '@braceml/react';`);
  return imports.length ? `${imports.join('\n')}\n\n${code}` : code;
}
