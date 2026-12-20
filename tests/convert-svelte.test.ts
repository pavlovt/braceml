import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { differOnlyInTextSpacing, sameSvelteMarkup, spacingDifferenceAt, svelteToBraceml, UnsupportedError } from '@braceml/convert/svelte';
import { compileSvelteFile } from '@braceml/svelte';

/** converts, compiles back and compares, as `braceml migrate` does */
function roundTrip(source: string): { braceml: string; same: boolean } {
  const braceml = svelteToBraceml(source)!;
  const back = compileSvelteFile(braceml)!.code;
  return { braceml, same: sameSvelteMarkup(source, back) };
}

describe('svelteToBraceml', () => {
  it('converts elements, attributes, text and expressions, and keeps script and style', () => {
    const source = [
      '<script>',
      '  let name = "x";',
      '</script>',
      '',
      '<div class="card {big ? "big" : ""}" {id} onclick={() => name = "y"} bind:value={name} {...rest} disabled>',
      '  Hello {name}! <b>bold</b> and <a href="/x">link</a>.',
      '  <input type="text" />',
      '  <p>Text</p>',
      '</div>',
      '',
      '<style>',
      '  p { color: red }',
      '</style>',
      '',
    ].join('\n');
    const { braceml, same } = roundTrip(source);
    expect(same).toBe(true);
    expect(braceml.startsWith('<script>\n  let name = "x";\n</script>\n\n<template lang="braceml">\n')).toBe(true);
    expect(braceml).toContain('id={id}');
    expect(braceml).toContain("p 'Text'");
    expect(braceml.endsWith('</template>\n\n<style>\n  p { color: red }\n</style>\n')).toBe(true);
  });

  it('converts blocks, snippets and special tags', () => {
    const source = [
      '{#if a}<p>y</p>{:else if b}z{:else}w{/if}',
      '{#each xs as { id }, i (id)}<i>{i}</i>{:else}none{/each}',
      '{#await p}wait{:then v}{v}{:catch e}{e}{/await}',
      '{#key k}<span>k</span>{/key}',
      '{#snippet row(x, { y })}<li>{x}</li>{/snippet}',
      '{@render row(1)}',
      '{@html h}',
      '{#if a}{@const q = 1}<b>{q}</b>{/if}',
      '{#each xs as x}{const t = $derived(x.a)}<b>{t}</b>{/each}',
      '{@debug a, b}',
      '<!-- note -->',
      '<svelte:element this={tag} class="a">x</svelte:element>',
      '<Foo.Bar x="1">child</Foo.Bar>',
      '<svelte:head><title>T</title></svelte:head>',
    ].join('\n');
    expect(roundTrip(source).same).toBe(true);
  });

  it('keeps the spaces inside a string in an expression in text', () => {
    const { braceml, same } = roundTrip("<p>{f('a  b')}</p>\n");
    expect(braceml).toContain("{f('a  b')}");
    expect(same).toBe(true);
  });

  it('keeps text with quotes and backslashes', () => {
    expect(roundTrip(`<p>It's "quoted" \\ and {'a\\'b'}</p>`).same).toBe(true);
  });

  it('returns null without markup or when the file is already BraceML', () => {
    expect(svelteToBraceml('<script>let a = 1</script>\n')).toBeNull();
    expect(svelteToBraceml(`<template lang="braceml">\n  p 'x'\n</template>\n`)).toBeNull();
  });

  it('reports what it does not convert', () => {
    expect(() => svelteToBraceml('<pre>\n  keeps\n</pre>')).toThrow('whitespace');
    expect(() => svelteToBraceml('<p>x</p><script>a</script><p>y</p>')).toThrow('between the markup');
  });

  it('leaves a comment before the <script>, or after a trailing <style>, where it is', () => {
    const script = '<script lang="ts">\n  let { x } = $props();\n</script>\n\n<p>{x}</p>\n';
    const before = roundTrip(`<!-- @component A note -->\n${script}`);
    expect(before.same).toBe(true);
    expect(before.braceml.startsWith('<!-- @component A note -->\n<script lang="ts">\n')).toBe(true);
    expect(before.braceml).not.toContain('/* @component');

    const many = roundTrip(`<!--@component\n  Many lines\n-->\n<script module>\n  export const k = 1;\n</script>\n${script}`);
    expect(many.same).toBe(true);
    expect(many.braceml.startsWith('<!--@component\n  Many lines\n-->\n<script module>')).toBe(true);

    const after = roundTrip('<p>x</p>\n\n<style>\n  p { color: red }\n</style>\n\n<!-- end -->\n');
    expect(after.same).toBe(true);
    expect(after.braceml.endsWith('</style>\n\n<!-- end -->\n')).toBe(true);
    expect(after.braceml).not.toContain('/* end');
  });

  it('is told apart by sameSvelteMarkup when the markup differs', () => {
    expect(sameSvelteMarkup('<p>a</p>', '<p>a</p>\n')).toBe(true);
    expect(sameSvelteMarkup('<p>a  b</p>', '<p>a b</p>')).toBe(true);
    expect(sameSvelteMarkup('<p>a</p>', '<p>b</p>')).toBe(false);
    expect(sameSvelteMarkup('<p class="a">x</p>', '<p class="b">x</p>')).toBe(false);
  });
});

