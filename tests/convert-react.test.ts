import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { transformSync } from 'esbuild';
import * as React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { reactToBraceml, sameReactCode } from '../packages/convert/src/react.js';
import { transformBraceML } from '../packages/react/src/vite.js';

/** converts, compiles back, and says whether the code is equivalent */
function roundTrip(source: string, filename = 'App.jsx') {
  const result = reactToBraceml(source, { filename })!;
  const back = result.converted ? transformBraceML(result.code, filename)!.code : source;
  return { ...result, back, same: sameReactCode(source, back, filename) };
}

const component = (jsx: string) => `export default function App({ items, name, on, count, props }) {\n  return (\n    ${jsx}\n  );\n}\n`;

/** the template of a converted component, without the indentation it has in the file */
function template(jsx: string): string {
  const { code, same, left } = roundTrip(component(jsx));
  expect(left).toEqual([]);
  expect(same).toBe(true);
  const body = /braceml`\n([\s\S]*?)\n *`/.exec(code)![1].split('\n');
  const indent = body[0].length - body[0].trimStart().length;
  return body.map((line) => line.slice(indent)).join('\n');
}

describe('reactToBraceml', () => {
  it('converts elements, text and expressions, and imports the tag', () => {
    const { code, same } = roundTrip(component('<div className="card"><h1>Hi {name}</h1><input type="text" disabled /></div>'));
    expect(same).toBe(true);
    expect(code).toContain("import { braceml } from '@braceml/react';");
    expect(code).toContain('return braceml`');
    expect(code).toContain('div class="card" {');
    expect(code).toContain("h1 'Hi {name}'");
    expect(code).toContain('input type="text" disabled');
  });

  it('writes class, for and event names as BraceML does, where they compile back', () => {
    expect(template('<label htmlFor="a" onClick={on} onKeyDown={on} onDoubleClick={on} onClickCapture={on}>x</label>')).toBe(
      "label for=\"a\" onclick={on} onkeydown={on} ondblclick={on} onClickCapture={on} 'x'",
    );
  });

  it('keeps className where class would mean something else', () => {
    expect(template('<div className={name}>x</div>')).toBe("div className={name} 'x'");
    expect(template('<div {...props} className="a">x</div>')).toBe('div {...props} className="a" \'x\'');
    expect(template('<Card className="a" onClick={on} />')).toBe('Card className="a" onClick={on}');
  });

  it('turns && and ternaries into if, and counts the && ones', () => {
    const { code, ands, same } = roundTrip(component('<ul>{on && <li>a</li>}{count ? <li>b</li> : count === 0 ? <li>c</li> : <li>d</li>}</ul>'));
    expect(same).toBe(true);
    expect(ands).toBe(1);
    expect(code).toContain('if on {');
    expect(code).toContain('} else if count === 0 {');
    expect(code).toContain('} else {');
  });

  it('turns a keyed map into each', () => {
    expect(template('<ul>{items.map((item, i) => <li key={item.id}>{i}: {item.name}</li>)}</ul>')).toBe(
      "ul {\n  each items as item, i (item.id) {\n    li '{i}: {item.name}'\n  }\n}",
    );
  });

  it('joins a chain written over several lines without spaces', () => {
    expect(template('<ul>{items\n  .filter(\n    Boolean\n  )\n  .map((x) => <li key={x}>{x}</li>)}</ul>')).toContain('each items.filter(Boolean) as x (x) {');
  });

  it('keeps the spaces JSX keeps', () => {
    for (const jsx of ['<p><b>a</b> <i>b</i></p>', '<label><input /> Name</label>', '<p>a{" "}<b>b</b></p>', '<p>  two  <b>b</b></p>', '<p>\n      one\n      two\n      <b>b</b>\n    </p>']) {
      template(jsx);
    }
  });

  it('copies entities, quotes, backslashes and backticks', () => {
    for (const jsx of ['<p>&lt;a&gt; &amp; &#123;b&#125;</p>', '<p>Don\'t say "no"</p>', "<p>C:\\temp {name.split('\\n')}</p>", '<p title={`a ${name}`}>`x` {`${count}`}</p>', '<a href="/u/{id}" title="{x}">y</a>']) {
      template(jsx);
    }
  });

  it('keeps comments, spreads, member components and fragments', () => {
    template('<Tabs.Root {...props}>{/* a note */}<Tabs.Item key="a" icon={<b>i</b>} /></Tabs.Root>');
    expect(template('<>\n      <h1>a</h1>\n      <p>b</p>\n    </>')).toBe("h1 'a'\np 'b'");
  });

  it('converts TypeScript files', () => {
    const source = "export const List = ({ items }: { items: Item[] }) => <ul>{items.map((item: Item) => <li key={item.id}>{(item.name as string).trim()}</li>)}</ul>;\n";
    const { same, converted } = roundTrip(source, 'List.tsx');
    expect(converted).toBe(1);
    expect(same).toBe(true);
  });

  // `each items as string[] as x` would read the first `as` as the one of each
  it('puts parentheses around a list with its own `as`', () => {
    for (const list of ['(items as string[])', '(items satisfies string[])']) {
      const source = `export const A = ({ items }) => <ul>{${list}.map((x) => <li key={x}>{x}</li>)}</ul>;\n`;
      expect(roundTrip(source, 'a.tsx')).toMatchObject({ converted: 1, left: [], same: true });
    }
  });

  it('leaves the JSX it cannot express, with its place and the reason', () => {
    const source = [
      'export const A = ({ xs }) => <ul>{xs.map((x) => { let y = x; return <li key={y}>{x}</li>; })}</ul>;',
      'export const B = () => <p>fine</p>;',
      'export const C = ({ xs }) => <ul>{xs.map((x) => <li>{x}</li>)}</ul>;',
      'export const D = () => <motion.div />;',
      '',
    ].join('\n');
    const { converted, left, code, same } = roundTrip(source);
    expect(converted).toBe(1);
    expect(same).toBe(true);
    expect(left.map((l) => source.slice(0, l.offset).split('\n').length)).toEqual([1, 3, 4]);
    expect(left[0].reason).toContain('A .map whose callback');
    expect(left[1].reason).toContain('key');
    expect(left[2].reason).toContain('motion.div');
    expect(code).toContain('<motion.div />');
  });

  it('says what keeps an expression as JSX', () => {
    const why = (jsx: string) => roundTrip(component(jsx)).left[0]?.reason;
    expect(why('<ul>{(x) => <li />}</ul>')).toContain('A function as a child');
    expect(why('<ul>{render(items, (x) => <li />)}</ul>')).toContain('A call with JSX in its arguments');
    expect(why('<ul>{on && items.map((x) => { let y = x; return <li key={y} />; })}</ul>')).toContain('A .map whose callback');
    expect(why('<ul>{[<li key="a" />]}</ul>')).toContain('in a form');
    expect(why('<Box>{(x) => { let y = x; return <li>{y}</li>; }}</Box>')).toContain('A render prop');
  });

  it('writes a template literal as a quoted value where it compiles back to the same one', () => {
    expect(template('<a href={`/users/${name}/edit`}>x</a>')).toBe('a href="/users/{name}/edit" \'x\'');
    expect(template('<a title={`${count} of "${name}"`}>x</a>')).toBe('a title=\'{count} of "{name}"\' \'x\'');
    expect(template("<b className={`btn ${on ? 'on' : ''}`} />")).toBe('b className="btn {on ? \'on\' : \'\'}"');
    expect(template('<b title={`${count === "a" ? 1 : 2} left`} />')).toBe('b title="{count === "a" ? 1 : 2} left"');
    expect(template('<b title={`$ ${count}`} />')).toBe('b title="$ {count}"');
    // each of these would be another string, or another thing than a string
    for (const value of [
      '`${name}`',
      '`$${count}`',
      '`a\\n${count}`',
      '`{${count}}`',
      '`a\n${count}`',
      '`it\'s "${count}"`',
      '`a ${items.map((x) => `${x}`)}`',
      '`a ${name.split("\\n")}`',
      '`a ${/* why */ name}`',
    ]) {
      const { left, same, code } = roundTrip(component(`<b title={${value}} />`));
      expect({ value, left, same }).toEqual({ value, left: [], same: true });
      expect(code).toContain('title={');
    }
    expect(roundTrip(component('<b style={`color: ${name}`} />')).code).toContain('style={');
  });

  it('drops the Fragment import that nothing reads any more', () => {
    const list = '<dl>{items.map((x) => <Fragment key={x}><dt>{x}</dt><dd>{x}</dd></Fragment>)}</dl>';
    const migrated = (imports: string, jsx = list) => roundTrip(`${imports}\n${component(jsx)}`);
    for (const [before, after] of [
      ["import { Fragment } from 'react';", ''],
      ["import { Fragment, useState } from 'react';", "import { useState } from 'react';"],
      ["import { useState, Fragment } from 'react';", "import { useState } from 'react';"],
      ["import React, { Fragment } from 'react';", "import React from 'react';"],
    ]) {
      const { left, same, code } = migrated(before);
      expect({ left, same }).toEqual({ left: [], same: true });
      expect(code).not.toContain('Fragment');
      expect(code).toContain(after);
    }
    const used = migrated("import { Fragment } from 'react';", '<Box as={Fragment}><Fragment><b /></Fragment></Box>');
    expect({ left: used.left, same: used.same }).toEqual({ left: [], same: true });
    expect(used.code).toContain("import { Fragment } from 'react';");
    expect(sameReactCode("import { Fragment } from 'react';\nuse(Fragment);\n", 'use(Fragment);\n', 'a.jsx')).toBe(false);
  });

  it('returns null for a file with no JSX, or one that is BraceML already', () => {
    expect(reactToBraceml('export const a = 1;\n', { filename: 'a.jsx' })).toBeNull();
    expect(reactToBraceml("import { braceml } from '@braceml/react';\nexport const A = () => <p />;\n", { filename: 'a.jsx' })).toBeNull();
  });
});

