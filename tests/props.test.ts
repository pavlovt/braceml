import { describe, expect, it } from 'vitest';
import { compileHtml, compileHtmlFunction } from '@braceml/html';
import { BraceMLError, format, parse, parseProps } from '@braceml/core';
import { targets } from './targets.js';

const card = "@props title, subtitle = 'No subtitle', class: className = '', ...rest\narticle {...rest} class={className} {\n  h2 '{title}'\n  p '{subtitle}'\n  @render children?.()\n}\n";
const strict = "@props title, count = 1\np '{title} {count}'\n";

const render = (source: string, data?: Record<string, unknown>, components: Record<string, string> = {}) =>
  compileHtmlFunction(source, { resolveComponent: (name) => (components[name] ? { source: components[name] } : null) })(data) as string;

describe('@props', () => {
  it('reads the declared names, with defaults, renames, rest and children', () => {
    expect(render(card, { title: 'A', class: 'wide', 'data-x': '1' })).toBe(
      '<article data-x="1" class="wide">\n  <h2>A</h2>\n  <p>No subtitle</p>\n</article>\n',
    );
    const page = "Card title='B' subtitle='s' data-n='2' {\n  b 'in'\n}\n";
    expect(render(page, {}, { Card: card })).toBe('<article data-n="2">\n  <h2>B</h2>\n  <p>s</p>\n  <b>in</b>\n</article>\n');
  });

  it('lets a default use data, globals and earlier props', () => {
    const source = "@props name, label = name + site\np '{label}'\n";
    expect(compileHtmlFunction(source)({ name: 'a' }, { site: '.com' })).toBe('<p>a.com</p>\n');
    expect(render(strict)).toBe('<p> 1</p>\n');
  });

  it("takes a prop from the attributes, not from a global of the same name", () => {
    expect(compileHtmlFunction(strict)({}, { title: 'global' })).toBe('<p> 1</p>\n');
  });

  it.each([
    ["C titel='x'", "'C' has no prop 'titel'. It declares title, count"],
    ['C.wide', "'C' has no prop 'class'"],
    ["C {\n  snippet row() { 'r' }\n}", "'C' has no prop 'row'"],
  ])('reports %j', (page, message) => {
    expect(() => render(page, {}, { C: strict })).toThrow(message);
  });

  it('does not check what the data passes to a view, or a spread', () => {
    expect(render(strict, { title: 't', other: 1 })).toBe('<p>t 1</p>\n');
    expect(render('C {...{ other: 1 }}', {}, { C: strict })).toBe('<p> 1</p>\n');
  });

  it.each([
    ["p 'x'\n@props a", "'@props' must be the first node in the file"],
    ['div {\n  @props a\n}', "'@props' must be the first node in the file"],
    ['@props a, a', "'a' is declared twice"],
    ['@props class', "'class' is a reserved word"],
    ['@props children', "'children' is always available"],
    ['@props ...r, a', "'...r' must be the last name"],
    ["@props 'data-id'", "Give 'data-id' a name"],
    ['@props', "'@props' requires an expression"],
  ])('rejects %j', (source, message) => {
    expect(() => parse(source)).toThrow(message);
  });

  it('reports the whole list', () => {
    const errors: BraceMLError[] = [];
    parse('@props a, a', { errors });
    expect(errors.map((e) => [e.offset, e.endOffset])).toEqual([[7, 11]]);
  });

  it('parses names, renames and defaults', () => {
    expect(parseProps("'data-id': id = f(1, 2), ...more")).toEqual({ props: [{ name: 'data-id', local: 'id', default: 'f(1, 2)' }], rest: 'more' });
  });

  it('is an error in the other targets and in static html, and fmt keeps the line', () => {
    for (const [name, { compile }] of Object.entries(targets)) {
      if (name !== 'html') expect(() => compile('@props a\n', { filename: 'a.braceml' }), name).toThrow("'@props' is not supported");
    }
    expect(() => compileHtml('@props a\n')).toThrow('render function');
    expect(format(strict)).toBe(strict);
  });
});
