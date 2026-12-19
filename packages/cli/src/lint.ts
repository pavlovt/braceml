import { BraceMLError, findTemplates, formatDiagnostic, lint, MAX_ERRORS, parse } from '@braceml/core';
import type { FileKind, LintTarget, MarkdownConverter, ParseOptions } from '@braceml/core';

/**
 * Passes `warn` the warnings about `source`, a template that compiled, each with its file, line, column and code
 * frame. A template that doesn't parse has no warnings: its error is reported elsewhere.
 */
export function lintSource(
  source: string,
  filename: string,
  target: LintTarget,
  options: { markdown?: MarkdownConverter; allowUnknownTags?: ParseOptions['allowUnknownTags'] },
  warn: (message: string) => void,
): void {
  try {
    const ast = parse(source, { filename, markdown: options.markdown, allowUnknownTags: options.allowUnknownTags });
    for (const w of lint(ast, source, { target })) warn(formatDiagnostic(w, source, filename));
  } catch (err) {
    if (!(err instanceof BraceMLError)) throw err;
  }
}

/** every error the parser finds in `source`: the ones it recovers from, then the one that ends the file */
export function parseErrors(
  source: string,
  filename: string,
  options: { markdown?: MarkdownConverter; allowUnknownTags?: ParseOptions['allowUnknownTags'] } = {},
): BraceMLError[] {
  const errors: BraceMLError[] = [];
  try {
    parse(source, { filename, markdown: options.markdown, allowUnknownTags: options.allowUnknownTags, errors });
  } catch (err) {
    if (!(err instanceof BraceMLError)) throw err;
    errors.push(err);
  }
  return errors;
}

/** the messages of `errors`, each with its code frame, 20 at most and then a count of the rest */
export function formatErrors(errors: BraceMLError[]): string {
  const shown = errors.slice(0, MAX_ERRORS).map((e) => e.message);
  const more = errors.length - shown.length;
  if (more > 0) shown.push(`${more} more error${more === 1 ? '' : 's'}`);
  return shown.join('\n\n');
}

/** every error of the templates in a file that `formatTemplates` rejected; none for a .jsx or .tsx file */
export function templateErrors(text: string, kind: FileKind, filename: string): BraceMLError[] {
  if (kind === 'jsx') return [];
  const input = text.replace(/\r\n/g, '\n');
  return findTemplates(input, kind).flatMap((t) => {
    if (!t.source.trim()) return [];
    // padding keeps error positions pointing at the file
    return parseErrors(input.slice(0, t.start).replace(/[^\n]/g, ' ') + t.source, filename, { allowUnknownTags: true });
  });
}
