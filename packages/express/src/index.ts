import { dirname, relative, resolve, isAbsolute, sep } from 'node:path';
import { createRenderer } from '@braceml/html/node';
import type { Renderer, RendererOptions } from '@braceml/html/node';

export interface BraceMLEngineOptions extends Omit<RendererOptions, 'views' | 'cache'> {
  /**
   * reuse compiled views without checking their files for changes; default: Express's
   * `view cache` setting, which is on when NODE_ENV is `production`
   */
  cache?: boolean;
}

/** what Express passes to an engine: the view's data, merged with app and response locals */
interface RenderData extends Record<string, unknown> {
  settings?: unknown;
  cache?: boolean;
}

type Callback = (err: Error | null, html?: string) => void;

/**
 * An Express view engine for `.braceml` views. Works with NestJS on its default Express
 * platform too.
 *
 * ```js
 * import { braceml } from '@braceml/express';
 *
 * app.engine('braceml', braceml());
 * app.set('view engine', 'braceml');
 * app.get('/', (req, res) => res.render('home', { title: 'Hi' }));
 * ```
 *
 * Components are found in the views directories, unless `components` says otherwise. A wrapper around the engine
 * must keep `this`, which is how the engine gets the app's views directories:
 * `function (file, data, cb) { return engine.call(this, file, data, cb); }`.
 */
export function braceml(options: BraceMLEngineOptions = {}) {
  const renderers = new Map<string, Renderer>();

  const rendererFor = (file: string, views: string[], cache: boolean): Renderer => {
    // the views directory the file was found in, so components resolve from it
    const root =
      views.map((dir) => resolve(dir)).find((dir) => {
        const rel = relative(dir, file);
        // a folder that is named `..sub` is inside, only `..` and `../x` are not
        return rel !== '..' && !rel.startsWith('..' + sep) && !isAbsolute(rel);
      }) ?? dirname(file);
    // the component directories are part of the key: a renderer made for other directories is never reused
    const key = JSON.stringify([root, cache, views]);
    let renderer = renderers.get(key);
    if (!renderer) {
      renderer = createRenderer({ ...options, views: root, components: options.components ?? (views.length ? views : undefined), cache });
      renderers.set(key, renderer);
    }
    return renderer;
  };

  // Express merges the data over the app's settings, so `settings` in the data may be a visitor's object and is never
  // read. When Express calls the engine, `this` is its View, whose `root` is the app's `views` setting. Without a View
  // (a direct call, or a wrapper that lost `this`) the components come from `options.components`, or from the
  // directory of the view.
  const viewsOf = (view: unknown): string[] => {
    const root = isRecord(view) && typeof view.path === 'string' ? view.root : undefined;
    return [root].flat().filter((dir): dir is string => typeof dir === 'string');
  };

  // `object` is what Express's engine type passes, so the engine can be given to app.engine()
  return function (this: unknown, file: string, renderData: object, callback: Callback): void {
    const { settings, _locals, cache, ...locals } = renderData as RenderData;
    rendererFor(file, viewsOf(this), options.cache ?? cache === true)
      // Express merges app.locals, res.locals and the render data, so components see all of them
      .renderFile(file, locals, locals)
      .then((html) => callback(null, html), (err: Error) => callback(err));
  };
}

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null;
