import { describe, expect, it } from 'vitest';
import { compileTemplate } from '@vue/compiler-sfc';
import { createSSRApp, h } from 'vue';
import { renderToString } from 'vue/server-renderer';
import { compileHtmlFunction } from '@braceml/html';
import { DOM_EVENTS, lint, parse } from '@braceml/core';
import { compileVue } from '@braceml/vue';
import { compileAngular } from '@braceml/angular';

// The rows of section 2.3 of docs/audit-2026-12-20.md that name Vue, each run with Vue's own compiler and renderer
// (work package 9 of docs/audit-2026-12-20-plan.md).

const vue = (source: string) => compileVue(source).trimEnd();

/** what Vue's template compiler says about the output */
const errors = (source: string) => compileTemplate({ source: compileVue(source), filename: 'x.vue', id: 'x' }).errors.map(String);

/** the page Vue renders for the template, without the comments that mark fragments */
async function render(source: string, data: Record<string, unknown> = {}, components: Record<string, object> = {}) {
  const template = compileVue(source);
  const app = createSSRApp({ template, components, setup: () => data });
  return (await renderToString(app)).replace(/<!--[^]*?-->/g, '');
}

/** a component that prints the props it receives as JSON */
const Badge = { props: ['online', 'once', 'only', 'label'], setup: (props: object) => () => h('i', JSON.stringify(props)) };

describe('Vue: an object key with a quote in it (class: and style: names)', () => {
  it('escapes a single quote in the name of a class: directive', async () => {
    expect(vue("div class:after:content-['*']={req} 'x'")).toBe(`<div :class="{ 'after:content-[\\'*\\']': req }">x</div>`);
    expect(errors("div class:after:content-['*']={req} 'x'")).toEqual([]);
    expect(await render("div class:after:content-['*']={req} 'x'", { req: true })).toBe('<div class="after:content-[&#39;*&#39;]">x</div>');
  });

  it('escapes a single quote in the name of a style: directive', async () => {
    expect(errors("div style:a-['b']={c} 'x'")).toEqual([]);
  });

  it('keeps the plain names as they are', () => {
    expect(vue('div class:on={x} class:w-1/2={y} class:a:b={z}')).toBe(`<div :class="{ on: x, 'w-1/2': y, 'a:b': z }"></div>`);
  });
});

describe('Vue: on… on a component (Q4)', () => {
  it('passes online={x} to a component as the prop online', async () => {
    expect(vue('Badge online={x}')).toBe('<Badge :online="x" />');
    expect(errors('Badge online={x}')).toEqual([]);
    expect(await render('Badge online={x}', { x: true }, { Badge })).toBe('<i>{&quot;online&quot;:true}</i>');
  });

  it('passes once and only as props', () => {
    expect(vue('Badge once={a} only={b}')).toBe('<Badge :once="a" :only="b" />');
  });

  it('keeps a DOM event name on a component an event', () => {
    expect(vue('Badge onclick={f} oninput={g} onkeydown={h} onmouseenter={i}')).toBe(
      '<Badge @click="f" @input="g" @keydown="h" @mouseenter="i" />',
    );
  });

  it('keeps every on… name on an HTML element an event', () => {
    expect(vue('button onclick={f} onlinex={g} onsave={h}')).toBe('<button @click="f" @linex="g" @save="h"></button>');
  });

  it('puts online in the object of several spreads, and leaves an event out of it', () => {
    expect(vue('Badge {...a} online={x} onclick={f} {...b}')).toBe('<Badge v-bind="{ ...a, online: x, ...b }" @click="f" />');
  });

  it('puts a prop in the object when the component has one spread too', () => {
    expect(errors('Badge {...a} online={x} {...b}')).toEqual([]);
  });

  it('keeps compositionstart and visibilitychange events, as Angular does', () => {
    expect(vue('Badge oncompositionstart={f} onvisibilitychange={g}')).toBe('<Badge @compositionstart="f" @visibilitychange="g" />');
  });

  // `Dialog onsave={f}` was `@save` before Q4 and is the prop `onsave` now, which Vue does not read as the listener of `save`
  it('warns that on + a name that is no DOM event is a prop, with the way to write the event', () => {
    const warnings = (source: string, target: 'vue' | 'angular' = 'vue') => lint(parse(source), source, { target }).map((d) => d.message);
    const [message, ...others] = warnings('Dialog onsave={f}');
    expect(others).toEqual([]);
    expect(message).toContain("'onsave'");
    expect(message).toContain('<Dialog>');
    expect(message).toContain('@save={handler}');
    expect(warnings("Badge online={x}\nBadge once={x}")).toHaveLength(2);
    const [located] = lint(parse('Dialog onsave={f}'), 'Dialog onsave={f}', { target: 'vue' });
    expect([located.line, located.column]).toEqual([1, 8]);
  });

  it('does not warn about an event, an HTML element, a static value, a spread or another target', () => {
    const warnings = (source: string, target: 'vue' | 'angular' | 'svelte' = 'vue') => lint(parse(source), source, { target }).length;
    expect(warnings('Dialog onclick={f} oncompositionstart={g}')).toBe(0);
    expect(warnings('button onsave={f}')).toBe(0);
    expect(warnings("Dialog onsave='x'")).toBe(0);
    expect(warnings('Dialog @save={f} {...rest}')).toBe(0);
    expect(warnings('Dialog onsave={f}', 'svelte')).toBe(0);
  });
});

