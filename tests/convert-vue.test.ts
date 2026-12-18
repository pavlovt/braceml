import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { sameVueMarkup, UnsupportedError, vueToBraceml } from '@braceml/convert/vue';
import { transformVue } from '@braceml/vue/vite';

const template = (markup: string, script = '') => `${script}<template>\n${markup}\n</template>\n`;

/** converts, compiles back and compares, as `braceml migrate` does */
function roundTrip(source: string): { braceml: string; same: boolean } {
  const braceml = vueToBraceml(source)!;
  const back = transformVue(braceml, 'x.vue')!.code;
  return { braceml, same: sameVueMarkup(source, back) };
}

describe('vueToBraceml', () => {
  it('converts elements, attributes, text and expressions, and keeps script and style', () => {
    const source = [
      '<script setup>',
      'let name = "x";',
      '</script>',
      '',
      '<template>',
      '  <div class="card" :class="{ big }" :id="id" @click="go" v-model="name" v-bind="rest" v-show="ok" disabled>',
      '    Hello {{ name }}! <b>bold</b> and <a href="/x">link</a>.',
      '    <input type="text" />',
      '    <p>Text</p>',
      '  </div>',
      '</template>',
      '',
      '<style>',
      'p { color: red }',
      '</style>',
      '',
    ].join('\n');
    const { braceml, same } = roundTrip(source);
    expect(same).toBe(true);
    expect(braceml.startsWith('<script setup>\nlet name = "x";\n</script>\n\n<template lang="braceml">\n')).toBe(true);
    expect(braceml).toContain('onclick={go}');
    expect(braceml).toContain('bind:value={name}');
    expect(braceml).toContain('v-show="ok"');
    expect(braceml).toContain("p 'Text'");
    expect(braceml.endsWith('</template>\n\n<style>\np { color: red }\n</style>\n')).toBe(true);
  });

  it('converts v-if chains, v-for and template wrappers', () => {
    const source = template(
      [
        '<p v-if="a">y</p>',
        '<p v-else-if="b">z</p>',
        '<template v-else><i>w</i><b>x</b></template>',
        '<ul>',
        '  <li v-for="(item, i) in items" :key="item.id">{{ i }}: {{ item }}</li>',
        '  <template v-for="[id, label] in rows" :key="id"><dt>{{ id }}</dt><dd>{{ label }}</dd></template>',
        '</ul>',
        '<!-- note -->',
      ].join('\n'),
    );
    const { braceml, same } = roundTrip(source);
    expect(braceml).toContain('each items as item, i (item.id)');
    expect(same).toBe(true);
  });

  it('converts slots to snippets and @render', () => {
    const source = template(
      [
        '<DataTable :rows="rows">',
        '  <template #header><th>Name</th></template>',
        '  <template #row="{ item, index }"><td>{{ index }}: {{ item.name }}</td></template>',
        '  <template #default><p>Default</p></template>',
        '</DataTable>',
        '<footer><slot /><slot name="actions" v-bind="{ item, index }" /></footer>',
      ].join('\n'),
    );
    const { braceml, same } = roundTrip(source);
    expect(braceml).toContain('snippet row(item, index)');
    expect(braceml).toContain('@render actions(item, index)');
    expect(same).toBe(true);
  });

  it('keeps text with quotes and backslashes', () => {
    expect(roundTrip(template(`<p>It's "quoted" \\ and {{ 'a\\'b' }}</p>`)).same).toBe(true);
  });

  it('returns null without a template or when the file is already BraceML', () => {
    expect(vueToBraceml('<script setup>let a = 1</script>\n')).toBeNull();
    expect(vueToBraceml(`<template lang="braceml">\n  p 'x'\n</template>\n`)).toBeNull();
    expect(vueToBraceml('<template lang="pug">\np x\n</template>\n')).toBeNull();
  });

  it('reports what it does not convert', () => {
    expect(() => vueToBraceml(template('<pre>\n  keeps\n</pre>'))).toThrow('whitespace');
    expect(() => vueToBraceml(template('<component :is="tag" />'))).toThrow(UnsupportedError);
    expect(() => vueToBraceml(template('<p v-else>x</p>'))).toThrow('must follow');
    expect(() => vueToBraceml(template('<p>a { b</p>'))).toThrow('brace');
    expect(() => vueToBraceml(template('<Card><template #x="props">a</template></Card>'))).toThrow('slot props');
  });

  it('is told apart by sameVueMarkup when the template differs', () => {
    expect(sameVueMarkup(template('<p>a</p>'), template('<p>a</p>\n'))).toBe(true);
    expect(sameVueMarkup(template('<p>a  b</p>'), template('<p>a b</p>'))).toBe(true);
    expect(sameVueMarkup(template('<p>a</p>'), template('<p>b</p>'))).toBe(false);
    expect(sameVueMarkup(template('<p class="a">x</p>'), template('<p class="b">x</p>'))).toBe(false);
    expect(sameVueMarkup(template('<p v-if="a">x</p>'), template('<p v-if="b">x</p>'))).toBe(false);
  });
});

