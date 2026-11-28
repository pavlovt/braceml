import { existsSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { compileHtmlFunction, compileHtmlModule } from './index.js';
import type { ComponentResolver, RenderFunction, RenderOptions } from './index.js';

export interface CompileHtmlFileOptions extends Omit<RenderOptions, 'filename' | 'resolveComponent'> {
  /** directories searched in order for `Name.braceml` when a template uses `Name` */
  components?: string | string[];
}

/** Resolves `Name` to the first `<dir>/Name.braceml` that exists. */
export function componentResolver(dirs: string | string[]): ComponentResolver {
  const list = (Array.isArray(dirs) ? dirs : [dirs]).map((dir) => resolve(dir));
  return (name) => {
    for (const dir of list) {
      const filename = join(dir, `${name}.braceml`);
      if (existsSync(filename)) return { source: readFileSync(filename, 'utf8'), filename };
    }
    return null;
  };
}

function fileOptions(file: string, options: CompileHtmlFileOptions): RenderOptions {
  const { components, ...rest } = options;
  return { ...rest, filename: file, resolveComponent: components ? componentResolver(components) : undefined };
}

/** Compiles a `.braceml` file and the components it uses from `components` to a render function. */
export function compileHtmlFile(file: string, options: CompileHtmlFileOptions = {}): RenderFunction {
  return compileHtmlFunction(readFileSync(file, 'utf8'), fileOptions(file, options));
}

/** Like `compileHtmlFile`, but returns a standalone ES module with the components inside. */
export function compileHtmlFileModule(file: string, options: CompileHtmlFileOptions = {}): string {
  return compileHtmlModule(readFileSync(file, 'utf8'), fileOptions(file, options));
}