describe('what real projects needed', () => {
  it('joins a special tag that Svelte wrote over several lines', () => {
    const source = '{#if a}\n  {@const total =\n    items.length +\n      1}\n  {@render row(\n    total,\n    "x"\n  )}\n{/if}\n';
    const { braceml, same } = roundTrip(source);
    expect(braceml).toContain('@const total = items.length + 1');
    expect(braceml).toContain('@render row( total, "x" )');
    expect(same).toBe(true);
  });

  it('still joins a block comment over lines in a special tag', () => {
    const source = '{#if a}\n  {@const total = items.length /* one\n    two */ + 1}\n  <b>{total}</b>\n{/if}\n';
    expect(() => svelteToBraceml(source)).not.toThrow();
  });

  it('converts a declaration tag with a rune to @const, and joins one that Svelte wrote over several lines', () => {
    const source = '{#each xs as x}\n  {const t = $derived(\n    x.a +\n      1\n  )}\n  {const { id } = $derived.by(() => x), s = $state({ on: false })}\n  <b>{t}{id}{s.on}</b>\n{/each}\n';
    const { braceml, same } = roundTrip(source);
    expect(braceml).toContain('@const t = $derived( x.a + 1 )');
    expect(braceml).toContain('@const { id } = $derived.by(() => x), s = $state({ on: false })');
    expect(same).toBe(true);
  });

  it('refuses a declaration tag it cannot write, and says what to do', () => {
    expect(() => svelteToBraceml('{#each xs as x}{let t = $state(x)}<b>{t}</b>{/each}')).toThrow("'{let …}' declarations in markup are not supported");
    expect(() => svelteToBraceml('{#each xs as x}{const t = x.a}<b>{t}</b>{/each}')).toThrow("'{const x = …}' without $derived is computed once");
    expect(() => svelteToBraceml('{#each xs as x}{const t = x.a, u = $derived(x)}<b>{t}</b>{/each}')).not.toThrow();
  });

  it('does not put sibling components on one line', () => {
    const { braceml, same } = roundTrip('<script>import Box from "./Box.svelte";</script>\n\n<div>\n  <Box />\n  <Box />\n</div>\n');
    expect(braceml).not.toContain('Box Box');
    expect(same).toBe(true);
  });

  it('reads a destructured then value, and apostrophes in comments inside expressions', () => {
    const source = '{#await load() then { default: Map }}\n  <Map />\n{/await}\n<p class={[\n  // it\'s one\n  "a",\n]}>x</p>\n';
    expect(roundTrip(source).same).toBe(true);
  });

  it('keeps a class after a spread, and ignores comment layout, an empty class and a missing pending part', () => {
    const source = '{#await p then v}<span {...props} class="a">{v}</span>{/await}\n<!--\n   a   note\n--><i class="">x</i>\n';
    expect(roundTrip(source).same).toBe(true);
  });

  it('keeps an empty class="" on a component, which the component receives as a prop (WP19)', () => {
    const source = '<Card class="">x</Card>\n<Tabs.Root class="">y</Tabs.Root>\n';
    const back = compileSvelteFile(svelteToBraceml(source)!)!.code;
    expect(back).toContain('<Card class="">');
    expect(back).toContain('<Tabs.Root class="">');
    expect(sameSvelteMarkup(source, back)).toBe(true);
  });

  it('tells a component with an empty class="" from one without, but not an element', () => {
    expect(sameSvelteMarkup('<Card class="">x</Card>', '<Card>x</Card>')).toBe(false);
    expect(sameSvelteMarkup('<Card>x</Card>', '<Card class="">x</Card>')).toBe(false);
    expect(sameSvelteMarkup('<p class="">x</p>', '<p>x</p>')).toBe(true);
  });

  it('refuses a lower-case component name, and says so', () => {
    expect(() => svelteToBraceml('<script>let page = {};</script>\n\n<page.component />\n')).toThrow(/lower-case/);
    expect(() => svelteToBraceml('<script>let tool = {};</script>\n\n<tool.icon />\n')).toThrow(/@const/);
  });

  it('leaves a file with enhanced:img, which its plugin reads before the preprocessors', () => {
    expect(() => svelteToBraceml('<enhanced:img src="./a.png" alt="a" />')).toThrow(/enhanced-img/);
  });

  it('tells a spacing change from other differences', () => {
    // two elements with no space and no text between them: BraceML prints each on its own line
    const source = '{#if a}<b>x</b><i>y</i>{/if}\n';
    const { braceml } = roundTrip(source);
    const back = compileSvelteFile(braceml)!.code;
    expect(sameSvelteMarkup(source, back)).toBe(false);
    expect(differOnlyInTextSpacing(source, back)).toBe(true);
    expect(differOnlyInTextSpacing(source, '{#if a}<b>x</b><u>y</u>{/if}\n')).toBe(false);
  });

  it('converts a block body that mixes text with elements, which prints on one line', () => {
    expect(roundTrip('{#if a}Hello <b>x</b>\n<i>y</i>{/if}\n').same).toBe(true);
    // text right next to an element in a block body: the quotes decide the spaces, so there is none to add
    expect(roundTrip('{#if a}<b>x</b>OK{/if}\n').same).toBe(true);
    expect(roundTrip('{#if a}<Icon />OK{/if}\n').same).toBe(true);
  });
});