describe('the migrated component renders what the original did', () => {
  /** the default export of a module that imports only from react and @braceml/react */
  function load(code: string): (props: object) => React.ReactElement {
    const js = transformSync(code, { loader: 'jsx', format: 'cjs', jsx: 'transform' }).code;
    const module = { exports: {} as { default: (props: object) => React.ReactElement } };
    new Function('module', 'exports', 'require', 'React', js)(module, module.exports, () => React, React);
    return module.exports.default;
  }

  it('with lists, conditions, fragments and spaces', () => {
    const source = [
      "import { Fragment } from 'react';",
      'export default function List({ users, title }) {',
      '  return (',
      '    <div className="users">',
      '      <h2>',
      '        {title} <span> ({users.length}) </span> &amp; more',
      '      </h2>',
      '      <ul>',
      '        {users',
      '          .filter((u) => u.name)',
      '          .map((u) => (',
      '            <li key={u.id}>',
      '              <b>{u.name}</b>{" "}',
      '              {u.admin && <em>admin</em>}',
      '              {u.tags.length ? <small>{u.tags.join()}</small> : "none"}',
      '            </li>',
      '          ))}',
      '      </ul>',
      '      <dl>',
      '        {users.map(({ id, name }) => (',
      '          <Fragment key={id}>',
      '            <dt>{id}</dt>',
      '            <dd>{name}</dd>',
      '          </Fragment>',
      '        ))}',
      '      </dl>',
      '    </div>',
      '  );',
      '}',
      '',
    ].join('\n');
    const { code, back, same } = roundTrip(source);
    expect(code).toContain('braceml`');
    expect(same).toBe(true);
    const props = { title: 'Team', users: [{ id: 'a', name: 'Ann', admin: true, tags: [] }, { id: 'b', name: 'Bo', tags: ['x', 'y'] }] };
    expect(renderToStaticMarkup(React.createElement(load(back), props))).toBe(renderToStaticMarkup(React.createElement(load(source), props)));
  });

  it('with fallbacks, whatever the value', () => {
    const source = 'export default ({ a }) => <p>{a ?? <b>none</b>}|{a || <i>empty</i>}|{Array.from({ length: 2 }, (_, i) => <s key={i}>{i}</s>)}</p>;\n';
    const { back, same, left } = roundTrip(source);
    expect(left).toEqual([]);
    expect(same).toBe(true);
    for (const a of [null, undefined, 0, '', false, 'text', 7]) {
      const props: object = { a };
      expect(renderToStaticMarkup(React.createElement(load(back), props))).toBe(renderToStaticMarkup(React.createElement(load(source), props)));
    }
  });

  it('with render props and const lines', () => {
    const source = [
      'const Menu = ({ children, open }) => <nav>{children({ close: open ? "shut" : "open" })}</nav>;',
      'export default function App({ items }) {',
      '  return (',
      '    <Menu open>',
      '      {({ close }) => {',
      '        const label = close.toUpperCase();',
      '        return (',
      '          <ul title={label}>',
      '            {items.map((item) => {',
      '              const { id, name } = item;',
      '              const upper = name.toUpperCase();',
      '              return <li key={id}>{upper}</li>;',
      '            })}',
      '          </ul>',
      '        );',
      '      }}',
      '    </Menu>',
      '  );',
      '}',
      '',
    ].join('\n');
    const { code, back, same, left } = roundTrip(source);
    expect(left).toEqual([]);
    expect(code).toContain('snippet children({ close }) {');
    expect(code).toContain('@const upper = name.toUpperCase()');
    expect(same).toBe(true);
    const props = { items: [{ id: 1, name: 'a' }, { id: 2, name: 'b' }] };
    expect(renderToStaticMarkup(React.createElement(load(back), props))).toBe(renderToStaticMarkup(React.createElement(load(source), props)));
  });
});

describe('render props and const lines', () => {
  const stays = (jsx: string) => {
    const { left, same } = roundTrip(component(jsx));
    expect(same).toBe(true);
    expect(left.map((l) => l.reason)).toHaveLength(1);
  };

  it('writes the only child of a component that is a function as snippet children', () => {
    expect(template('<Popover>{({ close }) => <button onClick={close}>x</button>}</Popover>')).toBe(
      "Popover {\n  snippet children({ close }) {\n    button onclick={close} 'x'\n  }\n}",
    );
    template('<List>{(item, i) => <b key={i}>{item}</b>}</List>');
    template('<Toggle id="a" {...props}>{() => null}</Toggle>');
    template('<Show>{() => on && <b/>}</Show>');
    template('<Show>{(x) => { return x ? <b/> : "none"; }}</Show>');
    const typed = roundTrip(component('<A>{({ n }: Props) => { const m: number = n; return <b>{m}</b>; }}</A>'), 'App.tsx');
    expect(typed).toMatchObject({ left: [], same: true });
  });

  it('writes const lines before return as @const', () => {
    const code = template('<ul>{items.map((x) => { const a = x.a, id = x.id; return <li key={id}>{a}</li>; })}</ul>');
    expect(code).toContain('@const a = x.a, id = x.id');
    expect(code).toContain('each items as x (id)');
  });

  it('stays JSX for what BraceML can not write', () => {
    stays('<A>{(x) => <b/>} and more</A>');
    stays('<div>{(x) => <b/>}</div>');
    stays('<A>{function (x) { return <b/>; }}</A>');
    stays('<A>{async (x) => <b/>}</A>');
    stays('<A>{(x) => { let y = x; return <b>{y}</b>; }}</A>');
    stays('<A>{(x) => { if (x) return null; return <b/>; }}</A>');
    stays('<A>{(x) => { const y = <i/>; return <b>{y}</b>; }}</A>');
    stays('<A children={other}>{(x) => <b/>}</A>');
    stays('<ul>{items.map((x) => { let y = x; return <li key={y} />; })}</ul>');
  });

  it('does not convert a function that returns no JSX', () => {
    // a plain expression child, which was converted before too
    expect(template('<A>{(x) => x.name}</A>')).toBe("A '{(x) => x.name}'");
  });
});

describe('fallbacks and Array.from', () => {
  it('writes ?? and || with JSX as an if over a name', () => {
    expect(template('<p>{name ?? <b/>}</p>')).toBe("p {\n  if name != null {\n    '{name}'\n  } else {\n    b\n  }\n}");
    expect(template('<p>{props.a?.b || <b/>}</p>')).toContain('if props.a?.b {');
  });

  it('stays JSX when reading the value twice could differ', () => {
    for (const jsx of ['<p>{get() ?? <b/>}</p>', '<p>{items[count++] || <b/>}</p>', '<p>{(on ? a : b) ?? <b/>}</p>']) {
      const { left, same } = roundTrip(component(jsx));
      expect(left).toHaveLength(1);
      expect(same).toBe(true);
    }
  });

  it('writes Array.from as each', () => {
    expect(template('<ul>{Array.from({ length: 3 }, (_, i) => <li key={i} />)}</ul>')).toContain('each { length: 3 } as _, i (i)');
    // `each items` spreads the value, which `Array.from(items, fn)` does not: an array-like has no iterator
    expect(template('<ul>{Array.from(items, (x) => <li key={x}>{x}</li>)}</ul>')).toContain('each Array.from(items) as x (x)');
  });
});

