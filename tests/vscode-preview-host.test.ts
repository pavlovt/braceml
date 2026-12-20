import { existsSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { launchPreview } from '../editors/vscode/src/preview-host.js';
import type { HostedPreview } from '../editors/vscode/src/preview-host.js';

/** a child that answers like the preview process, with `refresh` doing what the test needs */
function child(onRefresh: string, onStart = "process.send({ type: 'ready', url: 'http://127.0.0.1:1/' });"): string {
  const dir = mkdtempSync(join(tmpdir(), 'braceml-host-'));
  const file = join(dir, 'child.cjs');
  writeFileSync(
    file,
    `process.on('message', (m) => {
      if (m.type === 'start') { ${onStart} }
      else if (m.type === 'refresh') { ${onRefresh} }
      else if (m.type === 'close') process.exit(0);
    });
    process.on('disconnect', () => process.exit(0));`,
  );
  return file;
}

describe('the preview process', () => {
  let preview: HostedPreview | undefined;
  afterEach(async () => {
    await preview?.close();
    preview = undefined;
  });
  const stops = () => {
    const reasons: string[] = [];
    return { reasons, onStopped: (r: string) => reasons.push(r) };
  };
  const until = async (done: () => boolean) => {
    for (let i = 0; i < 100 && !done(); i++) await new Promise((r) => setTimeout(r, 100));
  };

  it('starts, renders again when asked, and closes', async () => {
    const { reasons, onStopped } = stops();
    preview = await launchPreview({ module: child("process.send({ type: 'refreshed' });"), file: 'a.braceml', unsaved: () => ({}), onStopped, refreshTimeout: 1000 });
    expect(preview.url).toBe('http://127.0.0.1:1/');
    preview.refresh();
    await new Promise((r) => setTimeout(r, 1500));
    expect(reasons).toEqual([]);
  });

  it('stops a render that never ends, and says why', async () => {
    const { reasons, onStopped } = stops();
    preview = await launchPreview({ module: child('while (true) {}'), file: 'a.braceml', unsaved: () => ({}), onStopped, refreshTimeout: 500 });
    preview.refresh();
    await until(() => reasons.length > 0);
    expect(reasons).toHaveLength(1);
    expect(reasons[0]).toMatch(/took longer than 0\.5 seconds/);
    preview.refresh(); // nothing happens after it was stopped
  });

  it('keeps the time limit of a render that is still running when an earlier one is answered', async () => {
    const { reasons, onStopped } = stops();
    const realSetTimeout = setTimeout;
    // the first refresh is answered, the second never is
    preview = await launchPreview({
      module: child("globalThis.n = (globalThis.n || 0) + 1; if (globalThis.n === 1) process.send({ type: 'refreshed' }); else while (true) {}"),
      file: 'a.braceml',
      unsaved: () => ({}),
      onStopped,
      refreshTimeout: 10000,
    });
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    try {
      preview.refresh();
      preview.refresh();
      await new Promise((r) => realSetTimeout(r, 1000)); // real time: the child answers the first
      vi.advanceTimersByTime(9999);
      expect(reasons).toEqual([]);
      vi.advanceTimersByTime(1);
      expect(reasons).toHaveLength(1);
      expect(reasons[0]).toMatch(/took longer than 10 seconds/);
    } finally {
      vi.useRealTimers();
    }
  });

  it('stops a render that uses too much memory, and the host survives', async () => {
    const { reasons, onStopped } = stops();
    preview = await launchPreview({
      module: child('const a = []; for (;;) a.push(new Array(1e6).fill(1));'),
      file: 'a.braceml',
      unsaved: () => ({}),
      onStopped,
      memoryMb: 64,
      refreshTimeout: 20000,
    });
    preview.refresh();
    await until(() => reasons.length > 0);
    expect(reasons[0]).toMatch(/ended on its own|too much memory/);
  });

  it('fails to open when the process does not answer, or fails to start the server', async () => {
    const slow = launchPreview({ module: child('', ''), file: 'a.braceml', unsaved: () => ({}), onStopped: () => {}, startTimeout: 500 });
    await expect(slow).rejects.toThrow(/did not start within 0\.5 seconds/);
    const broken = launchPreview({ module: child('', "process.send({ type: 'error', message: 'no template' });"), file: 'a.braceml', unsaved: () => ({}), onStopped: () => {} });
    await expect(broken).rejects.toThrow('no template');
  });

  const built = fileURLToPath(new URL('../editors/vscode/dist/preview-process.cjs', import.meta.url));
  it.skipIf(!existsSync(built) && !process.env.CI)('serves a page from the built process, with unsaved text', async () => {
    expect(existsSync(built), 'build editors/vscode first').toBe(true); // CI must not skip this
    const dir = mkdtempSync(join(tmpdir(), 'braceml-host-'));
    const file = join(dir, 'A.braceml');
    writeFileSync(file, "p 'on disk'\n");
    let text = "p 'unsaved'\n";
    preview = await launchPreview({ module: built, file, unsaved: () => ({ [file]: text }), onStopped: () => {} });
    expect(await (await fetch(preview.url)).text()).toContain('<p>unsaved</p>');
    text = "p 'changed'\n";
    preview.refresh();
    for (let i = 0; i < 50; i++) {
      if ((await (await fetch(preview.url)).text()).includes('changed')) break;
      await new Promise((r) => setTimeout(r, 100));
    }
    expect(await (await fetch(preview.url)).text()).toContain('<p>changed</p>');
  });
});
