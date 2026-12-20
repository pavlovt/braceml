/**
 * `braceml preview`: renders one template with sample data through the html target, serves
 * it on this machine and reloads the page when anything it was built from changes.
 */
import { existsSync, readFileSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import type { ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import { dirname, join, parse as parsePath, resolve } from 'node:path';
import { fileKind, findTemplates, parse } from '@braceml/core';
import type { MarkdownConverter } from '@braceml/core';
import { compileHtmlFunction } from '@braceml/html';
import { componentResolver, probedComponentFiles } from '@braceml/html/node';
import { inferFilePreviewData, previewDataFile } from './preview-data.js';

export interface PreviewOptions {
  /** a .braceml file, or a .svelte, .vue, .astro, .jsx or .tsx file with templates */
  file: string;
  /**
   * a JSON file: an object of props, or an array of them; default: `Name.preview.json` next to the
   * file, or else the template's `@preview` blocks
   */
  data?: string;
  /** directories searched for `Name.braceml`; default: the file's own */
  components?: string[];
  /** a stylesheet to put in the page */
  css?: string;
  /** default: any free port */
  port?: number;
  /** reads `md` texts as full Markdown */
  markdown?: MarkdownConverter;
  /**
   * What the note about made-up sample data says to do to edit it, after "To edit it,"; default: the
   * command that writes it to a file
   */
  editHint?: string;
  /** an editor's unsaved text for a path, or undefined to read the file; call `refresh` after a change */
  read?: (path: string) => string | undefined;
}

export interface Preview {
  url: string;
  /** renders again and reloads the open pages if the result changed; resolves when that is done */
  refresh(): Promise<void>;
  close(): Promise<void>;
}

/** how often the files are looked at, in milliseconds */
const INTERVAL = 250;

const RELOAD = "<script>new EventSource('/events').onmessage = () => location.reload();</script>";

const escapeHtml = (text: string) => text.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);

/** a file's modification time and size, which change when it is edited */
function stamp(path: string): string {
  try {
    const { mtimeMs, size } = statSync(path);
    return `${mtimeMs}:${size}`;
  } catch {
    return 'missing';
  }
}

/** the entries of a template's `@preview` blocks, which are JavaScript like the rest of it */
function samples(blocks: string[], file: string): Record<string, unknown>[] {
  return blocks.flatMap((block): Record<string, unknown>[] => {
    try {
      const value = new Function(`return (${block}\n);`)() as Record<string, unknown> | Record<string, unknown>[];
      return [value].flat();
    } catch (err) {
      throw new Error(`${file}: @preview: ${(err as Error).message}`);
    }
  });
}

/** what a function the template calls returns when the preview has no real one: its first text or number */
const stub = (...args: unknown[]) => args.find((a) => typeof a === 'string' || typeof a === 'number') ?? '';

/** a note in a corner of the page, which a click removes */
function banner(names: string[], editHint: string): string {
  const shown = names.length > 6 ? `${names.slice(0, 6).join(', ')} and ${names.length - 6} more` : names.join(', ');
  const style = 'position:fixed;right:8px;bottom:8px;max-width:340px;padding:6px 10px;font:12px/1.4 system-ui,sans-serif;background:#fffbe6;color:#5c4a00;border:1px solid #e6d98a;border-radius:6px;box-shadow:0 1px 4px rgba(0,0,0,.2);z-index:2147483647;cursor:pointer';
  return `<div style="${style}" title="Click to hide" onclick="this.remove()">Sample data was made up for: ${escapeHtml(shown)}. To edit it, ${escapeHtml(editHint)}</div>\n`;
}

/** the page for the current files, and the files it was built from */
async function build(options: PreviewOptions): Promise<{ html: string; files: string[] }> {
  const file = resolve(options.file);
  const sibling = previewDataFile(file);
  const dataFile = options.data ? resolve(options.data) : sibling;
  const css = options.css ? resolve(options.css) : null;
  const files = [file, dataFile, ...(css ? [css] : [])];
  const read = (path: string): string => {
    const unsaved = options.read?.(path);
    if (unsaved !== undefined) return unsaved;
    if (!existsSync(path)) throw new Error(`Can't read '${path}': file not found.`);
    return readFileSync(path, 'utf8');
  };

  let body: string;
  let style = '';
  let hasData = false;
  // the names a template reads that no sample data gave
  const generated = new Set<string>();
  try {
    // `</style` ends a style element wherever it is; in CSS `<\/style` means the same text, in a string or a comment
    if (css) style = `<style>\n${read(css).replace(/<\/(style)/gi, '<\\/$1')}\n</style>\n`;
    const kind = fileKind(file);
    if (!kind) throw new Error(`Can't preview '${file}'. Use a .braceml, .svelte, .vue, .astro, .jsx or .tsx file.`);
    const text = read(file).replace(/\r\n/g, '\n');
    const regions = findTemplates(text, kind);
    if (!regions.length) throw new Error(`'${file}' has no BraceML template.`);

    // without a data file, each template renders its own `@preview` entries
    let data: unknown;
    if (options.data || existsSync(dataFile) || options.read?.(dataFile) !== undefined) {
      hasData = true;
      try {
        data = JSON.parse(read(dataFile));
      } catch (err) {
        throw new Error(err instanceof SyntaxError ? `${dataFile}: ${err.message}` : (err as Error).message);
      }
    }

    // what the template reads and the entry lacks is made up, as real-looking values
    const inferred = inferFilePreviewData(file, text, options.markdown);
    const complete = (entry: Record<string, unknown>): Record<string, unknown> => {
      const out = { ...entry };
      // defineProperty, since `out.__proto__ = x` would set the prototype
      const put = (name: string, value: unknown) =>
        Object.defineProperty(out, name, { value, enumerable: true, writable: true, configurable: true });
      for (const [name, value] of Object.entries(inferred.data)) {
        if (Object.hasOwn(out, name)) continue;
        put(name, value);
        // a default of @props is the template's own, not made up
        if (!inferred.defaults?.includes(name)) generated.add(name);
      }
      for (const name of inferred.functions) if (!Object.hasOwn(out, name)) put(name, stub);
      return out;
    };

    const dirs = options.components?.length ? options.components : dirname(file);
    const search = componentResolver(dirs);
    const templates = regions.map((region) => {
      // padding keeps the line numbers of errors those of the file
      const source = text.slice(0, region.start).replace(/[^\n]/g, ' ') + region.source;
      const render = compileHtmlFunction(source, {
        filename: file,
        preview: true,
        markdown: options.markdown,
        resolveComponent(name) {
          const found = search(name, file);
          // files that don't exist yet are watched too, so the preview shows one when it is written
          files.push(...probedComponentFiles(dirs, name, found?.filename));
          return found?.filename ? { ...found, source: read(found.filename) } : found;
        },
      });
      return { render, preview: parse(source, { filename: file, markdown: options.markdown }).preview ?? [] };
    });

    const rendered: string[] = [];
    if (data !== undefined) {
      for (const entry of [data].flat() as Record<string, unknown>[]) {
        for (const { render } of templates) rendered.push(await render(complete(entry)));
      }
    } else {
      for (const { render, preview } of templates) {
        const own = samples(preview, file);
        hasData ||= own.length > 0;
        for (const entry of own.length ? own : [{}]) rendered.push(await render(complete(entry)));
      }
    }
    body = rendered.join('<hr>\n');
    if (generated.size) body += banner([...generated], options.editHint ?? `run: braceml preview ${options.file} --write-data`);
  } catch (err) {
    // a template that reads its props fails when the preview has none to give it
    const hint = err instanceof TypeError && !hasData
      ? `\n\nThe template reads data the preview doesn't have. Give it sample props: add a line such as @preview { items: [] } to the template, or a ${parsePath(file).name}.preview.json next to it.`
      : '';
    body = `<pre style="white-space: pre-wrap; color: #b00020">${escapeHtml((err as Error).message + hint)}</pre>\n`;
  }

  // a template that is a whole page keeps its own <head>
  const page = /^\s*<(!doctype|html)/i.test(body)
    ? `${body}${style}${RELOAD}\n`
    : `<!DOCTYPE html>\n<meta charset="utf-8">\n<meta name="viewport" content="width=device-width, initial-scale=1">\n<title>${escapeHtml(parsePath(file).base)}</title>\n${style}${body}${RELOAD}\n`;
  return { html: page, files };
}

export async function startPreview(options: PreviewOptions): Promise<Preview> {
  const clients = new Set<ServerResponse>();
  let current = await build(options);
  let stamps = current.files.map(stamp).join();
  // one build at a time, in the order they were asked for
  let queue = Promise.resolve();
  const refresh = () => {
    const run = queue.then(async () => {
      const next = await build(options);
      const changed = next.html !== current.html;
      current = next;
      stamps = next.files.map(stamp).join();
      if (changed) for (const client of clients) client.write('data: reload\n\n');
    });
    // a failed build must not stop the ones after it
    queue = run.catch(() => {});
    return run;
  };

  const server = createServer((req, res) => {
    // a page on another site must not read this one through a name that points here
    if (!/^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/.test(req.headers.host ?? '')) {
      res.writeHead(403).end();
    } else if (req.url === '/events') {
      res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-cache' });
      res.write('\n');
      clients.add(res);
      req.on('close', () => clients.delete(res));
    } else if (req.url === '/' || req.url?.startsWith('/?')) {
      void queue.then(() => res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' }).end(current.html));
    } else {
      res.writeHead(404).end();
    }
  });

  await new Promise<void>((done, fail) => {
    server.once('error', fail);
    server.listen(options.port ?? 0, '127.0.0.1', done);
  });
  // polling: it also sees a file that doesn't exist yet, such as a data file written later
  const timer = setInterval(() => {
    if (current.files.map(stamp).join() !== stamps) {
      stamps = current.files.map(stamp).join();
      refresh().catch(() => {});
    }
  }, INTERVAL);

  return {
    url: `http://127.0.0.1:${(server.address() as AddressInfo).port}/`,
    refresh,
    close: () =>
      new Promise((done) => {
        clearInterval(timer);
        for (const client of clients) client.end();
        server.close(() => done());
        server.closeAllConnections();
      }),
  };
}
