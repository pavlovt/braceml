/**
 * The child process of `preview-host.ts`: runs the preview server and answers its messages.
 * Unsaved text comes with each message, because this process can't ask the editor.
 */
import { startPreview } from '../../../packages/cli/src/preview.js';
import type { Preview } from '../../../packages/cli/src/preview.js';

const key = (path: string) => (process.platform === 'win32' ? path.toLowerCase() : path);
let unsaved = new Map<string, string>();
let preview: Preview | undefined;

const index = (texts: Record<string, string>) => new Map(Object.entries(texts).map(([path, text]) => [key(path), text]));
const reply = (message: unknown) => process.send?.(message);

process.on('disconnect', () => process.exit(0));
process.on('message', async (message: { type: string; file?: string; unsaved?: Record<string, string> }) => {
  if (message.unsaved) unsaved = index(message.unsaved);
  if (message.type === 'start') {
    try {
      preview = await startPreview({
        file: message.file!,
        read: (path) => unsaved.get(key(path)),
        editHint: 'run "BraceML: Edit Preview Data" from the Command Palette.',
      });
      reply({ type: 'ready', url: preview.url });
    } catch (err) {
      reply({ type: 'error', message: (err as Error).message });
    }
  } else if (message.type === 'refresh') {
    await preview?.refresh().catch(() => {});
    reply({ type: 'refreshed' });
  } else if (message.type === 'close') {
    await preview?.close();
    process.exit(0);
  }
});
