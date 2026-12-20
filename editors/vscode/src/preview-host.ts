/**
 * Runs the preview server in a child process. A template's JavaScript, including the `@preview`
 * data typed in the editor, runs in the preview, and an endless loop or a huge array in it
 * would freeze or crash VS Code's extension host. In a child process with a memory limit, the
 * worst case is that the child is stopped, and the panel says why. It doesn't use the VS Code
 * API, so it can be tested on its own.
 */
import { fork } from 'node:child_process';
import type { ChildProcess } from 'node:child_process';

export interface HostOptions {
  /** the script the child runs: `dist/preview-process.cjs` */
  module: string;
  file: string;
  /** the text of every file with unsaved changes, by path; read again for each render */
  unsaved(): Record<string, string>;
  /** called once, when the child was stopped because it took too long or ended on its own */
  onStopped(reason: string): void;
  /** the heap limit of the child, in MB; default 512 */
  memoryMb?: number;
  /** how long the first render may take, in milliseconds; default 20000 */
  startTimeout?: number;
  /** how long a render after a change may take, in milliseconds; default 10000 */
  refreshTimeout?: number;
  execArgv?: string[];
}

export interface HostedPreview {
  url: string;
  /** renders again; a render that takes too long stops the preview */
  refresh(): void;
  close(): Promise<void>;
}

type Reply = { type: 'ready'; url: string } | { type: 'refreshed' } | { type: 'error'; message: string };

export function launchPreview(options: HostOptions): Promise<HostedPreview> {
  const child: ChildProcess = fork(options.module, [], {
    execArgv: [`--max-old-space-size=${options.memoryMb ?? 512}`, ...(options.execArgv ?? [])],
    stdio: ['ignore', 'ignore', 'ignore', 'ipc'],
    windowsHide: true,
  });
  let stopped = false;
  let closing = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const refreshTimeout = options.refreshTimeout ?? 10000;
  /** refreshes asked for and not yet answered; the time limit holds until all are answered */
  let pending = 0;

  const stop = (reason: string, notify: boolean): void => {
    if (stopped) return;
    stopped = true;
    clearTimeout(timer);
    child.kill();
    if (notify) options.onStopped(reason);
  };
  const seconds = (ms: number) => `${Math.round(ms / 100) / 10} seconds`;
  const arm = (): void => {
    clearTimeout(timer);
    timer = setTimeout(
      () => stop(`Rendering took longer than ${seconds(refreshTimeout)}, so the preview was stopped. A template or its @preview data may loop for ever or build something huge. Fix it and open the preview again.`, true),
      refreshTimeout,
    );
  };

  return new Promise((resolve, reject) => {
    const startTimeout = options.startTimeout ?? 20000;
    let ready = false;
    const failed = (reason: string) => {
      stop(reason, false);
      reject(new Error(reason));
    };
    timer = setTimeout(() => failed(`The preview did not start within ${seconds(startTimeout)}. A template or its @preview data may loop for ever or build something huge.`), startTimeout);

    child.on('exit', () => {
      if (closing || stopped) return;
      const reason = 'The preview process ended on its own, most likely because the template used too much memory.';
      if (ready) stop(reason, true);
      else failed(reason);
    });
    child.on('error', (err) => failed(err.message));
    child.on('message', (message: Reply) => {
      if (message.type === 'ready') {
        ready = true;
        clearTimeout(timer);
        timer = undefined;
        resolve({
          url: message.url,
          refresh() {
            if (stopped) return;
            child.send({ type: 'refresh', unsaved: options.unsaved() });
            // the oldest request that is still waiting keeps its deadline; each answer starts the next one's
            if (pending++ === 0) arm();
          },
          close() {
            closing = true;
            clearTimeout(timer);
            return new Promise((done) => {
              if (stopped || child.exitCode !== null) return done();
              child.once('exit', () => done());
              const kill = setTimeout(() => child.kill(), 2000);
              child.once('exit', () => clearTimeout(kill));
              child.send({ type: 'close' }, (err) => err && child.kill());
            });
          },
        });
      } else if (message.type === 'refreshed') {
        if (pending > 0 && --pending > 0) arm();
        else {
          clearTimeout(timer);
          timer = undefined;
        }
      } else if (message.type === 'error') {
        if (ready) return;
        failed(message.message);
      }
    });
    child.send({ type: 'start', file: options.file, unsaved: options.unsaved() });
  });
}