describe('the DOM event names of Vue and Angular', () => {
  const names = [...DOM_EVENTS];

  it('are one list: every name is an event of a Vue component and of an Angular one', () => {
    expect(names.length).toBeGreaterThan(150);
    const notVue = names.filter((name) => vue(`Badge on${name}={f}`) !== `<Badge @${name}="f" />`);
    expect(notVue).toEqual([]);
    const notAngular = names.filter((name) => {
      try {
        compileAngular(`app-badge on${name}={f}`);
        return true;
      } catch {
        return false;
      }
    });
    expect(notAngular).toEqual([]);
  });

  it('hold only lower-case names', () => {
    expect(names.filter((name) => !/^[a-z]+$/.test(name))).toEqual([]);
  });
});

describe('Vue: svelte:element this="h{level}"', () => {
  it('reads an interpolated this as an expression', async () => {
    expect(vue('svelte:element this="h{level}" \'x\'')).toBe('<component :is="`h${level}`">x</component>');
    expect(errors('svelte:element this="h{level}" \'x\'')).toEqual([]);
    expect(await render('svelte:element this="h{level}" \'x\'', { level: 2 })).toBe('<h2>x</h2>');
  });

  it('keeps a plain this and an expression', async () => {
    expect(vue("svelte:element this=h1 'x'")).toBe('<component is="h1">x</component>');
    expect(vue("svelte:element this={tag} 'x'")).toBe('<component :is="tag">x</component>');
    expect(await render("svelte:element this={tag} 'x'", { tag: 'h3' })).toBe('<h3>x</h3>');
    expect(await render("svelte:element this=h1 'x'")).toBe('<h1>x</h1>');
  });
});

