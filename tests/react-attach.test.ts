// @vitest-environment jsdom
import { act, createElement, Fragment } from 'react';
import { createRoot } from 'react-dom/client';
import ts from 'typescript';
import { describe, expect, it } from 'vitest';
import { compileJsx } from '@braceml/react/compiler';

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

/** mounts a compiled template with `scope` as its variables, then unmounts it */
async function mount(source: string, scope: Record<string, unknown>): Promise<void> {
  const { code } = compileJsx(source);
  // TypeScript compiles the JSX here, because esbuild doesn't run in the jsdom environment
  const options = { jsx: ts.JsxEmit.React, jsxFactory: 'createElement', jsxFragmentFactory: 'Fragment', target: ts.ScriptTarget.ES2022 };
  const js = ts.transpileModule(`const output = (${code});`, { compilerOptions: options, fileName: 'x.jsx' }).outputText;
  const names = ['createElement', 'Fragment', ...Object.keys(scope)];
  const element = new Function(...names, `${js}\nreturn output;`)(createElement, Fragment, ...Object.values(scope));
  const root = createRoot(document.createElement('div'));
  await act(() => root.render(element));
  await act(() => root.unmount());
}

describe('{@attach} in the react target', () => {
  it('runs each attachment with the element and its cleanup on unmount, and sets bind:this', async () => {
    const log: string[] = [];
    const attach = (name: string) => (node: Element) => {
      log.push(`${name} ${node.tagName}`);
      return () => log.push(`${name} cleanup`);
    };
    // a ref object that records every value React sets
    const seen: (HTMLInputElement | null)[] = [];
    await mount('input bind:this={field} {@attach a} {@attach b}', {
      field: { set current(v: HTMLInputElement | null) { seen.push(v); }, get current() { return seen.at(-1) ?? null; } },
      a: attach('a'),
      b: attach('b'),
    });
    expect(log).toEqual(['a INPUT', 'b INPUT', 'a cleanup', 'b cleanup']);
    expect(seen.map((v) => v?.tagName ?? null)).toEqual(['INPUT', null]);
  });

  it('uses a single attachment as the ref itself', async () => {
    const log: string[] = [];
    await mount("p {@attach tip('hi')} 'x'", {
      tip: (text: string) => (node: Element) => {
        log.push(`${text} ${node.tagName}`);
        return () => log.push('gone');
      },
    });
    expect(log).toEqual(['hi P', 'gone']);
  });

  it('rejects a ref attribute next to an attachment', () => {
    expect(() => compileJsx('div ref={r} {@attach a}')).toThrow("An element has one ref in the 'react' target");
  });
});

describe('bind:this next to {@attach} in the react target', () => {
  it('evaluates the bound expression once per mount', async () => {
    let calls = 0;
    const holder = { current: null as Element | null };
    await mount('input bind:this={pick()} {@attach a}', {
      pick: () => (calls++, holder),
      a: () => {},
    });
    expect(calls).toBe(1);
    expect(holder.current).toBe(null);
  });

  it('takes any expression, whatever its precedence', async () => {
    const seen: (Element | null)[] = [];
    const ref = { set current(v: Element | null) { seen.push(v); } };
    await mount('input bind:this={missing ?? ref} {@attach a}', { missing: null, ref, a: () => {} });
    expect(seen.map((v) => v?.tagName ?? null)).toEqual(['INPUT', null]);
  });
});

describe('svelte:element in the react target', () => {
  it('maps events and attributes as for an html element', () => {
    const { code } = compileJsx('svelte:element this={tag} onclick={go} for="x" tabindex=1 \'t\'');
    expect(code).toContain('onClick={go}');
    expect(code).toContain('htmlFor="x"');
    expect(code).not.toContain('onclick=');
  });

  it('takes @html as its content', () => {
    const { code } = compileJsx('svelte:element this={tag} {\n  @html raw\n}');
    expect(code).toContain('dangerouslySetInnerHTML={{ __html: raw }}');
  });

  it('is self-closing without children', () => {
    expect(compileJsx('svelte:element this={tag}').code).toContain('<$Tag />');
  });
});
