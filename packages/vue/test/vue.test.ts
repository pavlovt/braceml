import { describe, expect, it } from 'vitest';
import { TraceMap, originalPositionFor } from '@jridgewell/trace-mapping';
import { createSSRApp } from 'vue';
import { renderToString } from 'vue/server-renderer';
import { compileVue } from '@braceml/vue';
import { transformVue } from '@braceml/vue/vite';

const vue = (source: string) => compileVue(source).trimEnd();

describe('compileVue', () => {
  it('puts v-for and v-if on a <template> when a branch has several nodes', () => {
    expect(vue("each xs as x (x.id) {\n  dt '{x.k}'\n  dd '{x.v}'\n}")).toBe(
      '<template v-for="x in xs" :key="x.id">\n  <dt>{{ x.k }}</dt>\n  <dd>{{ x.v }}</dd>\n</template>',
    );
  });

  it('uses a <template> when the element already has a v-if', () => {
    expect(vue('if a { p v-if="b" }')).toBe('<template v-if="a">\n  <p v-if="b"></p>\n</template>');
  });

  it('shows the else branch of each only when an array, iterable, object or number is empty', async () => {
    const template = compileVue("ul {\n  each xs as x {\n    li '{x}'\n  } else {\n    li 'none'\n  }\n}");
    const render = (xs: unknown) =>
      renderToString(createSSRApp({ template, data: () => ({ xs }) })).then((html) => html.replace(/<!--[^]*?-->/g, ''));
    expect(await render(['a'])).toBe('<ul><li>a</li></ul>');
    expect(await render(new Set(['a', 'b']))).toBe('<ul><li>a</li><li>b</li></ul>');
    expect(await render(new Map([['k', 'v']]))).not.toContain('none');
    expect(await render({ a: 1 })).toBe('<ul><li>1</li></ul>');
    expect(await render(2)).toBe('<ul><li>1</li><li>2</li></ul>');
    for (const empty of [[], new Set(), {}, 0, null, undefined]) expect(await render(empty)).toBe('<ul><li>none</li></ul>');
  });

  it('reads the collection once, in the call that gives the loop and the empty check their value', () => {
    const out = vue("each xs.filter(f) as x { p } else { p 'none' }");
    expect(out.match(/xs\.filter\(f\)/g)).toHaveLength(1);
    expect(out).toContain('(xs.filter(f))]">');
    expect(out).toContain('<p v-for="x in $each"></p>');
    expect(out).toContain(`<p v-if="!(typeof $each === 'number' ? $each : Object($each).length ?? Object($each).size ?? Object.keys(Object($each)).length)">none</p>`);
  });

  it('prints a style written after a spread, and style directives, after v-bind', async () => {
    const data = { o: { class: 'y', style: { color: 'blue' } }, s: { margin: '0' } };
    const run = (tpl: string) => {
      const template = compileVue(tpl).trim();
      return renderToString(createSSRApp({ template, data: () => data })).then((html) => ({
        template,
        html: html.replace(/<!--[^]*?-->/g, ''),
      }));
    };
    let r = await run('div {...o} style="color: red"');
    expect(r.template).toBe('<div v-bind="o" style="color: red"></div>');
    expect(r.html).toBe('<div class="y" style="color:red;"></div>');
    r = await run('div style:color="red" {...o}');
    expect(r.template).toBe('<div v-bind="o" :style="{ color: \'red\' }"></div>');
    expect(r.html).toContain('color:red;');
    expect(r.html).not.toContain('blue');
    r = await run('div style="margin: 0" {...o} style:color="red"');
    expect(r.template).toBe('<div style="margin: 0" v-bind="o" :style="{ color: \'red\' }"></div>');
    expect(r.html).toContain('margin:0;color:red;');
    expect((await run('div {...o} style={s}')).template).toBe('<div v-bind="o" :style="s"></div>');
    expect((await run('div style="color: red" {...o}')).template).toBe('<div style="color: red" v-bind="o"></div>');
  });

  it('merges class and style directives into bindings', () => {
    expect(vue('p.a class={c} class:is-on={on} style:--gap="{g}px"')).toBe(
      `<p class="a" :class="[c, { 'is-on': on }]" :style="{ '--gap': \`\${g}px\` }"></p>`,
    );
  });

  it('binds component props with v-model:name', () => {
    expect(vue('Dialog bind:open={show}')).toBe('<Dialog v-model:open="show" />');
  });

  it('passes a snippet named children as the default slot', () => {
    expect(vue("Card {\n  snippet children() {\n    p 'x'\n  }\n}")).toContain('<template #default>');
  });

  it.each([
    ['snippet row() { p }', "A snippet is only supported as a direct child of a component in the 'vue' target"],
    ['key k { p\n p }', "A 'key' block must contain exactly one element in the 'vue' target"],
    ['if a { @const b = a }', "'@const' is not supported by the 'vue' target. Use a computed value in <script setup>"],
    ['@debug x', "'@debug' is not supported by the 'vue' target"],
    ['await p { }', "'await' block is not supported by the 'vue' target. Use <Suspense>"],
    ['div use:tip', "'use:tip' is not supported by the 'vue' target. Use a custom directive (v-name)"],
    ['div transition:fade', "'transition:fade' is not supported by the 'vue' target. Use <Transition>"],
    ['div bind:clientWidth={w}', "'bind:clientWidth' is not supported by the 'vue' target"],
    ['@render row(items[0])', "'@render' arguments must be variable names in the 'vue' target"],
    ['svelte:head { title }', "<svelte:head> is not supported by the 'vue' target"],
  ])('reports %s', (source, message) => {
    expect(() => compileVue(source)).toThrow(message);
  });
});

