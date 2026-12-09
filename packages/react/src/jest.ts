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
import { transformBraceML } from './vite.js';
import type { BraceMLPluginOptions } from './vite.js';

export interface BraceMLJestOptions extends Pick<BraceMLPluginOptions, 'indent' | 'allowUnknownTags' | 'suspense'> {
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

export function createTransformer(options?: BraceMLJestOptions) {
  const { transformer, transformerOptions, ...compiler } = options ?? ({} as Partial<BraceMLJestOptions>);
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
  const compile = (source: string, filename: string) =>
    (/\.[jt]sx$/.test(filename) && transformBraceML(source, filename, compiler)?.code) || source;
  const passed = (jest: JestOptions): JestOptions => ({ ...jest, transformerConfig: transformerOptions });

  return {
    process(source: string, filename: string, jest: JestOptions) {
      return load(jest.config.rootDir).process(compile(source, filename), filename, passed(jest));
    },
    getCacheKey(source: string, filename: string, jest: JestOptions): string {
      const code = compile(source, filename);
      const own = load(jest.config.rootDir).getCacheKey?.(code, filename, passed(jest));
      // the compiled code is part of the key, so a new version of BraceML is not served from the cache
      return createHash('sha1')
        .update(own ?? `${jest.configString}\0${jest.instrument ? 'instrument' : ''}\0${filename}`)
        .update('\0')
        .update(code)
        .digest('hex');
    },
  };
}

export default { createTransformer };