describe('the fixtures as a corpus', () => {
  it('converts each expected.vue, and what converts compiles back to the same template', () => {
    const root = fileURLToPath(new URL('../spec/fixtures/', import.meta.url));
    const failures: string[] = [];
    let converted = 0;
    for (const name of readdirSync(root)) {
      const file = join(root, name, 'expected.vue');
      if (!existsSync(file) || existsSync(join(root, name, 'vue.no-compile'))) continue;
      const source = template(readFileSync(file, 'utf8').trimEnd());
      try {
        const out = vueToBraceml(source);
        if (out === null) continue;
        converted++;
        const back = transformVue(out, 'x.vue')!.code;
        if (!sameVueMarkup(source, back)) failures.push(`${name}: differs`);
      } catch (error) {
        if (!(error instanceof UnsupportedError)) failures.push(`${name}: ${(error as Error).message.split('\n')[0]}`);
      }
    }
    expect(failures).toEqual([]);
    expect(converted).toBeGreaterThan(20);
  });
});

describe('vue whitespace in pre and textarea', () => {
  it('refuses text with whitespace in an element nested in pre', () => {
    expect(() => vueToBraceml(template('<pre><code>a\n  b</code></pre>'))).toThrow('whitespace');
    expect(roundTrip(template('<pre><code>x y</code></pre>')).same).toBe(true);
  });

  it('compares whitespace inside pre and textarea exactly, and elsewhere loosely', () => {
    expect(sameVueMarkup(template('<pre><code>a\n  b</code></pre>'), template('<pre><code>a b</code></pre>'))).toBe(false);
    expect(sameVueMarkup(template('<pre>a\n b</pre>'), template('<pre>a b</pre>'))).toBe(false);
    expect(sameVueMarkup(template('<div> a\n b </div>'), template('<div>a b</div>'))).toBe(true);
  });
});

describe('vue :key and <slot> with directives', () => {
  it('reports an empty :key as unsupported, not as a crash', () => {
    expect(() => vueToBraceml(template('<ul><li v-for="x in xs" :key="">{{ x }}</li></ul>'))).toThrow(UnsupportedError);
    expect(() => vueToBraceml(template('<ul><li v-for="x in xs" :key>{{ x }}</li></ul>'))).toThrow(UnsupportedError);
  });

  it('writes <slot v-if> and <slot v-for> as @render', () => {
    const { braceml, same } = roundTrip(template('<slot v-if="a" name="x" />'));
    expect(braceml).toContain('@render x()');
    expect(braceml).not.toMatch(/^\s*slot\b/m);
    expect(same).toBe(true);
    expect(roundTrip(template('<slot v-for="n in ns" />')).braceml).toContain('@render children()');
  });
});

describe('the space inside an element BraceML prints inline (vue)', () => {
  it('round trips a line break between two v-if elements inside text', () => {
    const source = template('<p>You<b v-if="a">x</b>\n<b v-if="b">y</b></p>');
    expect(roundTrip(source).same).toBe(true);
  });

  it('round trips a line break between two elements inside an element with text', () => {
    expect(roundTrip(template('<p>a <b><i>x</i>\n<i>y</i></b></p>')).same).toBe(true);
    expect(roundTrip(template('<p>a <i>x</i> <i>y</i></p>')).same).toBe(true);
  });
});

