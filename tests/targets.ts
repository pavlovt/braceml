/**
 * The targets the fixtures in spec/fixtures cover, shared by tests/fixtures.test.ts
 * and scripts/update-fixtures.ts. Adding a target is one entry here.
 */
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseTemplate } from '@angular/compiler';
import { transform as astroTransform } from '@astrojs/compiler';
import { transformSync } from 'esbuild';
import type { MarkdownConverter } from '../packages/core/src/index.js';
import { markdown } from '../packages/markdown/src/index.js';
import { compile as svelteCompile } from 'svelte/compiler';
import { compileTemplate } from '@vue/compiler-sfc';
import { compileAngular } from '../packages/angular/src/index.js';
import { compileAstro } from '../packages/astro/src/index.js';
import { compileHtml } from '../packages/html/src/index.js';
import { compileReact } from '../packages/react/src/compiler.js';
import { compileSvelte } from '../packages/svelte/src/index.js';
import { compileVue } from '../packages/vue/src/index.js';

export interface FixtureTarget {
  compile(source: string, options: { filename: string; markdown?: MarkdownConverter }): string;
  /** throws if an `expected.<target>` file isn't valid for the target's own compiler */
  check?: { description: string; run(output: string, dir: string, name: string): void | Promise<void> };
}

/** the options a fixture is compiled with; a file named `markdown` turns on @braceml/markdown */
export function fixtureOptions(dir: string): { filename: string; markdown?: MarkdownConverter } {
  return { filename: 'input.braceml', markdown: existsSync(join(dir, 'markdown')) ? markdown() : undefined };
}

export const targets: Record<string, FixtureTarget> = {
  html: { compile: compileHtml },
  svelte: {
    compile: compileSvelte,
    check: {
      description: 'output is accepted by the Svelte 5 compiler',
      run(markup, dir, name) {
        if (existsSync(join(dir, 'svelte.no-compile'))) return;
        // optional script.svelte.js (or .ts, for typed markup) declares the identifiers a fixture uses
        const ts = existsSync(join(dir, 'script.svelte.ts'));
        const scriptFile = join(dir, ts ? 'script.svelte.ts' : 'script.svelte.js');
        const script = existsSync(scriptFile) ? readFileSync(scriptFile, 'utf8') : '';
        svelteCompile(`<script${ts ? ' lang="ts"' : ''}>${script}</script>\n${markup}`, { filename: `${name}.svelte` });
      },
    },
  },
  react: {
    compile: compileReact,
    check: {
      description: 'output is valid JSX',
      // react.tsx marks output with types, for a .tsx file
      run: (code, dir) => void transformSync(code, { loader: existsSync(join(dir, 'react.tsx')) ? 'tsx' : 'jsx' }),
    },
  },
  angular: {
    compile: compileAngular,
    check: {
      description: 'output is parsed by the Angular template parser',
      run(template, _dir, name) {
        const { errors } = parseTemplate(template, `${name}.component.html`, {});
        if (errors?.length) throw new Error(errors.map(String).join('\n'));
      },
    },
  },
  vue: {
    compile: compileVue,
    check: {
      description: 'output is compiled by the Vue template compiler',
      run(template, _dir, name) {
        const { errors } = compileTemplate({ source: template, filename: `${name}.vue`, id: name });
        if (errors.length) throw new Error(errors.map(String).join('\n'));
      },
    },
  },
  astro: {
    compile: compileAstro,
    check: {
      description: 'output is compiled by the Astro compiler',
      async run(markup, _dir, name) {
        const { code, diagnostics } = await astroTransform(markup, { filename: `${name}.astro` });
        const errors = diagnostics.filter((d) => d.severity === 1);
        if (errors.length) throw new Error(errors.map((d) => d.text).join('\n'));
        // the compiler copies expressions as they are, so check that the result is valid code
        transformSync(code, { loader: 'ts' });
      },
    },
  },
};
