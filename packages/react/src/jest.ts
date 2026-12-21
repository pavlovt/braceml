/**
 * A Jest transform that compiles braceml`…` templates, then hands the code to the project's own
 * transformer:
 *
 * ```js
 * transform: { '^.+\\.[jt]sx?$': ['@braceml/react/jest', { transformer: '@swc/jest' }] }
 * ```
 */
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import type { MarkdownConverter, SourceMap } from '@braceml/core';
import { composeMaps } from './compose-map.js';
import { transformBraceML } from './vite.js';
import type { BraceMLPluginOptions } from './vite.js';

const { version } = createRequire(import.meta.url)('../package.json') as { version: string };

export interface BraceMLJestOptions extends Pick<BraceMLPluginOptions, 'indent' | 'allowUnknownTags' | 'suspense'> {
  /**
   * reads `md` texts as full Markdown: `markdown()` from `@braceml/markdown`, or the name of that module
   * (`'@braceml/markdown'`) for a Jest config that is JSON, which is loaded from the project
   */
  markdown?: MarkdownConverter | string;
  /** the transformer to run after BraceML, such as `@swc/jest`, `babel-jest` or `ts-jest` */
  transformer: string;
  /** what that transformer takes as its own options */
  transformerOptions?: unknown;
}

/** the parts of Jest's transform options that are read here */
interface JestOptions {
  config: { rootDir: string };
  configString: string;
  instrument?: boolean;
  transformerConfig?: unknown;
}

interface Transformer {
  process(source: string, filename: string, options: JestOptions): unknown;
  getCacheKey?(source: string, filename: string, options: JestOptions): string;
}

type Compiled = { code: string; map?: SourceMap };

export function createTransformer(options?: BraceMLJestOptions) {
  const { transformer, transformerOptions, markdown, ...compiler } = options ?? ({} as Partial<BraceMLJestOptions>);
  if (!transformer) {
    throw new Error('@braceml/react/jest needs the transformer to run after it: ["@braceml/react/jest", { "transformer": "@swc/jest" }]');
  }
  let inner: Transformer | undefined;
  // resolved from the project, which has the transformer as its dependency and not this package
  const load = (rootDir: string): Transformer => {
    if (inner) return inner;
    const loaded = createRequire(join(rootDir, 'package.json'))(transformer);
    const found = loaded.createTransformer || loaded.process ? loaded : loaded.default;
    return (inner = (found.createTransformer ? found.createTransformer(transformerOptions) : found) as Transformer);
  };
  let converter: MarkdownConverter | undefined = typeof markdown === 'string' ? undefined : markdown;
  const loadMarkdown = (rootDir: string): MarkdownConverter | undefined => {
    if (converter || typeof markdown !== 'string') return converter;
    try {
      const loaded = createRequire(join(rootDir, 'package.json'))(markdown);
      return (converter = (loaded.markdown ?? loaded.default?.markdown)());
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code !== 'MODULE_NOT_FOUND') throw err;
      throw new Error(`The markdown option needs ${markdown}: npm install -D ${markdown}`);
    }
  };
  // Jest asks for the key of a file and then transforms it: the last compile serves both
  let last: { filename: string; source: string; result: Compiled } | undefined;
  const compile = (source: string, filename: string, rootDir: string): Compiled => {
    if (last?.filename === filename && last.source === source) return last.result;
    const output = /\.[jt]sx$/.test(filename) ? transformBraceML(source, filename, { ...compiler, markdown: loadMarkdown(rootDir) }) : null;
    const result = output ? { code: output.code, map: output.map } : { code: source };
    last = { filename, source, result };
    return result;
  };
  const passed = (jest: JestOptions): JestOptions => ({ ...jest, transformerConfig: transformerOptions });
  const settings = JSON.stringify([version, compiler, typeof markdown === 'string' ? markdown : markdown && 'converter']);

  return {
    process(source: string, filename: string, jest: JestOptions) {
      const { code, map } = compile(source, filename, jest.config.rootDir);
      const out = load(jest.config.rootDir).process(code, filename, passed(jest));
      if (!map) return out;
      if (typeof out === 'string') return { code: out, map };
      if (!out || typeof out !== 'object') return out;
      const theirs = (out as { map?: unknown }).map;
      if (!theirs) return { ...out, map };
      // the map of the transformer after this one is of the compiled code: composed with ours it is of the file.
      // One that can't be read is kept, as it was before
      const composed = composeMaps(theirs, map);
      return composed ? { ...out, map: composed } : out;
    },
    getCacheKey(source: string, filename: string, jest: JestOptions): string {
      const { code } = compile(source, filename, jest.config.rootDir);
      const own = load(jest.config.rootDir).getCacheKey?.(code, filename, passed(jest));
      // the compiled code is part of the key, and so are the options and the version of BraceML
      return createHash('sha1')
        .update(own ?? `${jest.configString}\0${jest.instrument ? 'instrument' : ''}\0${filename}`)
        .update('\0')
        .update(settings)
        .update('\0')
        .update(code)
        .digest('hex');
    },
  };
}

export default { createTransformer };