describe('a line break that separates statements in an expression', () => {
  const handler = (body: string) => template(`<button @click="${body}">x</button>`);

  it('is not joined into one line: the file is refused', () => {
    expect(() => vueToBraceml(handler('() => {\n  a = 1\n  b = true\n}'))).toThrow(UnsupportedError);
    expect(() => vueToBraceml(handler('a = 1\nb = true'))).toThrow('statements');
    expect(() => vueToBraceml(template('<p>{{ f(() => {\n  a = 1\n  b = 2\n}) }}</p>'))).toThrow(UnsupportedError);
  });

  it('is seen by the comparison', () => {
    expect(sameVueMarkup(handler('() => {\n  a = 1\n  b = true\n}'), handler('() => { a = 1 b = true }'))).toBe(false);
    expect(sameVueMarkup(handler('() => {\n  a = 1\n  b = true\n}'), handler('() => {\n  a = 1\n\n b = true\n}'))).toBe(true);
    expect(sameVueMarkup(template('<p>{{ f(() => {\n  a = 1\n  b = 2\n}) }}</p>'), template('<p>{{ f(() => { a = 1 b = 2 }) }}</p>'))).toBe(false);
  });

  it('still joins a line break that continues the expression', () => {
    const source = handler('save({\n  id: s.id,\n  open: true,\n})');
    const { braceml, same } = roundTrip(source);
    expect(braceml).toContain('onclick={save({ id: s.id, open: true, })}');
    expect(same).toBe(true);
    expect(roundTrip(handler('a = 1;\nb = true')).same).toBe(true);
    expect(roundTrip(template('<p v-if="a &&\n  b">x</p>')).same).toBe(true);
    expect(roundTrip(template('<p v-if="a\n  ? b\n  : c">x</p>')).same).toBe(true);
    expect(roundTrip(template('<p v-if="a\n  && b">x</p>')).same).toBe(true);
  });
});

describe('an expression over several lines with a string or a comment', () => {
  const attribute = (value: string) => template(`<div :style="${value}">x</div>`);

  it('is joined in an attribute when no line break is inside a string', () => {
    const source = attribute("{\n  top: `${y}px`,\n  'z-index': 2,\n  background: 'url(http://x/a.png)',\n}");
    const { braceml, same } = roundTrip(source);
    expect(braceml).toContain("style={{ top: `${y}px`, 'z-index': 2, background: 'url(http://x/a.png)', }}");
    expect(same).toBe(true);
  });

  it('is joined in an interpolation', () => {
    const source = template("<p>{{\n  ok ? $t('a') : $t('b')\n}} and {{ $t('x', {\n  date: f(d),\n}) }}</p>");
    const { braceml, same } = roundTrip(source);
    expect(braceml).toContain("{ok ? $t('a') : $t('b')}");
    expect(braceml).toContain("{$t('x', { date: f(d), })}");
    expect(same).toBe(true);
  });

  it('is joined in the head of a v-if and a v-for', () => {
    const source = template("<p v-if=\"a === 'x' &&\n  b\">y</p><ul><li v-for=\"i in f('a',\n  'b')\" :key=\"i + ':'\n  + i\">{{ i }}</li></ul>");
    const { braceml, same } = roundTrip(source);
    expect(braceml).toContain("if a === 'x' && b {");
    expect(braceml).toContain("each f('a', 'b') as i (i + ':' + i) {");
    expect(same).toBe(true);
  });

  it('keeps the spaces inside a string', () => {
    const source = template("<p :title=\"f('a  b',\n  'c')\">{{ g('d  e',\n  1) }}</p>");
    const { braceml, same } = roundTrip(source);
    expect(braceml).toContain("title={f('a  b', 'c')}");
    expect(braceml).toContain("{g('d  e', 1)}");
    expect(same).toBe(true);
  });

  it('reads // inside a string as text and a // comment as a comment', () => {
    expect(roundTrip(template("<a :href=\"u ||\n  'http://x/y'\">x</a>")).same).toBe(true);
    expect(() => vueToBraceml(attribute('{\n  a: 1, // why\n  b: 2,\n}'))).toThrow('comment');
    expect(() => vueToBraceml(template('<p>{{ a /* c\n  d */ +\n  b }}</p>'))).toThrow('comment');
  });

  it('joins a block comment that is on one line', () => {
    const { braceml, same } = roundTrip(template('<p>{{ a /* c */ +\n  b }}</p>'));
    expect(braceml).toContain('{a /* c */ + b}');
    expect(same).toBe(true);
    expect(() => vueToBraceml(template("<button @click=\"a = 1 /* c */\n  b = 2\">x</button>"))).toThrow('statements');
    expect(() => vueToBraceml(template("<button @click=\"a = 1\n  /* c */ b = 2\">x</button>"))).toThrow('statements');
  });

  it('refuses a string with a line continuation as a string, not as statements', () => {
    expect(() => vueToBraceml(template("<p :title=\"f('a\\\n  b')\">x</p>"))).toThrow('string');
  });

  it('refuses a template literal over lines, which a join would change', () => {
    expect(() => vueToBraceml(attribute('`a\n  b`'))).toThrow('over several lines');
    expect(() => vueToBraceml(template('<p>{{ `a\n  b` }}</p>'))).toThrow(UnsupportedError);
  });

  it('still refuses a line break that separates statements, with strings around it', () => {
    const handler = (body: string) => template(`<button @click="${body}">x</button>`);
    expect(() => vueToBraceml(handler("a = 'x'\nb = 'y'"))).toThrow('statements');
    // a postfix ++ or -- ends a statement at a line break
    expect(() => vueToBraceml(handler("count++\n  msg = 'x'"))).toThrow('statements');
    expect(() => vueToBraceml(handler('count--\n  b = 2'))).toThrow('statements');
    expect(roundTrip(handler('count++;\n  b = 2')).same).toBe(true);
    expect(() => vueToBraceml(template("<p>{{ f(() => {\n  a = 'x'\n  b = 'y'\n}) }}</p>"))).toThrow('statements');
  });

  it('compares the whitespace inside a string exactly', () => {
    expect(sameVueMarkup(attribute("{ a: 'x  y' }"), attribute("{ a: 'x y' }"))).toBe(false);
    expect(sameVueMarkup(template("<p>{{ f('x  y') }}</p>"), template("<p>{{ f('x y') }}</p>"))).toBe(false);
    expect(sameVueMarkup(attribute('{ a: `x\n y` }'), attribute('{ a: `x y` }'))).toBe(false);
    expect(sameVueMarkup(attribute("{\n  a: 'x',\n  b: 'y'\n}"), attribute("{ a: 'x', b: 'y' }"))).toBe(true);
    expect(sameVueMarkup(attribute("{\n  a: 'x',\n  b: 'y'\n}"), attribute("{ a: 'x', b: 'z' }"))).toBe(false);
  });
});

