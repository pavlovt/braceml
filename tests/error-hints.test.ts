import { describe, expect, it } from 'vitest';
import { parse } from '@braceml/core';
import { compileHtml, compileHtmlFunction } from '@braceml/html';
import { compileJsx } from '@braceml/react/compiler';
import { compileSvelte } from '@braceml/svelte';

/** the message of the error `parse` throws for `source` */
function message(source: string): string {
  try {
    parse(source);
  } catch (e) {
    return (e as Error).message;
  }
  throw new Error(`no error for ${JSON.stringify(source)}`);
}

describe('hints that name the right fix', () => {
  it('<div>: there are no angle-bracket tags', () => {
    const m = message('<div class="a">hi</div>');
    expect(m).toContain("Unexpected character '<'");
    expect(m).toContain("div.a 'hi'");
    expect(m).toContain('braceml convert');
  });

  it('comments of HTML and JSX', () => {
    for (const src of ['<!-- note -->', '{/* note */}', 'div {\n  {/* note */}\n}']) {
      const m = message(src);
      expect(m, src).toContain('/* … */');
      expect(m, src).toContain('//');
    }
  });

  it('Svelte block syntax names the BraceML form', () => {
    expect(message('{#if x}')).toContain('if x { }');
    expect(message('{#each xs as x}')).toContain('each xs as x { }');
    expect(message('{:else}')).toContain('else');
    expect(message('{:else if y}')).toContain('else if');
    expect(message('{/if}')).toContain('}');
    expect(message('{@render f(x)}')).toContain('@render f(x)');
    expect(message('{@html raw}')).toContain('@html raw');
  });

  it('keeps the quoted-text hint for other braces', () => {
    for (const src of ['{name}', '{children}']) expect(message(src)).toContain("Text and expressions must be quoted, e.g. '{name}'");
  });

  it('for, foreach, elif, elseif and render as a tag', () => {
    expect(message('for x in xs { }')).toContain('each items as item');
    expect(message('foreach xs as x { }')).toContain('each items as item');
    expect(message('elif y { }')).toContain('else if');
    expect(message('elseif y { }')).toContain('else if');
    expect(message('render f(x)')).toContain('@render');
    for (const src of ['for x', 'elif y', 'render f']) expect(message(src)).toMatch(/^.*Unknown element/);
    // another name keeps its text
    expect(message('foo {}')).toContain("Unknown element 'foo'. Text and expressions must be quoted, e.g. '{foo}'.");
  });

  it('img {src} and other void elements give the shorthand message', () => {
    for (const tag of ['img', 'input', 'br', 'hr', 'meta', 'link', 'source']) {
      const m = message(`${tag} {src}`);
      expect(m, tag).toContain("'{src}' opens a children block");
      expect(m, tag).toContain(`${tag}({src})`);
      expect(m, tag).toContain('src={src}');
    }
  });

  it("p 'Total: ' + total", () => {
    const m = message("p 'Total: ' + total");
    expect(m).toContain("Unexpected character '+'");
    expect(m).toContain("'Total: {total}'");
  });

  it('p= name', () => {
    const m = message('p= name');
    expect(m).toContain("Unexpected character '=' in element head");
    expect(m).toContain("p '{name}'");
  });

  it("input ' Name' says to put the text on its own line, in every printer", () => {
    const src = "label {\n  input ' Name'\n}";
    const fails = [() => compileSvelte(src), () => compileHtml(src), () => compileHtmlFunction(src), () => compileJsx(src)];
    for (const run of fails) {
      let m = '';
      try {
        run();
      } catch (e) {
        m = (e as Error).message;
      }
      expect(m).toContain('<input> is a void element and cannot have children');
      expect(m).toContain('on its own line');
    }
  });
});
