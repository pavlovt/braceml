import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { TraceMap, originalPositionFor } from '@jridgewell/trace-mapping';
import braceml, { compileAstro } from '@braceml/astro';
import { braceml as vitePlugin, transformAstro } from '@braceml/astro/vite';

describe('compileAstro', () => {
  it('prints elements, classes, ids and text', () => {
    expect(compileAstro("a#home.nav.big href=/ 'Home'")).toBe('<a id="home" class="nav big" href="/">Home</a>\n');
  });

  it('prints a text expression and an each block', () => {
    const out = compileAstro("ul {\n  each items as item (item.id) {\n    li '{item.name}'\n  }\n}");
    expect(out).toContain('{Array.from(items ?? [], (item) => (');
    expect(out).toContain('<li>{item.name}</li>');
    expect(out).not.toContain('key=');
  });

  it('prints @html as set:html and @render children() as a slot', () => {
    expect(compileAstro('@html raw')).toBe('<Fragment set:html={raw} />\n');
    expect(compileAstro('@render children()')).toBe('<slot />\n');
    expect(compileAstro('@render header()')).toBe('<slot name="header" />\n');
    expect(compileAstro('@render row(item)')).toBe("<Fragment set:html={Astro.slots.render('row', [item])} />\n");
  });

  it('prints class:name as class:list', () => {
    expect(compileAstro('div.a class:on={x}')).toBe('<div class:list={[\'a\', { on: x }]}></div>\n');
  });

  it('passes Astro attributes through', () => {
    expect(compileAstro('Counter client:load set:html={h}')).toBe('<Counter client:load set:html={h} />\n');
  });

  it('turns a snippet of a component into a slot', () => {
    const out = compileAstro("Card {\n  snippet header() {\n    h1 'x'\n  }\n}");
    expect(out).toContain('<Fragment slot="header">');
  });

  it('prints doctype and comments', () => {
    expect(compileAstro('doctype html\n/* kept */')).toBe('<!DOCTYPE html>\n<!-- kept -->\n');
  });

  it.each([
    ['bind:value={v}', /'bind:value' is not supported by the 'astro' target/],
    ['onclick={fn}', /'onclick=\{…\}' is not supported by the 'astro' target/],
    ['use:act', /'use:act' is not supported/],
    ['ref={r}', /'ref' is not supported/],
    ['{@attach f}', /'\{@attach\}' is not supported/],
  ])('rejects %s on an element', (attr, message) => {
    expect(() => compileAstro(`div ${attr}`)).toThrow(message);
  });

  it('rejects key, @debug and a generic snippet', () => {
    expect(() => compileAstro("key x {\n  p 'a'\n}")).toThrow("'key' block is not supported");
    expect(() => compileAstro('@debug x')).toThrow("'@debug' is not supported");
    expect(() => compileAstro("snippet row<T>(a: T) {\n  p 'a'\n}")).toThrow(/generic snippet is not supported/);
  });

  it('rejects type arguments on a component', () => {
    expect(() => compileAstro('List<User> items={u}')).toThrow();
  });

  it('allows event props on a component', () => {
    expect(compileAstro('Button onclick={fn}')).toBe('<Button onclick={fn} />\n');
  });

  it('uses the indent option', () => {
    expect(compileAstro("div { p 'x' }", { indent: '    ' })).toBe('<div>\n    <p>x</p>\n</div>\n');
  });
});

describe('transformAstro', () => {
  const file = "---\nconst items = [1];\n---\n<h1>Title</h1>\n<template lang=\"braceml\">\n  ul {\n    each items as i {\n      li '{i}'\n    }\n  }\n</template>\n<style>p { color: red }</style>\n";

  it('returns null without a braceml template', () => {
    expect(transformAstro('---\n---\n<p>x</p>', '/a.astro')).toBeNull();
    expect(transformAstro('<template lang="other">x</template>', '/a.astro')).toBeNull();
  });

  it('keeps the frontmatter and the rest, and replaces the template', () => {
    const { code } = transformAstro(file, '/a.astro')!;
    expect(code.startsWith('---\nconst items = [1];\n---\n<h1>Title</h1>\n')).toBe(true);
    expect(code).toContain('<ul>');
    expect(code).toContain('<li>{i}</li>');
    expect(code).not.toContain('<template');
    expect(code.endsWith('<style>p { color: red }</style>\n')).toBe(true);
  });

  it('reads another lang', () => {
    const { code } = transformAstro('<template lang="bm">p \'x\'</template>', '/a.astro', { lang: 'bm' })!;
    expect(code).toContain('<p>x</p>');
  });

  it('maps a line of the markup to its BraceML source, also in a CRLF file', () => {
    for (const text of [file, file.replace(/\n/g, '\r\n')]) {
      const { code, map } = transformAstro(text, '/a.astro')!;
      const lines = code.split('\n');
      const line = lines.findIndex((l) => l.includes('<li>')) + 1;
      const pos = originalPositionFor(new TraceMap(map as never), { line, column: lines[line - 1].indexOf('<li>') });
      expect(pos.line).toBe(8);
    }
  });

  it('reports a template error at the line of the .astro file', () => {
    expect(() => transformAstro('---\n---\n<template lang="braceml">\n  p {x}\n</template>', '/a.astro')).toThrow(/a\.astro:4/);
  });
});

describe('the Vite plugin', () => {
  const plugin = vitePlugin();
  const run = (code: string, id: string) => plugin.transform.handler(code, id);
  const source = '<template lang="braceml">p \'x\'</template>';

  it('runs before Astro and only on .astro files', () => {
    expect(plugin.enforce).toBe('pre');
    expect(plugin.transform.order).toBe('pre');
    expect(run(source, '/a.astro')?.code).toContain('<p>x</p>');
    expect(run(source, '/a.astro?foo=1')?.code).toContain('<p>x</p>');
    expect(run(source, '/a.svelte')).toBeNull();
  });

  it("skips Astro's sub-requests and node_modules", () => {
    expect(run(source, '/a.astro?astro&type=style&index=0&lang.css')).toBeNull();
    expect(run(source, '/a.astro?astro')).toBeNull();
    expect(run(source, '/x/node_modules/pkg/a.astro')).toBeNull();
  });
});

describe('the integration', () => {
  it('adds the Vite plugin in astro:config:setup', async () => {
    const integration = braceml();
    expect(integration.name).toBe('@braceml/astro');
    let config: any;
    await integration.hooks['astro:config:setup']({ updateConfig: (c) => (config = c) });
    expect(config.vite.plugins).toHaveLength(1);
    expect((config.vite.plugins[0] as { name: string }).name).toBe('braceml-astro');
  });
});

describe('in a browser', () => {
  it('the entry that has compileAstro loads nothing of Node', () => {
    // what `import { compileAstro } from '@braceml/astro'` loads, without the plugin that is loaded later
    const seen = new Set<string>();
    const read = (file: string) => {
      if (seen.has(file)) return;
      seen.add(file);
      const code = readFileSync(file, 'utf8');
      for (const [, from] of code.matchAll(/^(?:import|export)\s[^'"]*?from\s*["']([^"']+)["']/gm)) {
        if (from.startsWith('.')) read(join(dirname(file), from));
        else expect(from, `${file} imports ${from}`).not.toMatch(/^node:|^(path|fs|url|module|crypto)$|\/node$/);
      }
    };
    read(join(dirname(fileURLToPath(import.meta.url)), '../dist/index.js'));
    expect(seen.size).toBeGreaterThan(0);
  });
});
