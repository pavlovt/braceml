import { describe, expect, it } from 'vitest';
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
