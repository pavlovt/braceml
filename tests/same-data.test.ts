import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { transformSync } from 'esbuild';
import { JSDOM } from 'jsdom';
import { createSSRApp } from 'vue';
import { renderToString as renderVue } from 'vue/server-renderer';
import { renderToStaticMarkup } from 'react-dom/server';
import * as React from 'react';
import { compile as svelteCompile } from 'svelte/compiler';
import { render as renderSvelte } from 'svelte/server';
import * as braceReact from '@braceml/react';
import { compileHtmlFunction } from '@braceml/html';
import { fixtureOptions, targets } from './targets.js';

// `targets.test.ts` checks that each target's output is accepted by its compiler. That finds syntax errors, but
// not output that compiles and means something else (the Vue `each … else` over a Set did). A fixture with a
// `data.json`, a list of data objects, is rendered by the html target and by the server renderers of Svelte,
// Vue and React; the pages are parsed and compared, comments and whitespace aside.

const root = fileURLToPath(new URL('../spec/fixtures/', import.meta.url));
const require = createRequire(import.meta.url);

type Data = Record<string, unknown>;

/** What a target renders differently on purpose, as `fixture/data index/target`, with the reason. */
const knownDifferences: Record<string, string> = {
  'class-after-spread/0/vue': 'Vue merges the class of a `v-bind` object with the element\'s own class',
  'class-after-spread/0/react': 'a spread in React gives `className`, so a `class` in it is a second attribute that the page ignores',
  'block-mixed-text/0/svelte': 'Svelte drops the space at the end of a block body, so `{#if i < n}, {/if}` prints `,`; the html target keeps it',
  'spread-directives/1/vue': 'Vue prints `style=""` when every declaration of a style object is empty',
};

/** The classes in order of name, and the declarations of a style as `name:value`, without the spaces and the last `;`. */
function normalize(name: string, value: string): string {
  if (name === 'class') return value.split(/\s+/).filter(Boolean).sort().join(' ');
  if (name === 'style') {
    return value
      .split(';')
      .map((d) => d.replace(/\s*:\s*/, ':').trim())
      .filter(Boolean)
      .join(';');
  }
  return value.replace(/\s+/g, ' ').trim();
}

/** The page as a string with no comments, whitespace collapsed and attributes sorted. */
function canonical(html: string): string {
  const { document } = new JSDOM(`<!DOCTYPE html><body>${html}</body>`).window;
  // a server renderer may put a comment between two texts (`a<!---->, b`), which is two text nodes, not another page
  const dropComments = (node: Node) => {
    for (const child of [...node.childNodes]) {
      if (child.nodeType === 8) child.remove();
      else dropComments(child);
    }
  };
  dropComments(document.body);
  document.body.normalize();
  const out: string[] = [];
  const visit = (node: Node, depth: number) => {
    if (node.nodeType === 3) {
      const text = (node.textContent ?? '').replace(/\s+/g, ' ').trim();
      if (text) out.push('  '.repeat(depth) + JSON.stringify(text));
    } else if (node.nodeType === 1) {
      const el = node as Element;
      const attributes = [...el.attributes]
        .map((a) => [a.name, normalize(a.name, a.value)] as const)
        // `class=""` is the same page as no class
        .filter(([name, value]) => !(name === 'class' && value === ''))
        .map(([name, value]) => `${name}=${JSON.stringify(value)}`)
        .sort()
        .join(' ');
      out.push(`${'  '.repeat(depth)}<${el.localName}${attributes ? ' ' + attributes : ''}>`);
      for (const child of el.childNodes) visit(child, depth + 1);
    }
  };
  for (const child of document.body.childNodes) visit(child, 0);
  return out.join('\n');
}

const names = (data: Data) => Object.keys(data);

const renderers: Record<string, (source: string, dir: string, data: Data) => Promise<string> | string> = {
  html: (source, dir, data) => compileHtmlFunction(source, fixtureOptions(dir))(data),

  svelte(source, dir, data) {
    const markup = targets.svelte.compile(source, fixtureOptions(dir));
    const script = names(data).length ? `<script>let { ${names(data).join(', ')} } = $props();</script>\n` : '';
    const { js } = svelteCompile(script + markup, { generate: 'server', filename: 'Fixture.svelte' });
    const module = { exports: {} as { default: Parameters<typeof renderSvelte>[0] } };
    const cjs = transformSync(js.code, { format: 'cjs', loader: 'js' }).code;
    new Function('require', 'module', 'exports', cjs)(require, module, module.exports);
    return renderSvelte(module.exports.default, { props: data } as never).body;
  },

  async vue(source, dir, data) {
    const template = targets.vue.compile(source, fixtureOptions(dir));
    const app = createSSRApp({ template, setup: () => data });
    return renderVue(app);
  },

  react(source, dir, data) {
    const code = targets.react.compile(source, fixtureOptions(dir));
    // an import becomes a read of the module: react's is `React`, braceml's is `RB`; the JSX is the returned value
    const imports = [...code.matchAll(/^import \{([^}]*)\} from '(react|@braceml\/react)';\n/gm)];
    const declarations = imports.map((m) => `const {${m[1]}} = ${m[2] === 'react' ? 'React' : 'RB'};\n`).join('');
    const jsx = code.replace(/^import .*\n/gm, '').trim().replace(/;$/, '');
    const js = transformSync(`function render() {\n${declarations}return (${jsx});\n}`, { loader: 'jsx', jsx: 'transform' }).code + '\nreturn render();';
    const element = new Function('React', 'RB', ...names(data), js)(React, braceReact, ...Object.values(data));
    return renderToStaticMarkup(element);
  },
};

const fixtures = readdirSync(root).filter((name) => existsSync(join(root, name, 'data.json')));

it('at least ten fixtures have data', () => {
  expect(fixtures.length).toBeGreaterThanOrEqual(10);
});

describe.each(fixtures)('fixture %s with data', (name) => {
  const dir = join(root, name);
  const source = readFileSync(join(dir, 'input.braceml'), 'utf8');
  const datasets = JSON.parse(readFileSync(join(dir, 'data.json'), 'utf8')) as Data[];

  describe.each(datasets.map((data, i) => ({ i, data })))('data $i', ({ i, data }) => {
    for (const target of ['svelte', 'vue', 'react']) {
      const known = knownDifferences[`${name}/${i}/${target}`];
      it(`${target} renders ${known ? 'a different page from' : 'the same page as'} html${known ? `: ${known}` : ''}`, async () => {
        const expected = canonical(await renderers.html(source, dir, data));
        const actual = canonical(await renderers[target](source, dir, data));
        // a known difference that goes away has to leave the list
        if (known) expect(actual).not.toBe(expected);
        else expect(actual).toBe(expected);
      });
    }
  });
});
