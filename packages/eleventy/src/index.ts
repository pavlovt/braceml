import { compileHtmlFunction } from '@braceml/html';
import { componentResolver } from '@braceml/html/node';
import type { CompileHtmlOptions } from '@braceml/html';

export interface BraceMLPluginOptions {
  /** directories searched for components, in order; default: Eleventy's includes directory */
  components?: string | string[];
  /** values every page and component can read by name; page data overrides them */
  globals?: Record<string, unknown>;
  /** accept any lower-case tag name (default false) */
  allowUnknownTags?: boolean;
  /** throw on a name that is in neither the page's data nor the globals (default false) */
  strict?: boolean;
  /** reads `md` texts as full Markdown: `markdown()` from `@braceml/markdown` */
  markdown?: CompileHtmlOptions['markdown'];
  /** indentation unit of the generated markup, default two spaces */
  indent?: string;
}

/** the part of Eleventy's configuration API the plugin uses */
interface EleventyConfig {
  directories: { includes: string };
  addTemplateFormats(format: string): void;
  addExtension(
    extension: string,
    options: {
      outputFileExtension?: string;
      compileOptions?: { cache?: boolean };
      compile(source: string, inputPath: string): (data: Record<string, unknown>) => Promise<string>;
    },
  ): void;
  addWatchTarget(path: string): void;
}

/**
 * Eleventy 3 plugin: `.braceml` files become pages, and `.braceml` layouts print the page
 * with `@html content`. Upper-case tags are components from the includes directory.
 *
 * ```js
 * // eleventy.config.js
 * import braceml from '@braceml/eleventy';
 * export default (eleventyConfig) => eleventyConfig.addPlugin(braceml);
 * ```
 */
export default function braceml(eleventyConfig: EleventyConfig, options: BraceMLPluginOptions = {}): void {
  const components = options.components ?? eleventyConfig.directories.includes;
  // a component outside `_includes` is not watched by Eleventy itself
  for (const dir of Array.isArray(components) ? components : [components]) eleventyConfig.addWatchTarget(dir);
  eleventyConfig.addTemplateFormats('braceml');
  eleventyConfig.addExtension('braceml', {
    outputFileExtension: 'html',
    // a page is compiled with its components, so a changed component must recompile it
    compileOptions: { cache: false },
    compile(source, inputPath) {
      const render = compileHtmlFunction(source, {
        filename: inputPath,
        allowUnknownTags: options.allowUnknownTags,
        strict: options.strict,
        markdown: options.markdown,
        indent: options.indent,
        resolveComponent: componentResolver(components),
      });
      return async (data) => {
        try {
          return await render(data, options.globals);
        } catch (err) {
          // an error of an expression has no position, and one of the compiler already names the file
          if (err instanceof Error && !err.message.includes(inputPath)) err.message += ` (${inputPath})`;
          throw err;
        }
      };
    },
  });
}

export { braceml };
