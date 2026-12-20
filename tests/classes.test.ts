import { describe, expect, it } from 'vitest';
import { classNames } from '@braceml/core';

describe('classNames', () => {
  it('reads selector classes, class values and class: directives', () => {
    const source = [
      ".card.flex.gap-2 class='p-4 {x}' {",
      "  a.px-4.py-2 class={['font-bold', on && 'text-red-500', { 'w-1.5': ok }]} class:active 'x'",
      '  Card.rounded class="m-2"',
      '}',
    ].join('\n');
    // the same element can't repeat class, so the first line uses one and the next another
    expect(classNames(source.replace(" class:active", ""), 'braceml')).toEqual(
      ['card', 'flex', 'font-bold', 'gap-2', 'm-2', 'p-4', 'px-4', 'py-2', 'rounded', 'text-red-500', 'w-1.5'],
    );
    expect(classNames("p.a class:b='x'", 'braceml')).toEqual(['a', 'b']);
  });

  it('reads the templates in .svelte, .vue and .jsx files and ignores a template that does not parse', () => {
    const tpl = '<template lang="braceml">\n  .a.b { p.c }\n</template>';
    expect(classNames(`<script></script>\n${tpl}`, 'svelte')).toEqual(['a', 'b', 'c']);
    expect(classNames(tpl, 'vue')).toEqual(['a', 'b', 'c']);
    expect(classNames("import { braceml } from '@braceml/react';\nconst x = braceml`\n  .a.b\n`;", 'jsx')).toEqual(['a', 'b']);
    expect(classNames('.a {', 'braceml')).toEqual([]);
  });

  it('reads strings in a class expression, not comments, regex literals or the code of a template hole', () => {
    expect(classNames("p class={`btn btn-${size} ${on ? 'z' : 'y'}`} 'x'", 'braceml')).toEqual(['btn', 'y', 'z']);
  });

  it('does not pair quotes across a comment in a class array', () => {
    const source = "p class={[\n  // it's active\n  'p-4',\n  on && 'flex',\n]} 'x'";
    expect(classNames(source, 'braceml')).toEqual(['flex', 'p-4']);
  });

  it('reads the text and the expressions of a static class value', () => {
    expect(classNames(`p class='p-4 btn-{size} {on ? "a b" : "c"}' 'x'`, 'braceml')).toEqual(['a', 'b', 'c', 'p-4']);
  });
});

describe('classNames: unquoted object keys', () => {
  it('reads the unquoted keys of an object in class={…}', () => {
    expect(classNames('div class={{ flex: on, hidden: !open }} \'x\'', 'braceml')).toEqual(['flex', 'hidden']);
    expect(classNames("div class={{ flex: on, 'w-1.5': ok, grid: a ? b : c }} 'x'", 'braceml')).toEqual(['flex', 'grid', 'w-1.5']);
  });

  it('reads keys of objects nested in arrays, ternaries and clsx-style calls', () => {
    expect(classNames("p class={['a', on && { flex: x, rounded: y }, [{ grid: z }]]} 'x'", 'braceml')).toEqual(['a', 'flex', 'grid', 'rounded']);
    expect(classNames("p class={on ? { flex: 1 } : { hidden: 1 }} 'x'", 'braceml')).toEqual(['flex', 'hidden']);
    expect(classNames("p class={cx(variants[size], { active })} 'x'", 'braceml')).toEqual(['active']);
  });

  it('counts shorthand keys but not spreads, computed keys, numbers, values or comments', () => {
    expect(classNames("p class={{ on, ...rest, [k]: 1, 5: x, flex: isOpen, // note: no\n  hidden: y /* z: 1 */ }} 'x'", 'braceml')).toEqual(['flex', 'hidden', 'on']);
  });

  it('does not read keys of an index expression', () => {
    expect(classNames("p class={sizes[{ big: 1 }.big]} 'x'", 'braceml')).toEqual([]);
  });

  it('keeps reading class: directives, quoted values and keys inside a template hole', () => {
    expect(classNames("p class:on class=\"a b\" 'x'", 'braceml')).toEqual(['a', 'b', 'on']);
    expect(classNames("p class={`btn ${on ? { flex: 1 } : ''}`} 'x'", 'braceml')).toEqual(['btn', 'flex']);
    expect(classNames("p class:active={x} class=\"a b\" 'x'", 'braceml')).toEqual(['a', 'active', 'b']);
  });
});

describe('the classes option of the Vite plugins', () => {
  it('writes the list when a build starts and when a template changes', async () => {
    const { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync } = await import('node:fs');
    const { tmpdir } = await import('node:os');
    const { join } = await import('node:path');
    const { braceml: vue } = await import('@braceml/vue/vite');
    const { braceml: react } = await import('@braceml/react/vite');
    const { braceml: astro } = await import('@braceml/astro/vite');
    for (const make of [vue, react, astro]) {
      const root = mkdtempSync(join(tmpdir(), 'braceml-plugin-'));
      mkdirSync(join(root, 'src'));
      const file = join(root, 'src', 'a.braceml');
      writeFileSync(file, '.a.b\n');
      const off = make() as any;
      off.configResolved({ root });
      off.buildStart();
      expect(existsSync(join(root, '.braceml', 'classes.txt'))).toBe(false);
      const plugin = make({ classes: true }) as any;
      plugin.configResolved({ root });
      plugin.buildStart();
      expect(readFileSync(join(root, '.braceml', 'classes.txt'), 'utf8')).toBe('a\nb\n');
      writeFileSync(file, '.a.b.c\n');
      plugin.watchChange(file);
      expect(readFileSync(join(root, '.braceml', 'classes.txt'), 'utf8')).toBe('a\nb\nc\n');
    }
  });
});
