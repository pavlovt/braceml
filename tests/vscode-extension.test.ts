import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';

// the extension's modules import 'vscode', which only exists inside VS Code
const { executeCommand } = vi.hoisted(() => ({ executeCommand: vi.fn() }));
vi.mock('vscode', () => {
  class Position {
    constructor(
      public line: number,
      public character: number,
    ) {}
  }
  class Range {
    constructor(
      public start: Position,
      public end: Position,
    ) {}
  }
  class CompletionItem {
    constructor(
      public label: string,
      public kind?: number,
    ) {}
  }
  class CompletionList {
    constructor(
      public items: CompletionItem[] = [],
      public isIncomplete = false,
    ) {}
  }
  class Hover {}
  const Uri = { file: (fsPath: string) => ({ scheme: 'file', fsPath, toString: () => `file:///${fsPath}` }) };
  const event = () => ({ dispose() {} });
  const workspace = {
    getConfiguration: () => ({ get: () => true }),
    openTextDocument: async (uri: { fsPath: string }) => ({ getText: () => readFileSync(uri.fsPath, 'utf8') }),
    onDidChangeTextDocument: event,
    onDidSaveTextDocument: event,
  };
  return { Position, Range, CompletionItem, CompletionList, Hover, Uri, workspace, commands: { executeCommand } };
});
vi.mock('../editors/vscode/src/preview.js', () => ({ registerPreview: () => [] }));

import { CompletionList, Position } from 'vscode';
import { clients } from './stubs/vscode-languageclient-node.js';
import { provideCompletion } from '../editors/vscode/src/forward.js';
import { activate } from '../editors/vscode/src/extension.js';

const base = fileURLToPath(new URL('./.extension-tmp/', import.meta.url));
afterAll(() => rmSync(base, { recursive: true, force: true }));

const app = ['<script lang="ts">', '  let user = { name: "Ana" };', '</script>', '', '<template lang="braceml">', "  p.greeting 'Hi {user.name}'", '</template>', ''].join('\n');
mkdirSync(join(base, 'app', 'src'), { recursive: true });
writeFileSync(join(base, 'app', 'svelte.config.js'), 'export default {};\n');
writeFileSync(join(base, 'app', 'tsconfig.json'), '{}');
writeFileSync(join(base, 'app', 'src', 'App.svelte'), app);

const file = join(base, 'app', 'src', 'App.svelte');
const document = {
  uri: { scheme: 'file', fsPath: file, toString: () => `file:///${file}` },
  getText: () => app,
  offsetAt: (p: Position) => app.split('\n').slice(0, p.line).join('\n').length + 1 + p.character,
  positionAt: (offset: number) => new Position(app.slice(0, offset).split('\n').length - 1, offset - app.lastIndexOf('\n', offset - 1) - 1),
};
const at = (needle: string) => document.positionAt(app.indexOf(needle));

describe('completion forwarded to the compiled copy', () => {
  beforeEach(() => executeCommand.mockReset());

  it('answers a request that comes while another one for the same file is still being answered', async () => {
    let release!: () => void;
    const gate = new Promise<void>((resolve) => (release = resolve));
    const reentrant: unknown[] = [];
    executeCommand.mockImplementation(async (_command: string, uri: { fsPath: string }, position: Position) => {
      if (uri === document.uri) {
        // VS Code asks every provider, this one included, for the items of the original file
        reentrant.push(await provideCompletion(document as never, position, { triggerCharacter: '.' } as never));
        return new CompletionList([]);
      }
      await gate;
      return new CompletionList([{ label: 'name' } as never]);
    });

    const first = provideCompletion(document as never, at('user.name'), { triggerCharacter: '.' } as never);
    await new Promise((resolve) => setTimeout(resolve, 20));
    // the user types on: the next request comes before the first one is answered
    const second = provideCompletion(document as never, at('name}'), { triggerCharacter: '.' } as never);
    await new Promise((resolve) => setTimeout(resolve, 20));
    release();
    expect((await first)!.items.map((i) => i.label)).toEqual(['name']);
    expect((await second)!.items.map((i) => i.label)).toEqual(['name']);
    // the request made by the provider itself is still answered with nothing
    expect(reentrant.map((list) => (list as CompletionList).items)).toEqual([[], []]);
  });
});

describe('the language client', () => {
  it('serves files that are not saved yet', () => {
    activate({ asAbsolutePath: (p: string) => p, subscriptions: [], extensionPath: '' } as never);
    const { documentSelector } = clients[0].options;
    for (const language of ['braceml', 'svelte', 'vue', 'astro', 'javascriptreact', 'typescriptreact']) {
      expect(documentSelector).toContainEqual({ scheme: 'untitled', language });
      expect(documentSelector).toContainEqual({ scheme: 'file', language });
    }
  });
});