describe('the fixtures as a corpus', () => {
  it('converts each expected.svelte, and what converts compiles back to the same markup', () => {
    const root = fileURLToPath(new URL('../spec/fixtures/', import.meta.url));
    const failures: string[] = [];
    let converted = 0;
    for (const name of readdirSync(root)) {
      const file = join(root, name, 'expected.svelte');
      if (!existsSync(file) || existsSync(join(root, name, 'svelte.no-compile'))) continue;
      // the fixtures hold markup only, so any script is in script.svelte.js
      const scriptFile = ['script.svelte.ts', 'script.svelte.js'].map((f) => join(root, name, f)).find(existsSync);
      const ts = !!scriptFile && scriptFile.endsWith('.ts');
      const markup = (scriptFile ? `<script${ts ? ' lang="ts"' : ''}>${readFileSync(scriptFile, 'utf8')}</script>
` : '') + readFileSync(file, 'utf8');
      try {
        const out = svelteToBraceml(markup);
        if (out === null) continue;
        converted++;
        const back = compileSvelteFile(out)!.code;
        if (!sameSvelteMarkup(markup, back)) failures.push(`${name}: differs`);
      } catch (error) {
        if (!(error instanceof UnsupportedError)) failures.push(`${name}: ${(error as Error).message.split('\n')[0]}`);
      }
    }
    expect(failures).toEqual([]);
    expect(converted).toBeGreaterThan(20);
  });
});

describe('svelte whitespace in pre and textarea', () => {
  it('refuses text with whitespace in an element nested in pre', () => {
    expect(() => svelteToBraceml('<pre><code>a\n  b</code></pre>')).toThrow('whitespace');
    expect(roundTrip('<pre><code>x y</code></pre>').same).toBe(true);
  });

  it('compares whitespace inside pre and textarea exactly, and elsewhere loosely', () => {
    expect(sameSvelteMarkup('<pre><code>a\n  b</code></pre>', '<pre><code>a b</code></pre>')).toBe(false);
    expect(sameSvelteMarkup('<pre>a\n b</pre>', '<pre>a b</pre>')).toBe(false);
    expect(sameSvelteMarkup('<textarea>a  b</textarea>', '<textarea>a b</textarea>')).toBe(false);
    expect(sameSvelteMarkup('<div> a\n b </div>', '<div>a b</div>')).toBe(true);
  });
});