describe('Vue: each … else over an iterable', () => {
  const template = "ul {\n  each xs as x {\n    li '{x}'\n  } else {\n    li 'none'\n  }\n}";
  function* three() {
    yield 'a';
    yield 'b';
  }
  const custom = (...items: string[]) => ({ [Symbol.iterator]: () => items[Symbol.iterator]() });

  it('shows no else next to the items of a generator', async () => {
    expect(await render(template, { xs: three() })).toBe('<ul><li>a</li><li>b</li></ul>');
  });

  it('shows the else of an empty generator', async () => {
    expect(await render(template, { xs: (function* () {})() })).toBe('<ul><li>none</li></ul>');
  });

  it('shows no else next to the items of an iterator and of an iterable with no length', async () => {
    expect(await render(template, { xs: new Map([['k', 'v']]).keys() })).toBe('<ul><li>k</li></ul>');
    expect(await render(template, { xs: custom('a', 'b') })).toBe('<ul><li>a</li><li>b</li></ul>');
    expect(await render(template, { xs: custom() })).toBe('<ul><li>none</li></ul>');
  });

  it('reads the collection once', async () => {
    let reads = 0;
    const data = { get xs() { reads++; return three(); } };
    expect(await render(template, data)).toBe('<ul><li>a</li><li>b</li></ul>');
    expect(reads).toBe(1);
  });

  it('is accepted by Vue and still right for arrays, sets, maps, objects and numbers', async () => {
    expect(errors(template)).toEqual([]);
    expect(await render(template, { xs: ['a'] })).toBe('<ul><li>a</li></ul>');
    expect(await render(template, { xs: new Set(['a', 'b']) })).toBe('<ul><li>a</li><li>b</li></ul>');
    expect(await render(template, { xs: new Map([['k', 'v']]) })).not.toContain('none');
    expect(await render(template, { xs: { a: 1 } })).toBe('<ul><li>1</li></ul>');
    expect(await render(template, { xs: 2 })).toBe('<ul><li>1</li><li>2</li></ul>');
    expect(await render(template, { xs: 'ab' })).toBe('<ul><li>a</li><li>b</li></ul>');
    for (const empty of [[], new Set(), {}, 0, '', null, undefined]) expect(await render(template, { xs: empty })).toBe('<ul><li>none</li></ul>');
  });

  it('prints no TypeScript, which a template without lang="ts" could not read, and keeps the item type of an array', () => {
    const out = vue(template);
    expect(out).not.toMatch(/\bas\b|<[A-Z]/);
    expect(out).toContain('[].concat(Array.from(');
  });

  it('keeps the objects of an array and of a generator of objects', async () => {
    const each = "each users as u (u.name) {\n  li '{u.name}'\n} else {\n  li 'none'\n}";
    function* generator() {
      yield { name: 'a' };
      yield { name: 'b' };
    }
    expect(await render(each, { users: [{ name: 'a' }, { name: 'b' }] })).toBe('<li>a</li><li>b</li>');
    expect(await render(each, { users: generator() })).toBe('<li>a</li><li>b</li>');
    expect(await render(each, { users: [] })).toBe('<li>none</li>');
  });

  it('works inside another each … else, and with a key and several nodes', async () => {
    const nested = "each rows as row (row.id) {\n  dt '{row.k}'\n  each row.xs as x { dd '{x}' } else { dd 'none' }\n} else {\n  p 'empty'\n}";
    expect(errors(nested)).toEqual([]);
    const rows = [{ id: 1, k: 'one', xs: three() }, { id: 2, k: 'two', xs: [] }];
    expect(await render(nested, { rows })).toBe('<dt>one</dt><dd>a</dd><dd>b</dd><dt>two</dt><dd>none</dd>');
    expect(await render(nested, { rows: [] })).toBe('<p>empty</p>');
  });
});

