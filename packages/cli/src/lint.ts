import { BraceMLError, formatDiagnostic, lint, parse } from '@braceml/core';
import type { LintTarget, MarkdownConverter, ParseOptions } from '@braceml/core';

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