describe('whitespace Svelte keeps between nodes', () => {
  it('tells "no space" from "a space" between an element and a block', () => {
    const a = '<div><span>a</span>{#if x}<b>b</b>{/if}</div>';
    const b = '<div><span>a</span>\n{#if x}<b>b</b>{/if}</div>';
    expect(sameSvelteMarkup(a, b)).toBe(false);
    expect(differOnlyInTextSpacing(a, b)).toBe(true);
  });

  it('says where the space is that BraceML would add or drop (WP19)', () => {
    const a = '<div>\n  <span>a</span>\n  {#if x}<b>b</b>{/if}\n</div>\n<p>c</p><p>d</p>';
    const b = '<div>\n  <span>a</span>{#if x}<b>b</b>{/if}\n</div>\n<p>c</p> <p>d</p>';
    expect(spacingDifferenceAt(a, b)).toBe(a.indexOf('{#if x}'));
    expect(spacingDifferenceAt(b, a)).toBe(b.indexOf('{#if x}'));
    expect(spacingDifferenceAt('<p>c</p><p>d</p>', '<p>c</p> <p>d</p>')).toBe(8);
    expect(spacingDifferenceAt('<p>c</p> <p>d</p>', '<p>c</p><p>d</p>')).toBe(9);
    expect(spacingDifferenceAt(a, a)).toBeNull();
  });

  it('does not convert a file whose space BraceML cannot keep', () => {
    expect(roundTrip('{#if t}<span>a</span\n>{#if long}<b>b</b>{/if}{/if}\n').same).toBe(false);
  });

  it('ignores the space Svelte removes', () => {
    expect(sameSvelteMarkup('<table><tr><td>a</td><td>b</td></tr></table>', '<table>\n<tr>\n<td>a</td>\n<td>b</td>\n</tr>\n</table>')).toBe(true);
    expect(sameSvelteMarkup('<svg><path d="a"/><path d="b"/></svg>', '<svg>\n<path d="a"/>\n<path d="b"/>\n</svg>')).toBe(true);
    expect(sameSvelteMarkup('<b>x</b><!-- c -->\n<i>y</i>', '<b>x</b>\n<!-- c -->\n<i>y</i>')).toBe(true);
  });

  it('keeps the space between elements in svg text', () => {
    expect(sameSvelteMarkup('<svg><text><tspan>a</tspan><tspan>b</tspan></text></svg>', '<svg><text><tspan>a</tspan>\n<tspan>b</tspan></text></svg>')).toBe(false);
  });
});

describe('the space inside an element BraceML prints inline', () => {
  it('keeps a line break between two blocks inside text', () => {
    const source = '<span>You{#if a}x{/if}\n{#if b}<i>y</i>{/if}</span>\n';
    const { braceml, same } = roundTrip(source);
    expect(compileSvelteFile(braceml)!.code).toContain('{/if} {#if b}');
    expect(same).toBe(true);
  });

  it('keeps a line break between two elements inside an element with text', () => {
    expect(roundTrip('<p>a <b><i>x</i>\n<i>y</i></b></p>\n').same).toBe(true);
  });
});

describe('await without a pending part', () => {
  it('converts then and catch alone to the short heads', () => {
    const then = svelteToBraceml('{#await p then v}<b>{v}</b>{/await}\n')!;
    expect(then).toContain('await p then v {');
    expect(then).not.toContain('} then');
    expect(svelteToBraceml('{#await p catch e}<b>{e}</b>{/await}\n')).toContain('await p catch e {');
    expect(svelteToBraceml('{#await p then}<b>x</b>{/await}\n')).toContain('await p then {');
  });

  it('tells a missing pending part from an empty one', () => {
    expect(sameSvelteMarkup('{#await p then v}{v}{/await}', '{#await p}{:then v}{v}{/await}')).toBe(false);
  });

  it('round trips each form', () => {
    for (const source of ['{#await p then v}<b>{v}</b>{/await}\n', '{#await p catch e}<b>{e}</b>{/await}\n', '{#await p}<i>wait</i>{:then v}<b>{v}</b>{/await}\n', '{#await p then}<b>x</b>{/await}\n', '{#await p catch}<b>x</b>{/await}\n', '{#await p then v}<b>{v}</b>{:catch e}<i>{e}</i>{/await}\n']) {
      expect(roundTrip(source).same).toBe(true);
    }
  });
});

