/**
 * "BraceML: Open Preview": a panel beside the editor showing the page of the
 * `braceml preview` server, rendered again as the file, its data or a component is typed.
 * The template's JavaScript runs in the extension host; VS Code keeps the extension off
 * in an untrusted workspace.
 */
import { ViewColumn, commands, env, Uri, window, workspace } from 'vscode';
import type { Disposable, TextDocument, WebviewPanel } from 'vscode';
import { basename } from 'node:path';
import { fileKind } from '@braceml/core';
import { startPreview } from '../../../packages/cli/src/preview.js';
import type { Preview } from '../../../packages/cli/src/preview.js';
import { panelHtml, unsavedText } from './panel.js';

/** how long typing must stop before the page is rendered again, in milliseconds */
const DELAY = 200;

let panel: WebviewPanel | undefined;
let server: Preview | undefined;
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
    const next = await startPreview({ file, read: (path) => unsavedText(workspace.textDocuments, path) });
    if (request !== latest) return next.close();
    await close();
    server = next;
    // in a remote window, the address that reaches the server from this machine
    const url = (await env.asExternalUri(Uri.parse(next.url))).toString(true);
    if (!panel) {
      panel = window.createWebviewPanel('braceml.preview', '', { viewColumn: ViewColumn.Beside, preserveFocus: true }, { enableScripts: true });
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

export function registerPreview(): Disposable[] {
  return [
    commands.registerCommand('braceml.openPreview', open),
    workspace.onDidChangeTextDocument(({ document }) => changed(document)),
    // closed without saving: back to the file on disk
    workspace.onDidCloseTextDocument(changed),
    { dispose: () => void close() },
  ];
}