describe('a map that returns a condition or has a guard', () => {
  const list = (callback: string) => `<ul>{items.map(${callback})}</ul>`;
  const reason = (callback: string) => {
    const { left, same } = roundTrip(component(list(callback)));
    expect(same).toBe(true);
    return left.map((l) => l.reason);
  };

  it('writes a condition with the same key on both branches as an if inside each', () => {
    expect(template(list('(item) => item.off ? <b key={item.id}>x</b> : <i key={item.id}>y</i>'))).toBe(
      "ul {\n  each items as item (item.id) {\n    if item.off {\n      b 'x'\n    } else {\n      i 'y'\n    }\n  }\n}",
    );
    expect(template(list('(x) => x.a ? <b key={x.id} /> : x.b ? <i key={x.id} /> : <u key={x.id} />'))).toContain(
      '    if x.a {\n      b\n    } else if x.b {\n      i\n    } else {\n      u\n    }',
    );
  });

  it('leaves a condition whose branches have other keys, or none', () => {
    expect(reason('(item) => item.off ? <b key={item.id} /> : <i key={item.name} />')).toEqual([expect.stringContaining('same key')]);
    expect(reason('(item) => item.off ? <b key={item.id} /> : <i />')).toEqual([expect.stringContaining('needs a key')]);
  });

  it('lets a branch render nothing', () => {
    expect(template(list('(x) => x.a ? <b key={x.id} /> : null'))).toContain('    if x.a {\n      b\n    }\n');
    expect(template(list('(x) => x.a ? null : <b key={x.id} />'))).toContain('    if !x.a {\n      b\n    }\n');
    expect(template(list('(x) => x.a ? <b key={x.id} /> : undefined'))).toContain('    if x.a {\n      b\n    }\n');
    expect(template(list('(x) => x.a ? <b key={x.id} /> : false'))).toContain('    if x.a {\n      b\n    }\n');
    expect(template(list('(x) => x.a ? <b key={x.id} /> : <></>'))).toContain('    if x.a {\n      b\n    }\n');
  });

  it('writes && as if, and counts it', () => {
    const { code, ands, left, same } = roundTrip(component(list('(x) => x.n && <b key={x.id} />')));
    expect(left).toEqual([]);
    expect(same).toBe(true);
    expect(ands).toBe(1);
    expect(code).toContain('if x.n {');
    expect(roundTrip(component(list('(x) => x.a ? <b key={x.id} /> : x.n && <i key={x.id} />'))).ands).toBe(1);
    // a test that is a `? :` would take the one it is printed in
    expect(template(list('(x) => (x.a ? x.b : x.c) && <b key={x.id} />'))).toContain('if (x.a ? x.b : x.c) {');
    expect(template(list('(x) => { if (x.a ? x.b : x.c) return null; return <b key={x.id} />; }'))).toContain('if !(x.a ? x.b : x.c) {');
  });

  it('writes a guard that returns null as an if over what is left', () => {
    expect(template(list('(x) => { if (!x.visible) return null; return <li key={x.id}>{x.name}</li>; }'))).toBe(
      "ul {\n  each items as x (x.id) {\n    if x.visible {\n      li '{x.name}'\n    }\n  }\n}",
    );
    expect(template(list('(x) => { if (x.hidden) return null; return <li key={x.id} />; }'))).toContain('if !x.hidden {');
    expect(template(list('(x) => { if (x.hidden) { return null; } return <li key={x.id} />; }'))).toContain('if !x.hidden {');
    expect(template(list('(x) => { if (x.a || x.b) return null; return <li key={x.id} />; }'))).toContain('if !(x.a || x.b) {');
    expect(template(list('(x) => { if (!(x.a && x.b)) return null; return <li key={x.id} />; }'))).toContain('if x.a && x.b {');
    expect(template(list('(x) => { if (x.a === 1) return; return <li key={x.id} />; }'))).toContain('if !(x.a === 1) {');
    expect(template(list('(x) => { if (!x.a) return null; if (x.b) return undefined; return <li key={x.id} />; }'))).toContain(
      'if x.a {\n      if !x.b {\n        li\n      }\n    }',
    );
  });

  it('writes a guard that returns something as if and else', () => {
    expect(template(list('(x) => { if (x.a) return <b key={x.id} />; return <i key={x.id} />; }'))).toContain(
      '    if x.a {\n      b\n    } else {\n      i\n    }',
    );
    expect(template(list('(x) => { if (x.a) return <b key={x.id} />; if (x.b) return <i key={x.id} />; return null; }'))).toContain(
      '    if x.a {\n      b\n    } else if x.b {\n      i\n    }\n',
    );
    expect(reason('(x) => { if (x.a) return <b key={x.id} />; return <i key={x.name} />; }')).toEqual([expect.stringContaining('same key')]);
  });

  it('takes the key of a Fragment, and the index parameter', () => {
    expect(template(list('(x, i) => x.a ? <Fragment key={i}><b /><i /></Fragment> : <u key={i} />'))).toBe(
      'ul {\n  each items as x, i (i) {\n    if x.a {\n      b\n      i\n    } else {\n      u\n    }\n  }\n}',
    );
  });

  it('keeps the const lines before the guard as @const', () => {
    const code = template(list('(x) => { const id = x.id; if (!x.a) return null; return <li key={id} />; }'));
    expect(code).toContain('    @const id = x.id\n    if x.a {');
  });

  // the key moves above the `if`, so it is read for the items that render nothing too
  it('converts a key that is safe to read first, when some items render nothing', () => {
    for (const callback of [
      '(x) => { if (x.hidden) return null; return <li key={x.id} />; }',
      '(x) => x.a ? <li key={x.id} /> : null',
      '(x, i) => x.a ? <li key={i} /> : null',
      '(x) => x.a ? <li key={`${x.id}-a`} /> : null',
      '(x) => x.user.a && <li key={x.user.id} />',
      '(x) => { const w = map.get(x.i); if (!w) return null; return <li key={x.i} />; }',
      '(x) => { const id = x.id; if (!x.a) return null; return <li key={id} />; }',
    ]) {
      expect(reason(callback), callback).toEqual([]);
    }
  });

  it('leaves a key that the items which render nothing would read: it throws or is undefined', () => {
    const why = expect.stringContaining('would be read for them too');
    for (const callback of [
      '(x) => { if (!x) return null; return <li key={x.id} />; }',
      '(x) => x ? <li key={x} /> : null',
      '(x) => x.user && <li key={x.user.id} />',
      '(x) => { if (!x.id) return null; return <li key={x.id} />; }',
      '(x) => { const u = look(x); if (!u) return null; return <li key={u.id} />; }',
      '(x) => { const id = x.id; if (!id) return null; return <li key={id} />; }',
      '(x) => x.a ? <li key={f(x)} /> : null',
      '(x) => { if (y) return null; if (x.hidden) return null; return <li key={x.id} />; }',
      '(x) => x.a ? <li key={x.id + x.user.id} /> : null',
    ]) {
      expect(reason(callback), callback).toEqual([why]);
    }
    // every item renders something, so the key is read for each one in the original too
    expect(reason('(x) => x ? <li key={x.id} /> : <b key={x.id} />')).toEqual([]);
    // the original renders `[null, { id: 1 }]` as one item; as each it would throw for the null
    expect(roundTrip(component(list('(x) => { if (!x) return null; return <li key={x.id}>a</li>; }'))).converted).toBe(0);
  });

  it('converts a condition that makes a Fragment only inside an HTML element', () => {
    const callback = '(x) => x.a ? <Option key={x.id} value={x.v} /> : null';
    const why = expect.stringContaining('only inside an HTML element');
    const left = (jsx: string) => roundTrip(component(jsx)).left.map((l) => l.reason);
    expect(left(`<Select>{items.map(${callback})}</Select>`)).toEqual([why]);
    expect(left(`<ul>{on && items.map(${callback})}</ul>`)).toEqual([]);
    expect(left(`<ul><>{items.map(${callback})}</></ul>`)).toEqual([]);
    expect(left(`<ul><Select>{items.map(${callback})}</Select></ul>`)).toEqual([why]);
    expect(left(`<Select>{(x) => <ul>{items.map(${callback})}</ul>}</Select>`)).toEqual([]);
    // one element and no condition needs no Fragment, so any parent will do
    expect(left('<Select>{items.map((x) => <Option key={x.id} />)}</Select>')).toEqual([]);
  });

  it('says why a key after a spread stays JSX', () => {
    expect(reason('(x) => x.a ? <i {...x} key={x.id} /> : null')).toEqual([expect.stringContaining('after a spread')]);
  });

  it('leaves what is not a condition or a guard', () => {
    const more = 'a statement other than const, or a guard';
    for (const callback of [
      '(x, i, all) => x.a ? <b key={x.id} /> : null',
      '(x) => { console.log(x); if (!x.a) return null; return <b key={x.id} />; }',
      '(x) => { if (!x.a) return null; const id = x.id; return <b key={id} />; }',
      '(x) => { let id = x.id; if (!x.a) return null; return <b key={id} />; }',
      '(x) => { if (x.a) { id = 1; } return <b key={x.id} />; }',
      '(x) => { if (x.a) return <b key={x.id} />; else return <i key={x.id} />; }',
      '(x) => { switch (x.a) { case 1: return <b key={x.id} />; default: return null; } }',
      '(x) => x.a ? <b key={x.id} /> : "none"',
      '(x) => x.a ? render(x) : <b key={x.id} />',
      '(x) => x.a ? (x.b ? null : null) : <b key={x.id} />',
      '(x) => x.a ?? <b key={x.id} />',
    ]) {
      expect(reason(callback), more + ': ' + callback).toEqual([expect.stringContaining('A .map whose callback')]);
    }
  });

  it('renders what the original did', () => {
    const load = (code: string) => {
      const js = transformSync(code, { loader: 'jsx', format: 'cjs', jsx: 'transform' }).code;
      const module = { exports: {} as { default: (props: object) => React.ReactElement } };
      new Function('module', 'exports', 'require', 'React', js)(module, module.exports, () => React, React);
      return module.exports.default;
    };
    const source = [
      "import { Fragment } from 'react';",
      'export default function List({ items }) {',
      '  return (',
      '    <ul>',
      '      {items.map((x) => (x.off ? <li key={x.id} className="off">{x.name}</li> : <li key={x.id}>{x.name} <b>{x.n}</b></li>))}',
      '      {items.map((x) => { const upper = x.name.toUpperCase(); if (x.hidden) return null; return <li key={x.id}>{upper}</li>; })}',
      '      {items.map((x, i) => { if (!x.name) return; if (x.off) return <Fragment key={i}><dt>{x.id}</dt><dd>{i}</dd></Fragment>; return <dd key={i}>{x.name}</dd>; })}',
      '      {items.map((x) => x.n && <li key={x.id}>{x.n}</li>)}',
      '    </ul>',
      '  );',
      '}',
      '',
    ].join('\n');
    const { back, same, left, ands } = roundTrip(source);
    expect(left).toEqual([]);
    expect(ands).toBe(1);
    expect(same).toBe(true);
    const items = [
      { id: 1, name: 'a', n: 3 },
      { id: 2, name: 'b', off: true, hidden: true },
      { id: 3, name: '', n: 0 },
      { id: 4, name: 'd', hidden: true, off: false, n: 2 },
    ];
    // the `0` of `x.n && …` is the one change, which the count in the report is for
    const markup = (code: string, shown: object[]) => renderToStaticMarkup(React.createElement(load(code), { items: shown } as object));
    const withoutZero = items.filter((x) => x.n !== 0);
    expect(markup(back, withoutZero)).toBe(markup(source, withoutZero));
    expect(markup(back, items)).not.toBe(markup(source, items));
  });
});

