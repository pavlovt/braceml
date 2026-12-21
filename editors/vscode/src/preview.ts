/**
 * "BraceML: Open Preview": a panel beside the editor showing the page of the
 * `braceml preview` server, rendered again as the file, its data or a component is typed.
 * The template's JavaScript runs in a child process of the extension host (see `preview-host.ts`),
 * with a memory limit and a time limit; VS Code keeps the extension off in an untrusted workspace.
 */
import { ViewColumn, commands, env, Uri, window, workspace } from 'vscode';
import type { Disposable, TextDocument, WebviewPanel } from 'vscode';
import { basename } from 'node:path';
import { previewWebviewOptions } from './preview-options.js';
import { fileKind } from '@braceml/core';
import { writePreviewData } from '@braceml/cli/preview-data';
import { join } from 'node:path';
import { launchPreview } from './preview-host.js';
import type { HostedPreview } from './preview-host.js';
import { panelHtml, stoppedHtml, unsavedTexts } from './panel.js';

/** how long typing must stop before the page is rendered again, in milliseconds */
const DELAY = 200;

let panel: WebviewPanel | undefined;
let server: HostedPreview | undefined;
/** where the extension is installed: the preview process is a file next to the extension's own */
let extensionPath = '';
let timer: ReturnType<typeof setTimeout> | undefined;
/** the latest request; an older one that is still starting is dropped */
let latest = 0;

function changed(document: TextDocument): void {
  if (!server || document.uri.scheme !== 'file') return;
  clearTimeout(timer);
  timer = setTimeout(() => server?.refresh(), DELAY);
}

async function close(): Promise<void> {
  clearTimeout(timer);
  const old = server;
  server = undefined;
  await old?.close();
}

async function open(uri: Uri | undefined): Promise<void> {
  const target = uri ?? window.activeTextEditor?.document.uri;
  if (!target || target.scheme !== 'file' || !fileKind(target.fsPath)) {
    void window.showInformationMessage('BraceML: open a saved .braceml, .svelte, .vue, .astro, .jsx or .tsx file to preview it.');
    return;
  }
  const request = ++latest;
  const file = target.fsPath;
  try {
    const next = await launchPreview({
      module: join(extensionPath, 'dist', 'preview-process.cjs'),
      file,
      unsaved: () => unsavedTexts(workspace.textDocuments),
      onStopped(reason) {
        server = undefined;
        if (panel) panel.webview.html = stoppedHtml(reason);
        void window.showWarningMessage(`BraceML: ${reason}`);
      },
    });
    if (request !== latest) return next.close();
    await close();
    server = next;
    // in a remote window, the address that reaches the server from this machine
    const url = (await env.asExternalUri(Uri.parse(next.url))).toString(true);
    // a newer request, or a closed panel, came while the address was being made: this server is already closed
    if (request !== latest) return;
    if (!panel) {
      panel = window.createWebviewPanel('braceml.preview', '', { viewColumn: ViewColumn.Beside, preserveFocus: true }, previewWebviewOptions);
      panel.onDidDispose(() => {
        panel = undefined;
        latest++;
        void close();
      });
    }
    panel.title = `Preview ${basename(file)}`;
    panel.webview.html = panelHtml(url, file);
    panel.reveal(undefined, true);
  } catch (err) {
    void window.showErrorMessage(`BraceML: can't open the preview. ${(err as Error).message}`);
  }
}

/** "BraceML: Edit Preview Data": the sample data made up for the file, written to `Name.preview.json` and opened */
async function editData(uri: Uri | undefined): Promise<void> {
  const target = uri ?? window.activeTextEditor?.document.uri;
  if (!target || target.scheme !== 'file' || !fileKind(target.fsPath)) {
    void window.showInformationMessage('BraceML: open a saved .braceml, .svelte, .vue, .astro, .jsx or .tsx file to edit its preview data.');
    return;
  }
  try {
    const document = workspace.textDocuments.find((d) => d.uri.fsPath === target.fsPath) ?? (await workspace.openTextDocument(target));
    const { path, created } = writePreviewData(target.fsPath, document.getText());
    await window.showTextDocument(await workspace.openTextDocument(Uri.file(path)), { viewColumn: ViewColumn.Beside });
    if (created) void window.showInformationMessage(`BraceML: wrote ${basename(path)}. Edit it and the preview follows.`);
  } catch (err) {
    void window.showErrorMessage(`BraceML: can't write the preview data. ${(err as Error).message}`);
  }
}

export function registerPreview(path: string): Disposable[] {
  extensionPath = path;
  return [
    commands.registerCommand('braceml.openPreview', open),
    commands.registerCommand('braceml.editPreviewData', editData),
    workspace.onDidChangeTextDocument(({ document }) => changed(document)),
    // closed without saving: back to the file on disk
    workspace.onDidCloseTextDocument(changed),
    { dispose: () => void close() },
  ];
}
