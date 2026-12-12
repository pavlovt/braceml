/**
 * What the preview panel needs that doesn't use the VS Code API, so it can be tested on
 * its own.
 */

const escapeHtml = (text: string) => text.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);

/** The webview's page: the preview server in a frame, under a note for a component file. */
export function panelHtml(url: string, file: string): string {
  const note = file.endsWith('.braceml') ? '' : '<p>Preview of the markup only: the component\'s script does not run.</p>';
  return `<!DOCTYPE html>
<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; frame-src ${escapeHtml(new URL(url).origin)}; style-src 'unsafe-inline'">
<style>
  html, body { height: 100%; }
  body { display: flex; flex-direction: column; margin: 0; padding: 0; }
  p { margin: 0; padding: 4px 8px; }
  iframe { flex: 1; border: 0; background: white; }
</style>
${note}
<iframe src="${escapeHtml(url)}"></iframe>
`;
}

/** The page of a preview that was stopped, with the reason. */
export function stoppedHtml(reason: string): string {
  return `<!DOCTYPE html>
<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'">
<style>body { font-family: sans-serif; padding: 12px; }</style>
<p><strong>The preview was stopped.</strong></p>
<p>${escapeHtml(reason)}</p>
`;
}

/** The text of every document with unsaved changes, by path, as the preview process needs it. */
export function unsavedTexts(
  documents: readonly { uri: { scheme: string; fsPath: string }; isDirty: boolean; getText(): string }[],
): Record<string, string> {
  return Object.fromEntries(documents.filter((d) => d.uri.scheme === 'file' && d.isDirty).map((d) => [d.uri.fsPath, d.getText().replace(/\r\n/g, '\n')]));
}

/** The text of the open document at `path`, if it has changes that aren't saved. */
export function unsavedText(
  documents: readonly { uri: { scheme: string; fsPath: string }; isDirty: boolean; getText(): string }[],
  path: string,
  ignoreCase = process.platform === 'win32',
): string | undefined {
  const key = (p: string) => (ignoreCase ? p.toLowerCase() : p);
  return documents
    .find((d) => d.uri.scheme === 'file' && d.isDirty && key(d.uri.fsPath) === key(path))
    ?.getText()
    .replace(/\r\n/g, '\n');
}