describe('vite plugin', () => {
  const file = [
    '<script setup>',
    "const items = ['a'];",
    '</script>',
    '',
    '<template lang="braceml">',
    '  ul {',
    "    each items as item { li '{item}' }",
    '  }',
    '</template>',
    '',
    '<style scoped>li { color: red; }</style>',
  ].join('\n');

  it('replaces <template lang="braceml"> with compiled markup and keeps the rest', () => {
    const result = transformVue(file, '/src/List.vue')!;
    expect(result.code).toBe(
      [
        '<script setup>',
        "const items = ['a'];",
        '</script>',
        '',
        '<template>',
        '<ul>',
        '  <li v-for="item in items">{{ item }}</li>',
        '</ul>',
        '</template>',
        '',
        '<style scoped>li { color: red; }</style>',
      ].join('\n'),
    );
  });

  it('maps generated lines back to the .vue file', () => {
    const { code, map } = transformVue(file, '/src/List.vue')!;
    const line = code.split('\n').findIndex((l) => l.includes('v-for')) + 1;
    const pos = originalPositionFor(new TraceMap(map), { line, column: 2 });
    expect(pos.line).toBe(7);
  });

  it('reports errors at their line in the .vue file', () => {
    expect(() => transformVue('<template lang="braceml">\n  p {name}\n</template>', '/src/Bad.vue')).toThrow(/Bad\.vue:2/);
  });

  it('leaves files without a BraceML template alone', () => {
    expect(transformVue('<template><p>hi</p></template>', '/src/Plain.vue')).toBeNull();
  });

  describe('finding the templates', () => {
    const T = '<template lang="braceml">';
    const run = (src: string) => transformVue(src, 'A.vue')?.code;

    it('ends a block at the </template> where a node could start', () => {
      expect(run(`${T}\n  // old </template>\n  p 'x'\n</template>\n`)).toBe('<template>\n<p>x</p>\n</template>\n');
    });

    it('leaves a block inside an HTML comment alone', () => {
      expect(run(`<!-- old: ${T} -->\n${T}\n  p 'x'\n</template>\n`)).toBe(
        `<!-- old: ${T} -->\n<template>\n<p>x</p>\n</template>\n`,
      );
    });

    it('throws for a block without </template>', () => {
      expect(() => run(`${T}\n  p 'x'\n`)).toThrow(/Missing '<\/template>'.*A\.vue:1:1/);
    });

    it('leaves an opening tag written in a custom block alone', () => {
      const src = `${T}\n  p 'x'\n</template>\n<docs>\nWrite ${T} in a file.\n</docs>\n`;
      expect(run(src)).toBe(`<template>\n<p>x</p>\n</template>\n<docs>\nWrite ${T} in a file.\n</docs>\n`);
      expect(run(`<docs>\nWrite ${T} in a file.\n</docs>\n`)).toBeUndefined();
    });
  });
});
