import * as path from 'node:path';
import { workspace } from 'vscode';
import type { ExtensionContext } from 'vscode';
import { LanguageClient, TransportKind } from 'vscode-languageclient/node';
import { provideCompletion, provideHover, watchSaves } from './forward.js';
import { registerPreview } from './preview.js';

let client: LanguageClient | undefined;

export function activate(context: ExtensionContext): Promise<void> {
  const module = context.asAbsolutePath(path.join('dist', 'server.cjs'));
  client = new LanguageClient(
    'braceml',
    'BraceML',
    { module, transport: TransportKind.ipc },
    {
      documentSelector: [
        { scheme: 'file', language: 'braceml' },
        { scheme: 'file', language: 'svelte' },
        { scheme: 'file', language: 'vue' },
        { scheme: 'file', language: 'astro' },
        { scheme: 'file', language: 'javascriptreact' },
        { scheme: 'file', language: 'typescriptreact' },
      ],
      initializationOptions: {
        allowUnknownTags: workspace.getConfiguration('braceml').get('allowUnknownTags'),
      },
      synchronize: { configurationSection: 'braceml' },
      // inside an expression in a .svelte or .vue file, the Svelte or Vue extension answers
      middleware: {
        provideCompletionItem: async (document, position, completionContext, token, next) =>
          (await provideCompletion(document, position, completionContext)) ?? next(document, position, completionContext, token),
        provideHover: async (document, position, token, next) =>
          (await provideHover(document, position)) ?? next(document, position, token),
      },
    },
  );
  context.subscriptions.push(watchSaves(), ...registerPreview(context.extensionPath));
  return client.start();
}

export function deactivate(): Promise<void> | undefined {
  return client?.stop();
}