describe('a component event is written so that it compiles back to the same listener', () => {
  it('keeps a camelCase, kebab-case and namespaced event as Vue writes it', () => {
    for (const event of ['pageChanged', 'page-changed', 'update:modelValue', 'update:model-value', 'Click']) {
      for (const tag of ['Pager', 'div']) {
        const { braceml, same } = roundTrip(template(`<${tag} @${event}="x = $event"></${tag}>`));
        expect(braceml).not.toContain(`on${event}`);
        expect(same, `${tag} @${event}: ${braceml}`).toBe(true);
      }
    }
  });

  it('still writes a lower-case event as onclick', () => {
    const { braceml, same } = roundTrip(template('<Pager @click="go" /><button @click="go">x</button>'));
    expect(braceml).toContain('onclick={go}');
    expect(same).toBe(true);
  });

  it('is told apart by sameVueMarkup from a prop of another name', () => {
    expect(sameVueMarkup(template('<Pager @pageChanged="x" />'), template('<Pager :onpageChanged="x" />'))).toBe(false);
  });
});

describe('slot props written without the spaces the target prints', () => {
  it('round trips #name="{a, b}" on a component and v-bind="{a,b}" on a slot', () => {
    const source = template(
      '<Popup><template #trigger="{toggle, open}"><button @click="toggle">{{ open }}</button></template><template #row="{item,index}"><i>{{ item }}</i></template></Popup>\n<slot name="x" v-bind="{a,b}" />',
    );
    const { braceml, same } = roundTrip(source);
    expect(braceml).toContain('snippet trigger(toggle, open)');
    expect(same).toBe(true);
  });

  it('compares the names, not the spaces', () => {
    const slot = (props: string) => template(`<Popup><template #t="${props}"><i /></template></Popup>`);
    expect(sameVueMarkup(slot('{toggle, open}'), slot('{ toggle, open }'))).toBe(true);
    expect(sameVueMarkup(slot('{toggle,open}'), slot('{ toggle , open }'))).toBe(true);
    expect(sameVueMarkup(slot('{a, b}'), slot('{a, c}'))).toBe(false);
    expect(sameVueMarkup(slot('{a, b}'), slot('{b, a}'))).toBe(false);
    const outlet = (props: string) => template(`<slot name="x" v-bind="${props}" />`);
    expect(sameVueMarkup(outlet('{a,b}'), outlet('{ a, b }'))).toBe(true);
    expect(sameVueMarkup(outlet('{a, b}'), outlet('{a, c}'))).toBe(false);
  });
});