describe('a line break that separates statements in a special tag', () => {
  it('is not joined into one line: the file is refused', () => {
    const source = '{#snippet x(f)}<b>{f}</b>{/snippet}\n{@render x(() => {\n  a = 1\n  b = 2\n})}\n';
    expect(() => svelteToBraceml(source)).toThrow(UnsupportedError);
    expect(() => svelteToBraceml(source)).toThrow('statements');
  });

  it('keeps the line breaks of an event handler, which is not in a special tag', () => {
    const braceml = svelteToBraceml('<button onclick={() => {\n  a = 1\n  b = 2\n}}>x</button>\n')!;
    expect(braceml).toContain('a = 1\n');
    expect(braceml).toContain('b = 2\n');
  });

  it('still joins a line break that continues the expression', () => {
    expect(svelteToBraceml('{@html f(\n  a,\n  b,\n)}\n')).toContain('@html f( a, b, )');
  });
});

describe('<svelte:options>', () => {
  it('stays where it is, above the template', () => {
    const source = '<svelte:options css="injected" />\n\n<script lang="ts">\n  let { title } = $props();\n</script>\n\n<div class="card"><p>{title}</p></div>\n';
    const { braceml, same } = roundTrip(source);
    expect(same).toBe(true);
    expect(braceml.startsWith('<svelte:options css="injected" />\n')).toBe(true);
    expect(braceml).toContain('<template lang="braceml">');
  });

  it('is refused when it is between the markup, where it would end up inside the template', () => {
    expect(() => svelteToBraceml('<p>a</p>\n<svelte:options runes />\n<p>b</p>\n')).toThrow('<svelte:options>');
  });
});

describe('a no-break space is not whitespace', () => {
  const nb = '\u00a0';

  it('is told from no space, and kept by the converter', () => {
    expect(sameSvelteMarkup('<p>&nbsp;y</p>', '<p>y</p>')).toBe(false);
    expect(sameSvelteMarkup(`<p>${nb}y</p>`, '<p>y</p>')).toBe(false);
    const { braceml, same } = roundTrip(`<p>${nb}y${nb}</p>\n`);
    expect(braceml).toContain(`p '${nb}y${nb}'`);
    expect(same).toBe(true);
  });
});

describe('audit 12-20 WP19: expressions are read with the shared scanner', () => {
  it('keeps text with quotes next to a {expr} that has quotes (quoteText)', () => {
    const { braceml, same } = roundTrip(`<p>Don't "hi" {ok ? 'a' : "b"}<span>hi</span></p>\n`);
    expect(same).toBe(true);
    expect(braceml).toContain('span');
  });

  it('joins a special tag with a regex that holds a quote or two slashes', () => {
    for (const tag of ["{@html a.replace(/'/g,\n  \"x\")}", "{@html a.replace(/\\/\\//g, '')}", '{@html /"/.test(a) ? b : c}']) {
      const { braceml, same } = roundTrip(`${tag}\n`);
      expect(braceml).toContain('@html');
      expect(same).toBe(true);
    }
  });

  it('does not keep a block comment over lines in a special tag as the same markup, when its text changes', () => {
    expect(roundTrip('{@html a /* c\n d */ + b}\n').same).toBe(false);
  });

  it('finds the end of a snippet header past a regex or a comment with a brace in it', () => {
    for (const header of ['row(x = /"}/, y)', 'row(x /* } */, y)', "row(x = '}', y)"]) {
      const { braceml, same } = roundTrip(`{#snippet ${header}}<i>{x}</i>{/snippet}\n`);
      expect(braceml).toContain(`snippet ${header}`);
      expect(same).toBe(true);
    }
  });
});
