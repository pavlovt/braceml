import { createElement, Fragment, Suspense } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { prerender } from 'react-dom/static';
import { transformSync } from 'esbuild';
import { describe, expect, it } from 'vitest';
import { compileJsx, compileReact } from '@braceml/react/compiler';
import { Resolve } from '@braceml/react/use';
import { transformBraceML } from '@braceml/react/vite';

const SOURCE = "div {\n  await load {\n    p 'wait'\n  } then user {\n    p 'Hi {user.name}'\n  }\n}";

/** Compiles a template with the suspense option to an element, with `scope` as its variables. */
function element(source: string, scope: Record<string, unknown>) {
  const { code } = compileJsx(source, { suspense: true });
  const js = transformSync(`const output = (${code});`, { loader: 'jsx', jsxFactory: 'createElement', jsxFragment: 'Fragment' }).code;
  const names = ['createElement', 'Fragment', 'Suspense', 'Resolve', ...Object.keys(scope)];
  const fn = new Function(...names, `${js}\nreturn output;`);
  return fn(createElement, Fragment, Suspense, Resolve, ...Object.values(scope));
}

/** The page as a server renders it once everything has resolved, without React's comments. */
async function prerendered(source: string, scope: Record<string, unknown>) {
  const { prelude } = await prerender(element(source, scope));
  return (await new Response(prelude).text()).replace(/<!--.*?-->/g, '');
}

describe('await with the suspense option', () => {
  it('renders the resolved value on the server', async () => {
    expect(await prerendered(SOURCE, { load: Promise.resolve({ name: 'Ada' }) })).toBe('<div><p>Hi Ada</p></div>');
    expect(await prerendered(SOURCE, { load: { name: 'plain value' } })).toBe('<div><p>Hi plain value</p></div>');
  });

  it('shows the pending branch while the promise is not resolved', () => {
    expect(renderToStaticMarkup(element(SOURCE, { load: new Promise(() => {}) }))).toBe('<div><p>wait</p></div>');
  });

  it('works without a pending or a then branch', async () => {
    expect(await prerendered("await p {\n} then v {\n  b '{v}'\n}", { p: Promise.resolve('x') })).toBe('<b>x</b>');
    expect(await prerendered("div {\n  await p {\n    i 'wait'\n  }\n}", { p: Promise.resolve('x') })).toBe('<div></div>');
  });

  it("rejects a catch branch, which Suspense can't show", () => {
    const source = "await p {\n} then v {\n  b '{v}'\n} catch e {\n  b '{e}'\n}";
    expect(() => compileJsx(source, { suspense: true })).toThrow("With suspense, a 'catch' branch is an error");
    expect(compileJsx(source).code).toContain('rejected=');
  });

  it('imports what the output uses', () => {
    const out = compileReact(SOURCE, { suspense: true });
    expect(out).toContain("import { Suspense } from 'react';");
    expect(out).toContain("import { Resolve } from '@braceml/react/use';");
    expect(out).not.toContain('Await');

    const file = `'use client';\nimport { braceml } from '@braceml/react';\nexport const A = ({ load }) => braceml\`\n${SOURCE}\n\`;\n`;
    const code = transformBraceML(file, 'a.jsx', { suspense: true })!.code;
    expect(code).toMatch(/^'use client';/);
    expect(code).toContain("import { Suspense as __BraceML_Suspense } from 'react';");
    expect(code).toContain("import { Resolve as __BraceML_Resolve } from '@braceml/react/use';");
    expect(code).toContain('<__BraceML_Resolve');
  });
});