describe('Vue: :class and :style next to class: and style: directives', () => {
  it('merges the Vue 3.4 shorthand :style with a style: directive and style={…}', async () => {
    expect(vue('div :style style:color={c}')).toBe('<div :style="[style, { color: c }]"></div>');
    expect(errors('div :style style:color={c}')).toEqual([]);
    expect(await render('div :style style:color={c}', { c: 'red', style: 'margin: 0' })).toBe('<div style="margin:0;color:red;"></div>');
    expect(errors('div v-bind:style style={a}')).toEqual([]);
  });

  it('says that the shorthand :class cannot join another class binding, as class is a reserved word', () => {
    for (const source of ['div :class class:on={x}', 'div v-bind:class class:on={x}', 'div class={a} :class']) {
      expect(() => vue(source)).toThrow(/':class' with no value can't join another class binding/);
    }
  });

  it('leaves the shorthand alone when nothing else binds the class or the style', () => {
    expect(vue('div :class')).toBe('<div :class></div>');
    expect(vue('div class="a" :style')).toBe('<div class="a" :style></div>');
    expect(vue('div class="a" :class style:color={c}')).toBe('<div class="a" :style="{ color: c }" :class></div>');
  });

  it('still merges :class="x" with a directive', () => {
    expect(vue('div :class="a" class:on={x}')).toBe('<div :class="[a, { on: x }]"></div>');
  });
});

describe('Vue: style between two spreads', () => {
  const data = { a: { style: 'color: blue; top: 1px' }, b: { style: 'margin: 0' } };

  it('renders the page the html target renders: the later spread wins', async () => {
    const source = 'div {...a} style="color: red" {...b}';
    expect(errors(source)).toEqual([]);
    const norm = (s: string) => s.replace(/\s+/g, '').replace(/;(?=")/g, '');
    expect(norm(await render(source, data))).toBe(norm(await compileHtmlFunction(source)(data)));
    expect(norm(await render(source, data))).toBe('<divstyle="margin:0"></div>');
  });

  it('puts the style between the spreads inside the merged object', () => {
    expect(vue('div {...a} style="color: red" {...b}')).toBe(`<div v-bind="{ ...a, style: 'color: red', ...b }"></div>`);
    expect(vue('div {...a} style={s} {...b}')).toBe('<div v-bind="{ ...a, style: s, ...b }"></div>');
  });

  it('keeps a style: directive after the spreads, so it wins', async () => {
    const source = 'div {...a} style="color: red" {...b} style:color="green"';
    expect(vue(source)).toBe(`<div v-bind="{ ...a, style: 'color: red', ...b }" :style="{ color: 'green' }"></div>`);
    expect(await render(source, data)).toContain('color:green');
  });

  it('does not change a style before the first or after the last spread', () => {
    expect(vue('div style="color: red" {...a} {...b}')).toBe('<div style="color: red" v-bind="{ ...a, ...b }"></div>');
    expect(vue('div {...a} {...b} style="color: red"')).toBe('<div v-bind="{ ...a, ...b }" style="color: red"></div>');
  });
});

describe('Vue: bind:value with a quoted value', () => {
  it('uses the variable that the quoted value names', async () => {
    expect(vue('input bind:value="foo"')).toBe('<input v-model="foo">');
    expect(vue('input bind:value="user.name"')).toBe('<input v-model="user.name">');
    expect(vue('input bind:checked="{ok}"')).toBe('<input v-model="ok">');
    expect(vue('input bind:value="{foo}"')).toBe('<input v-model="foo">');
    expect(errors('input bind:value="foo"')).toEqual([]);
    expect(await render('input bind:value="foo"', { foo: 'z' })).toBe('<input value="z">');
  });

  it('uses it on a component and for bind:this', () => {
    expect(vue('Comp bind:open="isOpen"')).toBe('<Comp v-model:open="isOpen" />');
    expect(vue('div bind:this="el"')).toBe('<div ref="el"></div>');
  });

  it('keeps the shorthand and the {expression}', () => {
    expect(vue('input bind:value')).toBe('<input v-model="value">');
    expect(vue('input bind:value={foo}')).toBe('<input v-model="foo">');
  });

  it('rejects a value that is text around an expression', () => {
    expect(() => vue('input bind:value="a{b}"')).toThrow(/bind:value/);
  });
});

describe('Vue: the @render hint', () => {
  it('does not suggest @const, which this target rejects', () => {
    let message = '';
    try {
      vue("Foo {\n  snippet row(a) { p '{a}' }\n}\n@render row(a + 1)");
    } catch (e) {
      message = (e as Error).message;
    }
    expect(message).toContain('must be variable names');
    expect(message).not.toContain('@const');
  });
});

describe('Vue: {{ in text', () => {
  it('prints a literal {{ so that Vue shows it', async () => {
    expect(errors("p 'a {{ b'")).toEqual([]);
    expect(await render("p 'a {{ b'")).toBe('<p>a {{ b</p>');
    expect(await render("p '{{'")).toBe('<p>{{</p>');
  });

  it('keeps an interpolation next to it', async () => {
    expect(await render("p '{x} {{'", { x: 1 })).toBe('<p>1 {{</p>');
  });

  it('leaves the text of v-pre as written', () => {
    expect(vue("p v-pre 'a {{ b'")).toBe('<p v-pre>a {{ b</p>');
  });
});
