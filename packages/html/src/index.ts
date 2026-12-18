import { parse, printMarkup } from '@braceml/core';
import type { MarkdownConverter, Segment } from '@braceml/core';
import { compileRender, compileRenderCheck } from './render.js';
import type { ComponentResolver } from './render.js';

export { checkPropsName } from './render.js';
export type { ComponentResolver, ResolvedComponent } from './render.js';

export interface CompileHtmlOptions {
  filename?: string;
  /** indentation unit, default two spaces */
  indent?: string;
  /** accept any lower-case tag name (default false) */
  allowUnknownTags?: boolean;
  /** reads `md` texts as full Markdown: `markdown()` from `@braceml/markdown` */
  markdown?: MarkdownConverter;
}

/**
 * Compiles BraceML to plain HTML. Framework attribute syntax (Vue `@click`,
 * `:prop`, Angular `(click)`, `[prop]`) passes through untouched. Control-flow
 * blocks and `{expression}` values are errors in this target.
 */
export function compileHtml(source: string, options: CompileHtmlOptions = {}): string {
  const ast = parse(source, { filename: options.filename, allowUnknownTags: options.allowUnknownTags, markdown: options.markdown });
  return printMarkup(ast, { target: 'html', source, filename: options.filename, indent: options.indent });
}

export interface RenderOptions extends CompileHtmlOptions {
  /**
   * Finds the source of an upper-case tag, which is then compiled into the same
   * function. A name it doesn't find is called from the data.
   */
  resolveComponent?: ComponentResolver;
  /**
   * Render for looking at, not for serving, as `braceml preview` does: event handlers,
   * `bind:`, `use:`, `{@attach}` and transitions are left out instead of being errors,
   * `bind:value` and `bind:checked` print the value, an upper-case tag with no source is
   * drawn as a box, and `@render` of a snippet that wasn't passed prints nothing.
   */
  preview?: boolean;
  /**
   * Throw when the template reads a name that is in neither the data nor the globals, which
   * otherwise prints nothing. For development. Not for `compileHtmlModule`: the check needs
   * JavaScript's `with`, which a module can't use.
   */
  strict?: boolean;
}

/**
 * Returns the HTML for `data`; a promise when the template uses `await`. `globals` are names
 * that the template and every component it uses can read, unless their own data has the
 * same name.
 */
export type RenderFunction = (data?: Record<string, unknown>, globals?: Record<string, unknown>) => string | Promise<string>;

function renderSource(source: string, options: RenderOptions): string {
  const ast = parse(source, { filename: options.filename, allowUnknownTags: options.allowUnknownTags, markdown: options.markdown });
  return compileRender(ast, { ...options, source });
}

/**
 * Compiles BraceML to the source of an ES module whose default export is a
 * render function. Blocks, snippets and `{expression}` values work, and their
 * names are read from the data. The module needs no BraceML runtime.
 */
export function compileHtmlModule(source: string, options: RenderOptions = {}): string {
  if (options.strict) throw new Error("The strict option can't be used for an ES module: use compileHtmlFunction or createRenderer");
  return `${renderSource(source, options)}\n\nexport default render;\n`;
}

/** Like `compileHtmlModule`, but returns the render function itself. */
export function compileHtmlFunction(source: string, options: RenderOptions = {}): RenderFunction {
  return new Function(`${renderSource(source, options)}\nreturn render;`)() as RenderFunction;
}

export interface CheckOptions extends CompileHtmlOptions {
  /** where each component is, as for rendering; the ones it finds are imported from their own `.ts` files, the others are `any` */
  resolveComponent?: ComponentResolver;
}

/**
 * Compiles a view to TypeScript for `braceml check` to run the project's `tsc` on, not to run. The props
 * a view declares with `@props` are typed (`export type CardProps`), each expression is where it was written,
 * and a component it uses is checked against its `@props`. `filename` names the file, and the file
 * of each component `resolveComponent` finds: write the code of each as `<filename>.ts`. `segments` map a
 * position in `code` back to the source with `originalOffset`.
 */
export function compileHtmlCheck(source: string, options: CheckOptions = {}): { code: string; segments: Segment[][] } {
  const ast = parse(source, { filename: options.filename, allowUnknownTags: options.allowUnknownTags, markdown: options.markdown });
  return compileRenderCheck(ast, { ...options, source });
}
