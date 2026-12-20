import { describe, expect, it, vi } from 'vitest';
import { panelHtml, stoppedHtml, unsavedText, unsavedTexts } from '../editors/vscode/src/panel.js';

describe('the preview panel', () => {
  it('frames the server, allows only its origin, and notes that a component is markup only', () => {
    const html = panelHtml('http://127.0.0.1:4000/', '/p/Card.braceml');
    expect(html).toContain('<iframe src="http://127.0.0.1:4000/">');
    expect(html).toContain('frame-src http://127.0.0.1:4000;');
    expect(html).not.toContain('markup only');
    expect(panelHtml('http://127.0.0.1:4000/', '/p/App.svelte')).toContain('markup only');
  });

  it('says why a preview was stopped, escaped, and lists every unsaved file', () => {
    expect(stoppedHtml('too <slow>')).toContain('too &lt;slow&gt;');
    const doc = (fsPath: string, isDirty: boolean, scheme = 'file') => ({ uri: { scheme, fsPath }, isDirty, getText: () => 'p\r\n' });
    expect(unsavedTexts([doc('/a/A.braceml', true), doc('/a/B.braceml', false), doc('/a/C', true, 'untitled')])).toEqual({ '/a/A.braceml': 'p\n' });
  });

  it('reads only unsaved documents', () => {
    const doc = (fsPath: string, isDirty: boolean) => ({ uri: { scheme: 'file', fsPath }, isDirty, getText: () => 'p\r\n' });
    expect(unsavedText([doc('d:\\a\\A.braceml', true)], 'D:\\a\\A.braceml', true)).toBe('p\n');
    expect(unsavedText([doc('/a/A.braceml', true)], '/a/a.braceml', false)).toBeUndefined();
    expect(unsavedText([doc('/a/A.braceml', false)], '/a/A.braceml', false)).toBeUndefined();
  });
});

// `open()` of preview.ts, with the `vscode` module and the preview host faked
const created = vi.hoisted(() => ({ panels: [] as { html: string; title: string; disposed: () => void }[], resolveUri: [] as ((u: { toString(): string }) => void)[], handlers: new Map<string, (...a: unknown[]) => unknown>() }));
vi.mock('vscode', () => ({
  ViewColumn: { Beside: -2 },
  Uri: { parse: (s: string) => ({ toString: () => s }), file: (s: string) => ({ fsPath: s, scheme: 'file' }) },
  env: { asExternalUri: () => new Promise((resolve) => created.resolveUri.push(resolve as never)) },
  commands: { registerCommand: (name: string, fn: (...a: unknown[]) => unknown) => (created.handlers.set(name, fn), { dispose() {} }) },
  window: {
    activeTextEditor: undefined,
    showInformationMessage: () => {},
    showWarningMessage: () => {},
    showErrorMessage: () => {},
    createWebviewPanel: () => {
      const entry = { html: '', title: '', disposed: () => {} };
      created.panels.push(entry);
      return {
        set title(t: string) { entry.title = t; },
        webview: { set html(h: string) { entry.html = h; } },
        onDidDispose: (fn: () => void) => (entry.disposed = fn),
        reveal() {},
      };
    },
  },
  workspace: { textDocuments: [], onDidChangeTextDocument: () => ({ dispose() {} }), onDidCloseTextDocument: () => ({ dispose() {} }) },
}));
const launched = vi.hoisted(() => ({ closes: [] as string[] }));
vi.mock('../editors/vscode/src/preview-host.js', () => ({
  launchPreview: async ({ file }: { file: string }) => ({ url: `http://127.0.0.1/${file}`, refresh() {}, close: async () => void launched.closes.push(file) }),
}));

describe('opening a preview', () => {
  it('does nothing after a slow external address when a newer request has come', async () => {
    const { registerPreview } = await import('../editors/vscode/src/preview.js');
    registerPreview('/ext');
    const open = created.handlers.get('braceml.openPreview')!;
    const uri = (p: string) => ({ fsPath: p, scheme: 'file' });
    const first = open(uri('/p/A.braceml')) as Promise<void>;
    await vi.waitFor(() => expect(created.resolveUri).toHaveLength(1));
    const second = open(uri('/p/B.braceml')) as Promise<void>;
    await vi.waitFor(() => expect(created.resolveUri).toHaveLength(2));
    created.resolveUri[1]({ toString: () => 'http://127.0.0.1/B' });
    await second;
    expect(created.panels).toHaveLength(1);
    expect(created.panels[0].title).toBe('Preview B.braceml');
    created.resolveUri[0]({ toString: () => 'http://127.0.0.1/A' }); // the stale answer comes last
    await first;
    expect(created.panels).toHaveLength(1);
    expect(created.panels[0].title).toBe('Preview B.braceml');
    expect(created.panels[0].html).toContain('127.0.0.1/B');
    expect(created.panels[0].html).not.toContain('127.0.0.1/A');
  });
});
