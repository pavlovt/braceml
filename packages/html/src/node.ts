import { existsSync, readFileSync, realpathSync, statSync } from 'node:fs';
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import { compileHtmlFunction, compileHtmlModule } from './index.js';
import type { ComponentResolver, RenderFunction, RenderOptions } from './index.js';

export interface CompileHtmlFileOptions extends Omit<RenderOptions, 'filename' | 'resolveComponent'> {
  /** directories searched in order for `Name.braceml` when a template uses `Name` */
  components?: string | string[];
}

const isFile = (file: string): boolean => {
  try {
    return statSync(file).isFile();
  } catch {
    return false;
  }
};

/** true when `target` (real path) is inside `dir` (real path) */
const inside = (dir: string, target: string): boolean => {
  const rel = relative(dir, target);
  return !(rel === '..' || rel.startsWith(`..${sep}`) || isAbsolute(rel));
};

/**
 * Resolves `Name` to the first `<dir>/Name.braceml` that exists. A name is a tag name, so it
 * can't hold a path (`Tabs.Root` is fine, `../x` throws); a file whose real path is outside
 * the directory it was found in (a link that leads out) throws too, as a view does.
 */
export function componentResolver(dirs: string | string[]): ComponentResolver {
  const list = componentDirs(dirs);
  return (name) => {
    if (/[\\/:\0]/.test(name)) throw new Error(`'${name}' is not a component name: a name can't hold a path`);
    for (const dir of list) {
      const filename = join(dir, `${name}.braceml`);
      if (!isFile(filename)) continue;
      const target = real(filename);
      if (!inside(real(dir), target)) throw new Error(`Component '${name}' is outside the components directory ${dir}`);
      // the file that was checked is the one that is read, so a link swapped in between can't lead out; `filename` stays
      // the path the caller knows the component by, which its cache and its errors use
      return { source: readFileSync(target, 'utf8'), filename };
    }
    return null;
  };
}

const componentDirs = (dirs: string | string[]): string[] => (Array.isArray(dirs) ? dirs : [dirs]).map((dir) => resolve(dir));

/** The files `componentResolver(dirs)` looks at for `name`, up to the one it found: those before it are missing now, and may appear. */
export function probedComponentFiles(dirs: string | string[], name: string, found?: string): string[] {
  const out: string[] = [];
  for (const dir of componentDirs(dirs)) {
    const filename = join(dir, `${name}.braceml`);
    out.push(filename);
    if (filename === found) break;
  }
  return out;
}

function fileOptions(file: string, options: CompileHtmlFileOptions): RenderOptions {
  const { components, ...rest } = options;
  return { ...rest, filename: file, resolveComponent: components ? componentResolver(components) : undefined };
}

/** Compiles a `.braceml` file and the components it uses from `components` to a render function. */
export function compileHtmlFile(file: string, options: CompileHtmlFileOptions = {}): RenderFunction {
  return compileHtmlFunction(readFileSync(file, 'utf8'), fileOptions(file, options));
}

export interface RendererOptions extends Omit<CompileHtmlFileOptions, 'components'> {
  /** the directory views are looked up in: `render('blog/post')` reads `<views>/blog/post.braceml` */
  views: string;
  /** directories searched for components, in order; default: the views directory */
  components?: string | string[];
  /**
   * values every view and every component it uses can read by name; the data passed to
   * `render`, and a component's attributes, override them
   */
  globals?: Record<string, unknown>;
  /**
   * reuse compiled views without checking their files for changes; default: true when
   * NODE_ENV is `production`. Without it, a view is compiled again when it or a component
   * it uses has changed.
   */
  cache?: boolean;
}

export interface Renderer {
  /**
   * renders the view `name`, a path relative to the views directory, with or without
   * `.braceml`; `globals` are added to the renderer's globals for this call
   */
  render(name: string, data?: Record<string, unknown>, globals?: Record<string, unknown>): Promise<string>;
  /** renders a `.braceml` file by its path, which must be inside the views directory */
  renderFile(file: string, data?: Record<string, unknown>, globals?: Record<string, unknown>): Promise<string>;
}

interface CachedView {
  render: RenderFunction;
  /** the view and every component file it uses, with their modification time and size */
  files: Map<string, string>;
}

/** the path with its links resolved and its letters in the case the file system has them; for a path that doesn't exist, its nearest existing parent is resolved */
const real = (path: string): string => {
  try {
    return realpathSync.native(path);
  } catch {
    const parent = dirname(path);
    return parent === path ? path : join(real(parent), basename(path));
  }
};

/** a file's modification time and size, which change when it is edited */
const stamp = (file: string): string => {
  try {
    const { mtimeMs, size } = statSync(file);
    return `${mtimeMs}:${size}`;
  } catch {
    return 'missing';
  }
};

/**
 * Renders `.braceml` views from a directory for a server, such as Express or Hono. Each view
 * is compiled once with the components it uses and kept, and compiled again when one of its
 * files changes, unless `cache` is on.
 */
export function createRenderer(options: RendererOptions): Renderer {
  const { views, components, globals = {}, cache = process.env.NODE_ENV === 'production', ...compile } = options;
  const root = resolve(views);
  const resolveComponent = componentResolver(components ?? root);
  const compiled = new Map<string, CachedView>();

  const load = (file: string): RenderFunction => {
    const hit = compiled.get(file);
    if (hit && (cache || [...hit.files].every(([f, t]) => stamp(f) === t))) return hit.render;

    if (!isFile(file)) throw new Error(`View not found: ${file}`);
    const files = new Map([[file, stamp(file)]]);
    const render = compileHtmlFunction(readFileSync(file, 'utf8'), {
      ...compile,
      filename: file,
      resolveComponent(name, importer) {
        const found = resolveComponent(name, importer);
        // a file that is missing now, but would come first once it is written, counts too
        for (const probed of probedComponentFiles(components ?? root, name, found?.filename)) files.set(probed, stamp(probed));
        return found;
      },
    });
    compiled.set(file, { render, files });
    return render;
  };

  const renderFile = async (
    file: string,
    data: Record<string, unknown> = {},
    extra: Record<string, unknown> = {},
  ): Promise<string> => {
    const path = resolve(file);
    // a link inside the views directory must not lead out of it
    const target = real(path);
    if (!inside(real(root), target)) throw new Error(`View '${file}' is outside the views directory ${root}`);
    // the key of the cache: one file, whatever the spelling of its name
    return load(target)(data, { ...globals, ...extra });
  };

  return {
    renderFile,
    render: (name, data, extra) => renderFile(join(root, name.endsWith('.braceml') ? name : `${name}.braceml`), data, extra),
  };
}

/** Like `compileHtmlFile`, but returns a standalone ES module with the components inside. */
export function compileHtmlFileModule(file: string, options: CompileHtmlFileOptions = {}): string {
  return compileHtmlModule(readFileSync(file, 'utf8'), fileOptions(file, options));
}
