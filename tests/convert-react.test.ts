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
      'export const A = ({ xs }) => <ul>{xs.map((x) => { if (!x) return null; return <li key={x}>{x}</li>; })}</ul>;',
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
    expect(why('<ul>{on && items.map((x) => (x ? <li key={x} /> : null))}</ul>')).toContain('A .map whose callback');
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
    expect(template('<ul>{Array.from(items, (x) => <li key={x}>{x}</li>)}</ul>')).toContain('each items as x (x)');
  });
});

describe('sameReactCode', () => {
  const same = (a: string, b: string) => sameReactCode(a, b, 'a.jsx');

  it('ignores what renders the same', () => {
    expect(same('x = a && <p/>', 'x = a ? <p></p> : null')).toBe(true);
    expect(same('x = xs.map((x) => <p key={x}/>)', 'x = Array.from(xs ?? [], (x) => <p key={x} />)')).toBe(true);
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
    expect(reasons('<b\n      // @ts-expect-error\n      bad={1}\n    />')).toEqual(directive);
    expect(reasons('<ul>{items.map((x) => <li key={/* @ts-ignore */ x} />)}</ul>')).toEqual(directive);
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