describe('class and style next to v-bind="obj"', () => {
  it('round trips the :class that the target prints before the object', () => {
    const source = template('<input :id="inputId" ref="r" v-bind="{ ...$attrs, ...b }" :class="c" :disabled="d" @input="h">');
    expect(roundTrip(source).same).toBe(true);
    expect(roundTrip(template('<input v-bind="rest" :style="s" class="a">')).same).toBe(true);
  });

  it('does not move other attributes across v-bind, where the later one wins', () => {
    const page = (markup: string) => template(`<input ${markup}>`);
    expect(sameVueMarkup(page('v-bind="o" :class="c"'), page(':class="c" v-bind="o"'))).toBe(true);
    expect(sameVueMarkup(page('v-bind="o" :style="s"'), page(':style="s" v-bind="o"'))).toBe(true);
    expect(sameVueMarkup(page('v-bind="o" class="a"'), page('class="a" v-bind="o"'))).toBe(true);
    expect(sameVueMarkup(page('v-bind="o" :id="i"'), page(':id="i" v-bind="o"'))).toBe(false);
    expect(sameVueMarkup(page('v-bind="o" :title="i"'), page(':title="i" v-bind="o"'))).toBe(false);
    expect(sameVueMarkup(page('v-bind="o" :class="c"'), page(':class="d" v-bind="o"'))).toBe(false);
  });
});

describe('text right next to an element in a block body', () => {
  const sources = [
    '<template v-for="(t, k) in xs" :key="k">{{ t }}<br></template>',
    '<template v-for="(part, i) in parts" :key="i"><wbr v-if="i > 0">{{ part }}</template>',
    '<template v-if="a">a<b>x</b></template>',
    '<template v-else-if="a">a<!-- c --></template>',
    '<Card><template #x="{ a }">{{ a }}<b>x</b></template></Card>',
    'a<b>x</b>',
  ];

  it('is refused with what to do, because a block body prints one node per line, which adds a space', () => {
    for (const markup of sources) {
      const source = template(markup.startsWith('<template v-else-if') ? `<p v-if="b">y</p>${markup}` : markup);
      expect(() => vueToBraceml(source), markup).toThrow(UnsupportedError);
      expect(() => vueToBraceml(source), markup).toThrow('Keep the file as it is');
    }
  });

  it('converts it when there is a space or a line break between them, or when an element holds them', () => {
    for (const markup of [
      '<template v-for="t in xs">{{ t }} <br></template>',
      '<template v-for="t in xs">{{ t }}\n<br></template>',
      '<template v-if="a">a <b>x</b></template>',
      '<template v-if="a"><b>x</b>\na</template>',
      '<template v-if="a"><span>{{ t }}<br></span></template>',
      '<span v-for="t in xs">{{ t }}<br></span>',
      '<p>a<b>x</b></p>',
    ]) {
      expect(roundTrip(template(markup)).same, markup).toBe(true);
    }
  });
});

describe('a comment between the branches of a v-if chain, and v-for on a branch', () => {
  it('converts a comment between v-if and v-else-if or v-else: Vue puts it in the next branch', () => {
    const markup = '<p v-if="a">a</p>\n<!-- second -->\n<p v-else-if="b">b</p>\n<!-- last -->\n<p v-else>c</p>';
    const { braceml, same } = roundTrip(template(markup));
    expect(same).toBe(true);
    expect(braceml).toContain('else if b {');
  });

  it('keeps a comment after the chain where it is', () => {
    const { braceml, same } = roundTrip(template('<p v-if="a">a</p>\n<!-- after -->\n<p>b</p>'));
    expect(same).toBe(true);
    expect(braceml.indexOf('after')).toBeGreaterThan(braceml.indexOf('}'));
  });

  it('still refuses a v-else that follows no v-if', () => {
    expect(() => vueToBraceml(template('<p>a</p>\n<!-- c -->\n<p v-else>b</p>'))).toThrow("must follow an element with 'v-if'");
    expect(() => vueToBraceml(template('<p v-if="a">a</p>\ntext\n<p v-else>b</p>'))).toThrow(UnsupportedError);
  });

  it('writes v-if with v-for, and v-else with v-for, as an if around an each', () => {
    for (const markup of [
      '<li v-for="x in xs" :key="x" v-if="ok">{{ x }}</li>',
      '<p v-if="a">a</p>\n<button v-for="(x, i) in xs" v-else :key="x" @click="go(i)">{{ x }}</button>',
      '<template v-if="a"><i>x</i></template>\n<template v-for="x in xs" v-else-if="b" :key="x"><b>{{ x }}</b></template>',
    ]) {
      const { braceml, same } = roundTrip(template(markup));
      expect(same, braceml).toBe(true);
      expect(braceml).toMatch(/if [\s\S]*each/);
    }
  });

  it('leaves a slot template with a v-if: the target takes a snippet only as a direct child of a component', () => {
    expect(() => vueToBraceml(template('<Card><template v-if="a" #hint><i>x</i></template></Card>'))).toThrow('A <template> with a directive and other attributes is not supported');
  });
});