describe('sameReactCode', () => {
  const same = (a: string, b: string) => sameReactCode(a, b, 'a.jsx');

  it('reads the key of a condition or a guard on the Fragment around it', () => {
    const condition = 'x = xs.map((x) => x.a ? <p key={x.id} /> : <b key={x.id} />)';
    expect(same(condition, 'x = xs.map((x) => <Fragment key={x.id}>{x.a ? <p /> : <b />}</Fragment>)')).toBe(true);
    expect(same(condition, 'x = xs.map((x) => <Fragment key={x.id}>{x.b ? <p /> : <b />}</Fragment>)')).toBe(false);
    expect(same(condition, 'x = xs.map((x) => <Fragment key={x.name}>{x.a ? <p /> : <b />}</Fragment>)')).toBe(false);
    expect(same(condition, 'x = xs.map((x) => <Fragment key={x.id}>{x.a ? <b /> : <p />}</Fragment>)')).toBe(false);
    expect(same(condition, 'x = xs.map((x) => <Fragment>{x.a ? <p /> : <b />}</Fragment>)')).toBe(false);
    expect(same(condition, 'x = xs.map((x) => <p key={x.id} />)')).toBe(false);
    expect(same(condition, 'x = xs.map((x) => x.a ? <p key={x.id} /> : <b key={x.name} />)')).toBe(false);
    const guard = 'x = xs.map((x) => { if (x.a) return null; return <p key={x.id} />; })';
    expect(same(guard, 'x = xs.map((x) => <Fragment key={x.id}>{!x.a ? <p /> : null}</Fragment>)')).toBe(true);
    expect(same(guard, 'x = xs.map((x) => <Fragment key={x.id}>{x.a ? <p /> : null}</Fragment>)')).toBe(false);
    expect(same(guard, 'x = xs.map((x) => <Fragment key={x.id}>{!x.b ? <p /> : null}</Fragment>)')).toBe(false);
    expect(same('x = xs.map((x) => { if (!x.a) return null; return <p key={x.id} />; })', 'x = xs.map((x) => <Fragment key={x.id}>{x.a ? <p /> : null}</Fragment>)')).toBe(true);
    expect(same('x = xs.map((x) => x.a && <p key={x.id} />)', 'x = xs.map((x) => <Fragment key={x.id}>{x.a ? <p /> : null}</Fragment>)')).toBe(true);
    const consts = 'x = xs.map((x) => { const y = x.y; if (!x.a) return null; return <p key={y} />; })';
    expect(same(consts, 'x = xs.map((x) => { const y = x.y; return <Fragment key={y}>{x.a ? <p /> : null}</Fragment>; })')).toBe(true);
    expect(same(consts, 'x = xs.map((x) => { const y = x.z; return <Fragment key={y}>{x.a ? <p /> : null}</Fragment>; })')).toBe(false);
    expect(same(consts, 'x = xs.map((x) => <Fragment key={x.y}>{x.a ? <p /> : null}</Fragment>)')).toBe(false);
  });

  it('does not read a key above a condition that guards it', () => {
    // the original never reads `x.id` for a null `x`, the Fragment does
    const guard = 'x = xs.map((x) => { if (!x) return null; return <p key={x.id} />; })';
    expect(same(guard, 'x = xs.map((x) => <Fragment key={x.id}>{x ? <p /> : null}</Fragment>)')).toBe(false);
    expect(same('x = xs.map((x) => x.user && <p key={x.user.id} />)', 'x = xs.map((x) => <Fragment key={x.user.id}>{x.user ? <p /> : null}</Fragment>)')).toBe(false);
    // every item renders something there
    expect(same('x = xs.map((x) => x ? <p key={x.id} /> : <b key={x.id} />)', 'x = xs.map((x) => <Fragment key={x.id}>{x ? <p /> : <b />}</Fragment>)')).toBe(true);
    expect(same('x = xs.map((x) => x.a ? <p key={x.id} /> : null)', 'x = xs.map((x) => <Fragment key={x.id}>{x.a ? <p /> : null}</Fragment>)')).toBe(true);
  });

  it('ignores what renders the same', () => {
    expect(same('x = a && <p/>', 'x = a ? <p></p> : null')).toBe(true);
    // `Array.from` reads an array-like, which `xs.map` and a spread do not, and a Set has no `.map`: audit 12-20 WP13
    expect(same('x = xs.map((x) => <p key={x}/>)', 'x = Array.from(xs ?? [], (x) => <p key={x} />)')).toBe(false);
    expect(same('x = Array.from(xs, (x) => <p key={x}/>)', 'x = [...(Array.from(xs) ?? [])].map((x) => <p key={x} />)')).toBe(true);
    expect(same('x = Array.from(xs, (x) => <p key={x}/>)', 'x = [...(xs ?? [])].map((x) => <p key={x} />)')).toBe(false);
    expect(same('x = xs.map((x) => <p key={x}/>)', 'x = [...(xs ?? [])].map((x) => <p key={x} />)')).toBe(true);
    expect(same('x = (xs ?? []).map((x) => <p key={x}/>)', 'x = [...((xs ?? []) ?? [])].map((x) => <p key={x} />)')).toBe(true);
    expect(same('x = <p id="a" title={"t"}>{" b"}</p>', 'x = <p title="t" id="a"> b</p>')).toBe(true);
    expect(same('x = <A a="1">{f}</A>', 'x = <A a="1" children={f} />')).toBe(true);
    expect(same('x = (y) => { return <p/> }', 'x = (y) => <p/>')).toBe(true);
    expect(same('x = a.b ?? <p/>', 'x = a.b != null ? <>{a.b}</> : <p/>')).toBe(true);
    expect(same('x = a || <p/>', 'x = a ? <>{a}</> : <p/>')).toBe(true);
  });

  it('tells the rest apart', () => {
    expect(same('x = <p>a</p>', 'x = <p>b</p>')).toBe(false);
    expect(same('x = <p title="a"/>', 'x = <p title="b"/>')).toBe(false);
    expect(same('x = <p><b/></p>', 'x = <p></p>')).toBe(false);
    expect(same('x = <p> a</p>', 'x = <p>a</p>')).toBe(false);
    expect(same('x = <p {...y} id="a"/>', 'x = <p id="a" {...y}/>')).toBe(false);
    expect(same('x = a || <p/>', 'x = a ? <p/> : null')).toBe(false);
    expect(same('x = a ?? <p/>', 'x = a ? <>{a}</> : <p/>')).toBe(false);
    expect(same('x = a ?? <p/>', 'x = a != null ? <>{b}</> : <p/>')).toBe(false);
    expect(same('x = f() ?? <p/>', 'x = f() != null ? <>{f()}</> : <p/>')).toBe(false);
    // a spread after `children` may replace it
    expect(same('x = <A {...y}>{f}</A>', 'x = <A children={f} {...y} />')).toBe(false);
    expect(same('x = (y) => { const z = y; return <p/> }', 'x = (y) => <p/>')).toBe(false);
  });
});

describe('the fixtures as a corpus', () => {
  it('converts each expected.react, and what converts compiles back to the same code', () => {
    const root = fileURLToPath(new URL('../spec/fixtures/', import.meta.url));
    const failures: string[] = [];
    let converted = 0;
    for (const name of readdirSync(root)) {
      const file = join(root, name, 'expected.react');
      if (!existsSync(file)) continue;
      const lines = readFileSync(file, 'utf8').split('\n');
      const imports = lines.filter((l) => l.startsWith('import '));
      const expression = lines.filter((l) => !l.startsWith('import ')).join('\n').trim();
      const source = `${imports.join('\n')}\nexport default function C() {\n  return (\n${expression}\n  );\n}\n`;
      try {
        const result = roundTrip(source, 'C.tsx');
        if (!result?.converted) continue;
        converted++;
        if (!result.same) failures.push(`${name}: differs`);
      } catch (error) {
        failures.push(`${name}: ${(error as Error).message.split('\n')[0]}`);
      }
    }
    expect(failures).toEqual([]);
    expect(converted).toBeGreaterThan(20);
  });
});

