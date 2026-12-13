import { dirname, relative, resolve, isAbsolute } from 'node:path';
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
  settings?: { views?: string | string[] };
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
 * Components are found in the views directories, unless `components` says otherwise.
 */
export function braceml(options: BraceMLEngineOptions = {}) {
  const renderers = new Map<string, Renderer>();

  const rendererFor = (file: string, views: string[], cache: boolean): Renderer => {
    // the views directory the file was found in, so components resolve from it
    const root =
      views.map((dir) => resolve(dir)).find((dir) => {
        const rel = relative(dir, file);
        return !rel.startsWith('..') && !isAbsolute(rel);
      }) ?? dirname(file);
    const key = `${root}\0${cache}`;
    let renderer = renderers.get(key);
    if (!renderer) {
      renderer = createRenderer({ ...options, views: root, components: options.components ?? (views.length ? views : undefined), cache });
      renderers.set(key, renderer);
    }
    return renderer;
  };

  // `object` is what Express's engine type passes, so the engine can be given to app.engine()
  return (file: string, renderData: object, callback: Callback): void => {
    const { settings, _locals, cache, ...locals } = renderData as RenderData;
    const views = settings?.views === undefined ? [] : [settings.views].flat();
    rendererFor(file, views, options.cache ?? cache === true)
      // Express merges app.locals, res.locals and the render data, so components see all of them
      .renderFile(file, locals, locals)
      .then((html) => callback(null, html), (err: Error) => callback(err));
  };
}