describe('what the Actual Budget trial found', () => {
  it("treats an empty string branch as nothing, as in cond ? <x/> : ''", () => {
    expect(template("<div>{on ? <b/> : ''}</div>")).toBe('div {\n  if on {\n    b\n  }\n}');
    expect(template("<div>{on ? '' : <b/>}</div>")).toBe('div {\n  if on {\n  } else {\n    b\n  }\n}');
  });

  it('writes a quote in the text of JSX in an attribute as an entity, which compiles back to the same text', () => {
    for (const text of ["Actual's data", 'the "Reset" button', `both "a" and 'b' and \`c\``, 'a &amp; b, it&apos;s "x"']) {
      const source = component(`<Card title={<span>${text}</span>} />`);
      const { left, code, same, converted } = roundTrip(source);
      expect(left).toEqual([]);
      expect(converted).toBe(1);
      expect(same).toBe(true);
      expect(code).not.toMatch(/title=\{<span>[^<]*['"`]/);
    }
    const nested = roundTrip(component('<Card title={on ? <b>It\'s <i>"here"</i></b> : null} />'));
    expect(nested.left).toEqual([]);
    expect(nested.same).toBe(true);
    // the JSX of the original is not changed outside the text
    expect(roundTrip(component('<Card title={<span>data</span>} />')).same).toBe(true);
  });

  it('tells a text that differs apart after the entity', () => {
    const { code } = roundTrip(component("<Card title={<span>Actual's data</span>} />"));
    expect(sameReactCode(component("<Card title={<span>Actual's data</span>} />"), code.replace('&apos;', '&quot;'), 'App.jsx')).toBe(false);
  });
});

describe('a member component with a lower-case name', () => {
  const imported = (jsx: string) => `import { animated } from '@react-spring/web';\n${component(jsx)}`;

  it('binds animated.div to an upper-case name once, after the imports', () => {
    const { code, same, left } = roundTrip(imported('<animated.div style={props}><animated.div className="x">hi</animated.div></animated.div>'), 'App.tsx');
    expect(left).toEqual([]);
    expect(same).toBe(true);
    expect(code).toMatch(/import \{ braceml \} from '@braceml\/react';\nconst AnimatedDiv = animated\.div;\n/);
    expect(code.match(/const AnimatedDiv/g)).toHaveLength(1);
    expect(code).toContain('AnimatedDiv style={props}');
    expect(code).not.toContain('<animated.div');
  });

  it('adds a suffix when the name is taken', () => {
    const { code, same, left } = roundTrip(`import { animated } from '@react-spring/web';\nconst AnimatedDiv = 1;\n${component('<animated.div>{AnimatedDiv}</animated.div>')}`, 'App.tsx');
    expect(left).toEqual([]);
    expect(same).toBe(true);
    expect(code).toContain('const AnimatedDiv2 = animated.div;');
  });

  it('keeps a user binding of the same member as it is', () => {
    const source = `import { animated } from '@react-spring/web';\nconst AnimatedDiv = animated.div;\n${component('<AnimatedDiv>a</AnimatedDiv>')}`;
    const { code, same } = roundTrip(source, 'App.tsx');
    expect(same).toBe(true);
    expect(code.match(/const AnimatedDiv/g)).toHaveLength(1);
  });

  it('still refuses a head that is not an import', () => {
    const reasons = (source: string) => roundTrip(source, 'App.tsx').left.map((l) => l.reason);
    const refused = ["BraceML reads 'props.icon' as a tag with a class. Give the component an upper-case name"];
    expect(reasons(component('<props.icon>a</props.icon>'))).toEqual(refused);
    expect(reasons(`import { animated } from 'x';\nexport function A() {\n  const animated2 = animated;\n  return <animated2.div>a</animated2.div>;\n}\n`)).toEqual([
      "BraceML reads 'animated2.div' as a tag with a class. Give the component an upper-case name",
    ]);
  });

  it('does not take away a binding that is read elsewhere', () => {
    expect(sameReactCode('const A = a.b;\nx = <A/>;\ny = A;', 'x = <a.b/>;\ny = A;', 'a.jsx')).toBe(false);
    expect(sameReactCode('import a from "a";\nconst A = a.b;\nx = <A/>;', 'import a from "a";\nx = <a.b/>;', 'a.jsx')).toBe(true);
  });
});

describe('comments in a tree', () => {
  const reasons = (jsx: string) => roundTrip(component(jsx)).left.map((l) => l.reason);

  it('are kept, or the tree stays JSX rather than lose one', () => {
    const lost = ['A comment in this tree would be lost'];
    expect(reasons('<div\n      // no attribute to be next to\n    />')).toEqual(lost);
    expect(reasons('<ul>{items.map((x) => (\n      // above the item\n      <li key={x} />\n    ))}</ul>')).toEqual(lost);
    // one of two alike would be missed by looking for its text
    expect(reasons('<ul>{on && (\n      // same\n      <b/>\n    )}{items.map((x) => (\n      // same\n      <li key={x} />\n    ))}</ul>')).toEqual(lost);
    expect(template('<div>{/* about b */}<b/></div>')).toBe('div {\n  /* about b */\n  b\n}');
    const kept = roundTrip(component('<b onClick={() => {\n      // why\n      on();\n    }} />'));
    expect(kept.left).toEqual([]);
    expect(kept.code).toContain('// why');
  });

  it('are written as // lines between attributes', () => {
    const jsx = '<button\n      // why a button\n      type="button"\n      /* and\n       * this */\n      id="a" // the id\n      // last\n    />';
    expect(template(jsx)).toBe('button(\n  // why a button\n  type="button"\n  // and\n  // this\n  id="a"\n  // the id\n  // last\n)');
    const keyed = template('<ul>{items.map((x) => <li\n      // stable\n      key={x}\n      id={x}\n    />)}</ul>');
    expect(keyed).toContain('// stable');
  });

  it('are written as // lines before a branch', () => {
    expect(template('<div>{on && (\n      // why it shows\n      <b/>\n    )}</div>')).toBe('div {\n  if on {\n    // why it shows\n    b\n  }\n}');
    const either = template('<div>{on ? (\n      // yes\n      <b/>\n    ) : (\n      // no\n      <i/>\n    )}</div>');
    expect(either).toBe('div {\n  if on {\n    // yes\n    b\n  } else {\n    // no\n    i\n  }\n}');
  });

  // `braceml check` reads it there: the value is copied as written
  it('keep @ts-expect-error inside an attribute value', () => {
    for (const jsx of [
      '<b style={{\n      // @ts-expect-error\n      bad: 1,\n    }} />',
      '<b {...{\n      // @ts-ignore\n      bad: 1,\n    }} />',
    ]) {
      const { left, same, code } = roundTrip(component(jsx));
      expect(left).toEqual([]);
      expect(same).toBe(true);
      expect(code).toMatch(/\/\/ @ts-(expect-error|ignore)\n +bad: 1,/);
    }
    const directive = ['A @ts-expect-error or @ts-ignore comment only works on code'];
    expect(reasons('<ul>{items.map((x) => <li key={/* @ts-ignore */ x} />)}</ul>')).toEqual(directive);
  });

  // 29.2 step 10: the compiled copy has the comment on the line above the same attribute
  it('keep @ts-expect-error above an attribute, where the react target prints it above the same attribute', () => {
    const { left, same, code } = roundTrip(component('<b\n      // @ts-expect-error\n      bad={1}\n    />'));
    expect({ left, same }).toEqual({ left: [], same: true });
    expect(code).toMatch(/b\(\n +\/\/ @ts-expect-error\n +bad=\{1\}\n +\)/);
    // the compiled copy: one attribute on each line, the comment above its attribute
    expect(roundTrip(component('<b\n      // @ts-expect-error\n      bad={1}\n    />')).back).toMatch(/<b\n +\/\/ @ts-expect-error\n +bad=\{1\}><\/b>/);
  });

  it('keep as JSX a directive above a value that starts on a later line, which the copy would put on the covered line', () => {
    const directive = ['A @ts-expect-error or @ts-ignore comment only works on code'];
    expect(reasons('<Box\n      // @ts-expect-error\n      a={\n        on ? 1 : `x`\n      }\n      b={2}\n    />')).toEqual(directive);
    expect(reasons('<Box\n      // @ts-expect-error\n      {\n        ...props\n      }\n    />')).toEqual(directive);
    // a value that goes on over lines starts on the line of the attribute, and keeps its lines
    const kept = roundTrip(component('<Box\n      // @ts-expect-error\n      a={foo(\n        on,\n      )}\n    />'));
    expect({ left: kept.left, same: kept.same }).toEqual({ left: [], same: true });
    // what the converter refuses is not the same either: the value joined onto the line of the attribute
    const source = component('<Box\n      // @ts-expect-error\n      a={\n        on ? 1 : `x`\n      }\n      b={2}\n    />');
    const joined = component('<Box\n      // @ts-expect-error\n      a={on ? 1 : `x`}\n      b={2}\n    />');
    expect(sameReactCode(source, joined, 'App.jsx')).toBe(false);
  });

  it('keep an oxlint comment with the @ts-ignore under it', () => {
    const jsx = '<Box\n      // oxlint-disable-next-line react/jsx-no-useless-fragment\n      // @ts-ignore\n      a={1}\n      b="y"\n    />';
    const { left, same, code, back } = roundTrip(component(jsx));
    expect({ left, same }).toEqual({ left: [], same: true });
    expect(code).toMatch(/\/\/ @ts-ignore\n +a=\{1\}/);
    expect(back).toMatch(/\/\/ @ts-ignore\n +a=\{1\}\n +b="y" \/>/);
    // a block comment, a spread, and a component with a directive for each of two attributes
    for (const attributes of ['/* @ts-expect-error */\n      a={1}', '// @ts-expect-error\n      {...props}', '// @ts-ignore\n      a={1}\n      // @ts-expect-error\n      b={2}']) {
      const converted = roundTrip(component(`<Box\n      ${attributes}\n    />`));
      expect({ attributes, left: converted.left, same: converted.same }).toEqual({ attributes, left: [], same: true });
    }
  });

  it('keep @ts-expect-error as a child before an element whose opening tag is on one line', () => {
    const { left, same, code, back } = roundTrip(component('<div>\n      {/* @ts-expect-error x */}\n      <Box a={1} />\n    </div>'));
    expect({ left, same }).toEqual({ left: [], same: true });
    expect(code).toMatch(/\/\* @ts-expect-error x \*\/\n +Box a=\{1\}/);
    expect(back).toMatch(/\{\/\* @ts-expect-error x \*\/\}\n +<Box a=\{1\} \/>/);
    expect(reasons('<div>\n      {/* @ts-expect-error x */}\n      <Box a={1}>\n        <i />\n      </Box>\n    </div>')).toEqual([]);
  });

  it('keep as JSX a directive that would cover another line, or none', () => {
    const directive = ['A @ts-expect-error or @ts-ignore comment only works on code'];
    // the opening tag is over lines: the compiled copy would join its attributes onto the covered line
    expect(reasons('<div>\n      {/* @ts-expect-error x */}\n      <Box\n        a={1}\n      />\n    </div>')).toEqual(directive);
    // a key moves to the head of `each`, class and style are printed first, and two attributes share a line
    expect(reasons('<ul>{items.map((x) => <li\n      // @ts-expect-error\n      key={x}\n    />)}</ul>')).toEqual(directive);
    expect(reasons('<b\n      // @ts-expect-error\n      className="x"\n    />')).toEqual(directive);
    expect(reasons('<b\n      // @ts-expect-error\n      class="x"\n    />')).toEqual(directive);
    expect(reasons('<b\n      // @ts-expect-error\n      style={{ a: 1 }}\n    />')).toEqual(directive);
    expect(reasons('<b\n      // @ts-expect-error\n      a={1} b={2}\n    />')).toEqual(directive);
    // a comment on the line of the attribute is the same line in the copy; one on the same line as the directive is not above it
    expect(reasons('<b\n      // @ts-expect-error\n      /* other */ a={1}\n    />')).toEqual([]);
    expect(reasons('<b\n      /* @ts-expect-error */ a={1}\n    />')).toEqual(directive);
    // a block comment over lines, with no attribute after it, and a child that is not alone on its line
    expect(reasons('<b\n      /* @ts-expect-error\n      */\n      a={1}\n    />')).toEqual(directive);
    expect(reasons('<b\n      a={1}\n      // @ts-expect-error\n    />')).toEqual(directive);
    expect(reasons('<div>\n      <i />{/* @ts-expect-error x */}\n      <Box a={1} />\n    </div>')).toEqual(directive);
    // before a fragment, before text, and with an element that is not on the next line
    expect(reasons('<div>\n      {/* @ts-expect-error x */}\n      <><Box a={1} /></>\n    </div>')).toEqual(directive);
    expect(reasons('<div>\n      {/* @ts-expect-error x */}\n      text\n    </div>')).toEqual(directive);
    expect(reasons('<div>\n      {/* @ts-expect-error x */}\n\n      <Box a={1} />\n    </div>')).toEqual(directive);
    expect(reasons('<div>\n      {/* @ts-expect-error x */}\n    </div>')).toEqual(directive);
  });

  it('keep as JSX a directive above an element whose text or expression child would be on its line, or a value over lines that is joined', () => {
    const directive = ['A @ts-expect-error or @ts-ignore comment only works on code'];
    expect(reasons('<div>\n      {/* @ts-ignore */}\n      <Box a={1}>\n        {on}\n      </Box>\n    </div>')).toEqual(directive);
    expect(reasons('<div>\n      {/* @ts-ignore */}\n      <Box a={1}>\n        text\n      </Box>\n    </div>')).toEqual(directive);
    expect(reasons('<div>\n      {/* @ts-ignore */}\n      <Box a={1}>\n        {on && <i />}\n      </Box>\n    </div>')).toEqual(directive);
    expect(reasons('<div>\n      {/* @ts-ignore */}\n      <Box a={1}>\n        <i />\n      </Box>\n    </div>')).toEqual([]);
    expect(reasons('<Box\n      // @ts-ignore\n      title={`a ${\n        on\n      }`}\n      b={2}\n    />')).toEqual(directive);
    expect(reasons('<Box\n      // @ts-ignore\n      title={`a ${on}`}\n      b={2}\n    />')).toEqual([]);
    // the text child goes below the last attribute, so the comment above it covers the attribute only
    const text = roundTrip(component('<Box\n      // @ts-ignore\n      a={1}\n    >\n      {on}\n    </Box>'));
    expect({ left: text.left, same: text.same }).toEqual({ left: [], same: true });
    expect(text.back).toMatch(/\/\/ @ts-ignore\n +a=\{1\}>\n +\{on\}\n/);
  });

  it('say a child or a value that the compiled copy has on the covered line is not the same', () => {
    const source = 'export const A = () => (\n  <Box\n    // @ts-ignore\n    a={1}\n  >\n    {bad.y}\n  </Box>\n);\n';
    const onTheLine = 'export const A = () => (\n  <Box\n    // @ts-ignore\n    a={1}>{bad.y}</Box>\n);\n';
    expect(sameReactCode(source, onTheLine, 'App.tsx')).toBe(false);
    const own = 'export const A = () => (\n  <Box\n    // @ts-ignore\n    a={1}>\n    {bad.y}\n  </Box>\n);\n';
    expect(sameReactCode(source, own, 'App.tsx')).toBe(true);
    const literal = 'export const A = () => (\n  <Box\n    // @ts-ignore\n    title={`a ${\n      bad.y\n    }`}\n  />\n);\n';
    expect(sameReactCode(literal, literal.replace(/\$\{\n\s+bad\.y\n\s+\}/, '${bad.y}'), 'App.tsx')).toBe(false);
  });

  it('say a directive that sits above the wrong code in the compiled copy is not the same', () => {
    const source = 'export const A = () => (\n  <Box\n    // @ts-expect-error\n    a="x"\n    b={1}\n  />\n);\n';
    const converted = roundTrip(source, 'App.tsx');
    expect(converted.same).toBe(true);
    const drifted = converted.back.replace(/(\/\/ @ts-expect-error)(\n +)(a="x")(\n +)(b=\{1\})/, '$3$2$1$4$5');
    expect(drifted).not.toBe(converted.back);
    expect(sameReactCode(source, drifted, 'App.tsx')).toBe(false);
    // a directive moved up to the start of the element, or dropped
    expect(sameReactCode(source, converted.back.replace(/\n +\/\/ @ts-expect-error/, ''), 'App.tsx')).toBe(false);
    // a note between the directive and the code is skipped, as the type checker does
    const noted = 'export const A = () => (\n  <Box\n    // @ts-ignore\n    // note\n    a="x"\n  />\n);\n';
    expect(sameReactCode(noted, 'export const A = () => (\n  <Box\n    // @ts-ignore\n    a="x"\n  />\n);\n', 'App.tsx')).toBe(true);
  });

  // the project's linter doesn't read a template, so there is nothing for the comment to do
  it('convert a tree with a lint comment', () => {
    for (const jsx of [
      '<div>{/* eslint-disable-next-line */}<b/></div>',
      '<b style={{\n      // eslint-disable-next-line\n      bad: 1,\n    }} />',
      '<input\n      // oxlint-disable-next-line jsx-a11y/no-autofocus\n      autoFocus\n    />',
      '<ul>{items.map((x) => (\n      // oxlint-disable-next-line react/no-array-index-key\n      <li key={x}>{x}</li>\n    ))}</ul>',
    ]) {
      const { left, same } = roundTrip(component(jsx));
      expect(left, jsx).toEqual([]);
      expect(same, jsx).toBe(true);
    }
    expect(reasons('// oxlint-disable-next-line\n    <b/>')).toEqual([]);
  });

  // 29.1 step 7
  it('can have a blank line, which has nothing to lose', () => {
    const jsx = '<button\n      // first\n      //\n      // second\n      type="button"\n    />';
    expect(template(jsx)).toBe('button(\n  // first\n  // second\n  type="button"\n)');
  });

  it('are kept as a JSX comment child that starts with //', () => {
    expect(template('<div>{/*// about b\n      //   and more */}<b/></div>')).toBe('div {\n  /* // about b\n  //   and more */\n  b\n}');
    // a line comment child loses its `//`, as it did
    expect(template('<div>{// about b\n    }<b/></div>')).toBe('div {\n  /* about b */\n  b\n}');
  });

  it('are kept before the expression of an attribute value', () => {
    const jsx = '<b title={\n      // why\n      on ? "a" : "b"\n    } />';
    const { left, same, code } = roundTrip(component(jsx));
    expect({ left, same }).toEqual({ left: [], same: true });
    expect(code).toContain('// why');
    // a directive for the type checker is kept there too, as the value is copied as written (29.2 step 10)
    const directive = roundTrip(component('<b title={\n      // @ts-expect-error\n      on ? "a" : "b"\n    } />'));
    expect({ left: directive.left, same: directive.same }).toEqual({ left: [], same: true });
    expect(directive.code).toContain('// @ts-expect-error');
  });

  it('after the expression of an attribute value, or at the end of the line of a const, keep the tree as JSX', () => {
    const lost = ['A comment in this tree would be lost'];
    // the closing brace would end up inside the comment
    expect(reasons("<b title={on ? 'a' : 'b' // after\n    } />")).toEqual(lost);
    // above the next const it would read as a note about that one
    expect(reasons('<ul>{items.map((x) => {\n      const y = x; // y is x\n      const z = y;\n      return <li key={y}>{z}</li>;\n    })}</ul>')).toEqual(lost);
    expect(reasons('<ul>{items.map((x) => {\n      const y = x; // y is x\n      return <li key={y}>{y}</li>;\n    })}</ul>')).toEqual(lost);
  });

  it('writes an empty comment child without spaces', () => {
    expect(template('<div>{/**/}<b/></div>')).toBe('div {\n  /**/\n  b\n}');
  });

  it('are kept above a const of a callback and before its return', () => {
    const jsx = '<ul>{items.map((x) => {\n      // why y\n      const y = x;\n      // and why the item\n      return <li key={y}>{y}</li>;\n    })}</ul>';
    const { left, same, code } = roundTrip(component(jsx));
    expect({ left, same }).toEqual({ left: [], same: true });
    expect(code).toContain('// why y\n');
    expect(code).toContain('// and why the item');
    const render = roundTrip(component('<Box>{(x) => {\n      // why z\n      const z = x;\n      return <b>{z}</b>;\n    }}</Box>'));
    expect({ left: render.left, same: render.same }).toEqual({ left: [], same: true });
    expect(render.code).toContain('// why z');
  });

  it('are kept in the expression of a text, which is then a multi-line text', () => {
    const jsx = '<p>{fn({\n      // why\n      a: 1,\n    })}</p>';
    expect(template(jsx)).toBe("p {\n  '''\n    {fn({\n      // why\n      a: 1,\n    })}\n    '''\n}");
    // with text around it, and in a condition
    const mixed = '<p>Hi {fn({\n      // why\n      a: 1,\n    })}, there</p>';
    expect(template(mixed)).toContain("Hi {fn({\n");
    const either = roundTrip(component('<p>{on ? <b/> : fn({\n      // why\n      a: 1,\n    })}</p>'));
    expect({ left: either.left, same: either.same }).toEqual({ left: [], same: true });
    // a string over several lines would change when the text is indented
    expect(reasons('<p>{fn({\n      // why\n      a: `x\ny`,\n    })}</p>')).toEqual(['A string over several lines is not supported there']);
    // a space at the edge of the text has no place in it
    expect(reasons('<p>Hi {fn({\n      // why\n      a: 1,\n    })} </p>')).toEqual(['A line comment inside an expression is not supported there']);
  });

  it('keep the tree as JSX when the type checker reads them', () => {
    const directive = ['A @ts-expect-error or @ts-ignore comment only works on code'];
    expect(reasons('// @ts-expect-error\n    <b/>')).toEqual(directive);
    expect(reasons('// a plain note\n    <b/>')).toEqual([]);
  });
});

describe('the children array', () => {
  it('stays as it was', () => {
    for (const jsx of [
      `<p>named{" '"}<b>x</b>'?</p>`,
      `<p>
      Click the{' '}
      <b>here</b>{' '}
      to go on.
    </p>`,
      `<p>Some{' '}
      {name}</p>`,
      `<p>All <b>x</b> and <b>y</b> now</p>`,
      `<p>a{'b'}</p>`,
    ]) {
      expect(roundTrip(component(jsx))).toMatchObject({ left: [], same: true });
    }
  });

  it('is compared without joining strings', () => {
    expect(sameReactCode(component(`<p>a{' '}<b /></p>`), component(`<p>a <b /></p>`), 'App.jsx')).toBe(false);
  });
});

describe('the JSX inside a tree that stays', () => {
  it('is converted where an expression is expected, and the tree is listed', () => {
    const jsx = '<ul>{items.map((x) => { if (!x) return null; return <li key={x}><b>{x}</b></li>; })}<motion.div><p>a</p></motion.div></ul>';
    const { left, parts, converted, same, code } = roundTrip(component(jsx), 'App.tsx');
    expect(same).toBe(true);
    expect(converted).toBe(0);
    expect(left).toHaveLength(1);
    // the `<li>` is in a callback; the `<p>` is a child of the element, which no template can be
    expect(parts).toBe(1);
    expect(code).toContain('li key={x} {');
    expect(code).toContain('<motion.div>');
    expect(code).toContain('<p>a</p>');
  });

  it('is converted in a condition, an argument and an attribute, each as one template', () => {
    const jsx = '<motion.div icon={on ? <i /> : <b />} render={show(<u>x</u>)} />';
    const { parts, same } = roundTrip(component(jsx), 'App.tsx');
    expect(same).toBe(true);
    expect(parts).toBe(3);
  });

  it('keeps a comment next to the piece where it was', () => {
    const { parts, same, code } = roundTrip(component('<motion.div a={f(\n      // why\n      <b />\n    )} />'), 'App.tsx');
    expect(same).toBe(true);
    expect(parts).toBe(1);
    expect(code).toContain('// why');
  });
});

describe('an expression over several lines with a template literal', () => {
  it('is joined when the line break is in a ${…}, and not when it is in the string', () => {
    const inHole = roundTrip(component('<p>{`${name} / ${\n      items[0]\n    } / x`}</p>'));
    expect({ left: inHole.left, same: inHole.same }).toEqual({ left: [], same: true });
    expect(inHole.code).toContain('${items[0]}');
    const inString = roundTrip(component('<p>{`a\nb`}</p>'));
    expect(inString.left.map((l) => l.reason)).toEqual(['A string over several lines is not supported there']);
  });
});

describe('a tag with type arguments', () => {
  it('is converted with them after the name', () => {
    const jsx = `<div><List<string> items={items} /><Table.Root<Array<{\n      id: number;\n    }>>><b /></Table.Root></div>`;
    const { left, same, code } = roundTrip(component(jsx), 'App.tsx');
    expect({ left, same }).toEqual({ left: [], same: true });
    expect(code).toContain('List<string> items={items}');
    expect(code).toContain('Table.Root<Array<{ id: number; }>> {');
  });

  it('keeps the tree as JSX on a tag that is not a component', () => {
    const { left } = roundTrip(component(`<div><list<string> /></div>`), 'App.tsx');
    expect(left.map((l) => l.reason)).toEqual(['BraceML takes type arguments on a component, not on <list>']);
  });

  it('is told apart from one without', () => {
    expect(sameReactCode('x = <List<string> a="1" />', 'x = <List a="1" />', 'a.tsx')).toBe(false);
  });
});

describe('a directive above the line of a tree', () => {
  const left = (body: string) =>
    roundTrip(`export default function App({ on }) {\n${body}\n}\n`, 'App.tsx').left.map((l) => l.reason);
  const reason = 'A @ts-expect-error or @ts-ignore comment only works on code';

  it('keeps it as JSX', () => {
    expect(left('  // @ts-expect-error - migration\n  return <p />;')).toEqual([reason]);
    expect(left('  // @ts-ignore\n  // and why\n\n  const a = on ? 1 : <p />;\n  return a;')).toEqual([reason]);
  });

  it('says nothing about the lines after it', () => {
    expect(left('  // @ts-expect-error\n  const a = on.missing;\n  return <p />;')).toEqual([]);
  });
});


describe('reactToBraceml string attributes', () => {
  it.each([
    String.raw`<p title="a\'b">x</p>`,
    String.raw`<p title="a\nb">x</p>`,
    String.raw`<p title='a\ "c"'>x</p>`,
    String.raw`<p title="a\\b">x</p>`,
    String.raw`<p title="a\n{b}">x</p>`,
    String.raw`<p title="it's \ here">x</p>`,
    String.raw`<p title='say "hi" \'>x</p>`,
    '<p title="a\nb">x</p>',
    '<p title="a &quot;b&quot; &amp; c">x</p>',
  ])('keeps the value of %s', (jsx) => {
    const { same, left } = roundTrip(component(jsx));
    expect(left).toEqual([]);
    expect(same).toBe(true);
  });
});

describe('the small leftovers: a Fragment key, an empty fragment, a list item without a key, a name with an underscore', () => {
  const reasons = (source: string, filename = 'App.tsx') => roundTrip(source, filename).left.map((l) => l.reason);

  it('converts a Fragment with a key that is a string', () => {
    const jsx = '<div>{on && <Fragment key="On budget"><b>a</b><i>b</i></Fragment>}<React.Fragment key="a\\b &amp; &quot;c&quot;"><u /></React.Fragment></div>';
    // the text of the template, in a template literal that holds each backslash twice
    expect(template(jsx)).toBe(
      'div {\n  if on {\n    key "On budget" {\n      b \'a\'\n      i \'b\'\n    }\n  }\n  key "a\\\\\\\\b & \\\\"c\\\\"" {\n    u\n  }\n}',
    );
  });

  it('still refuses a Fragment with another attribute, or a key without a value', () => {
    const refused = ['A Fragment with these attributes is not supported'];
    for (const attributes of ['key="a" ref={on}', 'key', 'ref={on}', '{...props}']) {
      expect(reasons(component(`<div><Fragment ${attributes}><b /></Fragment></div>`))).toEqual(refused);
    }
  });

  it('leaves an empty fragment as JSX: null is not the same element', () => {
    for (const jsx of ['<></>', '<Fragment />', '<Fragment key="a"></Fragment>']) {
      const { left, converted } = roundTrip(component(jsx));
      expect(left.map((l) => l.reason)).toEqual(jsx.includes('key') ? [] : ['An empty fragment has nothing to write']);
      expect(converted).toBe(jsx.includes('key') ? 1 : 0);
    }
    // inside a condition it is nothing, which both write the same
    expect(roundTrip(component('<p>{on ? <></> : <b />}</p>')).left).toEqual([]);
  });

  it('leaves a list item with no key as JSX, which a made-up key would change', () => {
    const refused = ['A list item needs a key={…} to become each'];
    expect(reasons(component('<ul>{items.map((x, i) => <><b>{x}</b><i /></>)}</ul>'))).toEqual(refused);
    expect(reasons(component('<ul>{items.map((x) => <li>{x}</li>)}</ul>'))).toEqual(refused);
  });

  describe('a component named with a leading underscore', () => {
    const declared = (jsx: string) => `export function _Chat({ id }) {\n  return null;\n}\n${component(jsx)}`;

    it('is bound to a name BraceML reads, after the imports', () => {
      const { code, same, left } = roundTrip(declared('<div><_Chat id={count}></_Chat><_Chat id="a">hi</_Chat></div>'), 'App.tsx');
      expect(left).toEqual([]);
      expect(same).toBe(true);
      expect(code).toMatch(/import \{ braceml \} from '@braceml\/react';\nconst Chat = _Chat;\n/);
      expect(code.match(/const Chat = /g)).toHaveLength(1);
      expect(code).toContain('Chat id={count}');
      expect(code).not.toContain('<_Chat');
    });

    it('adds a suffix when the name is taken, and takes an import or a $ name', () => {
      const taken = roundTrip(`import { _Panel } from './panel';\nconst Panel = 1;\n${component('<_Panel>{Panel}</_Panel>')}`, 'App.tsx');
      expect(taken.left).toEqual([]);
      expect(taken.same).toBe(true);
      expect(taken.code).toContain('const Panel2 = _Panel;');
      const dollar = roundTrip(`import { $Icon } from './icons';\n${component('<$Icon />')}`, 'App.tsx');
      expect(dollar.left).toEqual([]);
      expect(dollar.same).toBe(true);
      expect(dollar.code).toContain('const Icon = $Icon;');
    });

    it('still refuses a name that may not be bound yet, or is not a binding of the module', () => {
      const unexpected = [expect.stringContaining("Unexpected character '_'")];
      // a const is not read before its line, and an alias goes at the top
      expect(reasons(`const _Chat = () => null;\n${component('<_Chat />')}`)).toEqual(unexpected);
      expect(reasons(`export default function App({ _Chat }) {\n  return <_Chat />;\n}\n`)).toEqual(unexpected);
      expect(reasons(`export default function App() {\n  function _Chat() {\n    return null;\n  }\n  return <_Chat />;\n}\n`)).toEqual(unexpected);
    });

    it('does not take away a name that is read elsewhere', () => {
      expect(sameReactCode('function _A() {}\nconst A = _A;\nx = <A/>;\ny = A;', 'function _A() {}\nx = <_A/>;\ny = A;', 'a.jsx')).toBe(false);
      expect(sameReactCode('function _A() {}\nconst A = _A;\nx = <A/>;', 'function _A() {}\nx = <_A/>;', 'a.jsx')).toBe(true);
      // a const of a name that does not start with an underscore is the user's own
      expect(sameReactCode('function a() {}\nconst A = a;\nx = <A/>;', 'function a() {}\nx = <a/>;', 'a.jsx')).toBe(false);
    });
  });
});

describe('the migrator keeps what a program does (audit 12-20 WP13)', () => {
  /** the default export of a module, with the modules it imports given by name */
  function loadWith(code: string, modules: Record<string, object>): (props: object) => React.ReactElement {
    const js = transformSync(code, { loader: 'jsx', format: 'cjs', jsx: 'transform' }).code;
    const module = { exports: {} as { default: (props: object) => React.ReactElement } };
    const require = (name: string) => (name === 'react' ? React : name === '@braceml/react' ? { braceml: () => null } : modules[name]);
    new Function('module', 'exports', 'require', 'React', js)(module, module.exports, require, React);
    return module.exports.default;
  }
  const render = (code: string, props: object, modules: Record<string, object> = {}) => renderToStaticMarkup(React.createElement(loadWith(code, modules), props));
  const tag = (name: string) => ({ '@react-spring/web': { animated: { div: (p: any) => React.createElement('b', null, name, p.children) } } });

  describe('Array.from(rows, fn) over an array-like', () => {
    const source = 'export default function App({ n }) {\n  const rows = { length: n };\n  return <ul>{Array.from(rows, (_, i) => <li key={i}>{i}</li>)}</ul>;\n}\n';

    it('is not turned into a loop over an iterable', () => {
      const { code, back, same, left } = roundTrip(source);
      expect(left).toEqual([]);
      expect(same).toBe(true);
      expect(code).toContain('each Array.from(rows) as _, i (i)');
      expect(render(back, { n: 3 })).toBe(render(source, { n: 3 }));
      expect(render(source, { n: 3 })).toBe('<ul><li>0</li><li>1</li><li>2</li></ul>');
    });

    it('is told apart from a loop over the value by sameReactCode', () => {
      const spread = source.replace('Array.from(rows, (_, i) => <li key={i}>{i}</li>)', '[...(rows ?? [])].map((_, i) => <li key={i}>{i}</li>)');
      expect(() => render(spread, { n: 3 })).toThrow();
      expect(sameReactCode(source, spread, 'App.jsx')).toBe(false);
      const orEmpty = source.replace('Array.from(rows,', 'Array.from(rows ?? [],');
      expect(sameReactCode(orEmpty, spread, 'App.jsx')).toBe(false);
    });

    it('keeps an iterable and a literal working, and the ?? [] it had', () => {
      const set = 'export default function App({ xs }) {\n  return <ul>{Array.from(xs ?? [], (x) => <li key={x}>{x}</li>)}</ul>;\n}\n';
      const converted = roundTrip(set);
      expect(converted.left).toEqual([]);
      expect(converted.same).toBe(true);
      for (const xs of [new Set([1, 2]), [3], undefined]) expect(render(converted.back, { xs })).toBe(render(set, { xs }));
      const literal = roundTrip('export default function App({ n }) {\n  return <ul>{Array.from({ length: n }, (_, i) => <li key={i} />)}</ul>;\n}\n');
      expect(literal.same).toBe(true);
      expect(literal.code).toContain('each { length: n } as _, i (i)');
    });
  });

  describe('a name that a hoisted alias would read from another scope', () => {
    const spring = `import { animated } from '@react-spring/web';\n`;

    it('is left as JSX where a parameter or a local shadows an imported member', () => {
      const param = `${spring}export default function App({ animated }) {\n  return <animated.div>hi</animated.div>;\n}\n`;
      const local = `${spring}export default function App() {\n  const animated = { div: 'section' };\n  return <animated.div>hi</animated.div>;\n}\n`;
      for (const source of [param, local]) {
        const { code, left, same } = roundTrip(source, 'App.tsx');
        expect(same).toBe(true);
        expect(left.map((l) => l.reason)).toEqual(["BraceML reads 'animated.div' as a tag with a class. Give the component an upper-case name"]);
        expect(code).toBe(source);
      }
    });

    it('is still aliased in a component that does not shadow it, and refused in the one that does', () => {
      const source = `${spring}export default function App() {\n  return <animated.div>hi</animated.div>;\n}\nexport function B({ animated }) {\n  return <animated.div>hi</animated.div>;\n}\n`;
      const { code, left, same, converted } = roundTrip(source, 'App.tsx');
      expect(same).toBe(true);
      expect(converted).toBe(1);
      expect(left).toHaveLength(1);
      expect(code).toContain('const AnimatedDiv = animated.div;');
      expect(code).toContain('<animated.div>hi</animated.div>');
    });

    it('is not called the same by sameReactCode when the alias reads the module-level one', () => {
      const source = `${spring}export default function App({ animated }) {\n  return <animated.div>hi</animated.div>;\n}\n`;
      const hoisted = `${spring}const AnimatedDiv = animated.div;\nexport default function App({ animated }) {\n  return <AnimatedDiv>hi</AnimatedDiv>;\n}\n`;
      const props = { animated: { div: (p: any) => React.createElement('i', null, p.children) } };
      expect(render(source, props, tag('x'))).toBe('<i>hi</i>');
      expect(render(hoisted, props, tag('x'))).toBe('<b>xhi</b>');
      expect(sameReactCode(source, hoisted, 'App.tsx')).toBe(false);
      const unshadowed = `${spring}export default function App() {\n  return <animated.div>hi</animated.div>;\n}\n`;
      expect(sameReactCode(unshadowed, `${spring}const AnimatedDiv = animated.div;\nexport default function App() {\n  return <AnimatedDiv>hi</AnimatedDiv>;\n}\n`, 'App.tsx')).toBe(true);
    });

    it('does the same for a component with an underscore, shadowed by a parameter or a local const', () => {
      const declared = "function _Card() {\n  return 'outer';\n}\n";
      const param = `${declared}export default function App({ _Card }) {\n  return <div><_Card /></div>;\n}\n`;
      const local = `${declared}export default function App() {\n  const _Card = () => 'inner';\n  return <div><_Card /></div>;\n}\n`;
      for (const source of [param, local]) {
        const { left, same, code } = roundTrip(source, 'App.tsx');
        expect(same).toBe(true);
        expect(left).toHaveLength(1);
        expect(code).toBe(source);
      }
      const hoisted = `${declared}const Card = _Card;\nexport default function App({ _Card }) {\n  return <div><Card /></div>;\n}\n`;
      const props = { _Card: () => 'inner' };
      expect(render(param, props)).toBe('<div>inner</div>');
      expect(render(hoisted, props)).toBe('<div>outer</div>');
      expect(sameReactCode(param, hoisted, 'App.tsx')).toBe(false);
    });

    it('is not fooled by a binding in a scope that does not hold the element', () => {
      const source = `${spring}export function A() {\n  const f = (animated) => animated;\n  return <animated.div>hi</animated.div>;\n}\n`;
      const { left, same, converted } = roundTrip(source, 'App.tsx');
      expect(same).toBe(true);
      expect(left).toEqual([]);
      expect(converted).toBe(1);
    });
  });

  describe('the name of a member component', () => {
    it('does not rename the property of a member to an alias of an import with its name', () => {
      const source = `import { _Arrow } from './a';\nimport * as Icons from './icons';\nexport default function App() {\n  return <Icons._Arrow />;\n}\n`;
      const { code, same, left } = roundTrip(source, 'App.tsx');
      expect(same).toBe(true);
      expect(left).toEqual([]);
      expect(code).toContain('const Icons_Arrow = Icons._Arrow;');
      expect(code).not.toContain('const Arrow = _Arrow');
    });

    it('reads the head of <_UI.button /> as the import it is', () => {
      const source = `import { _UI } from './ui';\nexport default function App() {\n  return <_UI.button>x</_UI.button>;\n}\n`;
      const { code, same, left } = roundTrip(source, 'App.tsx');
      expect(same).toBe(true);
      expect(left).toEqual([]);
      expect(code).toContain('const UIButton = _UI.button;');
      const bare = roundTrip(`import * as X from './x';\nexport default function App() {\n  return <_UI.button />;\n}\n`, 'App.tsx');
      expect(bare.left.map((l) => l.reason)).toEqual(["BraceML reads '_UI.button' as a tag with a class. Give the component an upper-case name"]);
    });
  });

  describe('the import of Fragment from react', () => {
    it('is left alone when it is a type, and cut at its own place otherwise', () => {
      const typed = `import { type Fragment, useState } from 'react';\nexport default function App() {\n  const [a] = useState(1);\n  return <div>{a}</div>;\n}\n`;
      const kept = roundTrip(typed, 'App.tsx');
      expect(kept.code).toContain("import { type Fragment, useState } from 'react';");
      expect(kept.same).toBe(true);
      const value = `import { useState, Fragment } from 'react';\nexport default function App() {\n  const [a] = useState(1);\n  return <div><Fragment key="k">{a}<b /></Fragment></div>;\n}\n`;
      const cut = roundTrip(value, 'App.tsx');
      expect(cut.same).toBe(true);
      expect(cut.code).toContain("import { useState } from 'react';");
      const typedFirst = `import { Fragment, type ReactNode, useState } from 'react';\nexport default function App(): ReactNode {\n  const [a] = useState(1);\n  return <div><Fragment key="k">{a}<b /></Fragment></div>;\n}\n`;
      expect(roundTrip(typedFirst, 'App.tsx').code).toContain("import { type ReactNode, useState } from 'react';");
    });
  });
});
