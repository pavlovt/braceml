import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { compileAngular } from '@braceml/angular';
import { angularToBraceml, sameAngularMarkup, UnsupportedError } from '@braceml/convert/angular';

/** converts, compiles back and compares, as `braceml migrate` does */
function roundTrip(source: string): { braceml: string; same: boolean } {
  const braceml = angularToBraceml(source)!;
  const back = compileAngular(braceml);
  return { braceml, same: sameAngularMarkup(source, back) };
}

describe('angularToBraceml', () => {
  it('converts elements, attributes, text and interpolation', () => {
    const source = [
      '<div class="card kind-{{ kind }}" [title]="name" (click)="go($event)" [(ngModel)]="v" #box *ngIf="ok" [ngClass]="{ on: active }" disabled>',
      '  Hello {{ name | uppercase }}! <b>bold</b> and <a href="/x">link</a>.',
      '  <input type="text">',
      '  <app-card [item]="item" />',
      '  <p>Text</p>',
      '</div>',
      '',
    ].join('\n');
    const { braceml, same } = roundTrip(source);
    expect(braceml).toContain("Hello {name | uppercase}!");
    expect(braceml).toContain('(click)="go($event)"');
    expect(braceml).toContain("p 'Text'");
    expect(same).toBe(true);
  });

  it('converts blocks', () => {
    const source = [
      '@if (items.length > 0; as n) {',
      '  @let total = items.length;',
      '  <p>{{ total }} items</p>',
      '  @for (item of items; track item.id; let i = $index) {',
      '    <li>{{ i }}: {{ item.name }}</li>',
      '  } @empty {',
      '    <li>None</li>',
      '  }',
      '} @else if (loading) {',
      '  <p>Loading</p>',
      '} @else {',
      '  <p>Empty</p>',
      '}',
      '@switch (mode) {',
      "  @case ('grid') { <p>Grid</p> }",
      '  @default { <p>List</p> }',
      '}',
      '@for (tag of tags; track $index) {',
      '  <span>{{ tag }}</span>',
      '}',
      '@defer (on viewport; prefetch on idle) {',
      '  <app-chart></app-chart>',
      '} @placeholder (minimum 500ms) {',
      '  <p>Chart</p>',
      '} @loading (after 100ms; minimum 1s) {',
      '  <app-spinner></app-spinner>',
      '} @error {',
      '  <p>Failed</p>',
      '}',
      '',
    ].join('\n');
    const { braceml, same } = roundTrip(source);
    expect(braceml).toContain('each items as item, i (item.id)');
    expect(braceml).toContain('@const total = items.length');
    expect(braceml).toContain('defer on viewport; prefetch on idle {');
    expect(same).toBe(true);
  });

  it('converts an object literal as the condition of an @if, with or without an alias', () => {
    const source = [
      '@if ({ isNotActive: (link$ | async), n: 1 }; as idp) {',
      '  <p>{{ idp.isNotActive }}</p>',
      '} @else if ({ ok: ok$ | async }.ok) {',
      '  <p>ok</p>',
      '}',
      '',
    ].join('\n');
    const { braceml, same } = roundTrip(source);
    expect(braceml).toContain('if ({ isNotActive: (link$ | async), n: 1 }); as idp {');
    expect(same).toBe(true);
    expect(sameAngularMarkup('@if ({ a: 1 }; as x) { y }', '@if (({ a: 1 }); as x) { y }')).toBe(true);
    expect(sameAngularMarkup('@if ({ a: 1 }; as x) { y }', '@if (({ a: 2 }); as x) { y }')).toBe(false);
    expect(sameAngularMarkup('@if (a; as x) { y }', '@if ((a); as x) { y }')).toBe(false);
  });

  it('converts the loop variables of an @for to @const lines that Angular reads the same', () => {
    const source = [
      '@for (key of keys; track $index; let last = $last) {',
      '  <span>{{ key }}</span>',
      '  @if (!last) { <i>+</i> }',
      '}',
      '@for (a of list; track a; let i = $index, isFirst = $first; let isOdd = $odd) {',
      '  <b>{{ i }}{{ isFirst }}{{ isOdd }}</b>',
      '}',
      '',
    ].join('\n');
    const { braceml, same } = roundTrip(source);
    expect(braceml).toContain('each keys as key {\n  @const last = $last');
    expect(braceml).toContain('each list as a, i (a) {\n  @const isFirst = $first\n  @const isOdd = $odd');
    expect(same).toBe(true);
    // a different loop variable, or another value, is not the same template
    expect(sameAngularMarkup(source, source.replace('let last = $last', 'let last = $first'))).toBe(false);
    expect(sameAngularMarkup('@for (a of b; track a; let l = $last) { x }', '@for (a of b; track a) { @let l = $last; x }')).toBe(true);
    expect(sameAngularMarkup('@for (a of b; track a; let l = $last) { x }', '@for (a of b; track a) { @let m = $last; x }')).toBe(false);
    expect(sameAngularMarkup('@for (a of b; track a; let l = $last) { x }', '@for (a of b; track a) { x }')).toBe(false);
  });

  it('keeps comments, ng-template, ng-content and svg', () => {
    const source = '<!-- note -->\n<ng-template #t let-x="x"><b>{{ x }}</b></ng-template>\n<ng-content select="a" />\n<svg viewBox="0 0 4 4"><circle [attr.cx]="x" r="2"></circle></svg>\n';
    expect(roundTrip(source).same).toBe(true);
  });

  it('keeps text with quotes, backslashes and a brace in an interpolation', () => {
    expect(roundTrip(`<p>It's "quoted" \\ and {{ x ? '}' : '{' }}</p>\n`).same).toBe(true);
  });

  it('returns null for an empty template', () => {
    expect(angularToBraceml('  \n')).toBeNull();
  });

  it('reports what it does not convert', () => {
    expect(() => angularToBraceml('<Foo />')).toThrow('upper-case');
    expect(() => angularToBraceml('<p>{{ a</p>')).toThrow(UnsupportedError);
  });

  it('is told apart by sameAngularMarkup when the template differs', () => {
    expect(sameAngularMarkup('<p>a</p>', '<p>a</p>\n')).toBe(true);
    expect(sameAngularMarkup('<p>a  b</p>', '<p>a b</p>')).toBe(true);
    expect(sameAngularMarkup('<p>a</p>', '<p>b</p>')).toBe(false);
    expect(sameAngularMarkup('<p class="a">x</p>', '<p class="b">x</p>')).toBe(false);
    expect(sameAngularMarkup('<p>{{ a }}</p>', '<p>{{ b }}</p>')).toBe(false);
    expect(sameAngularMarkup('<!-- a --><p></p>', '<!-- b --><p></p>')).toBe(false);
  });
});

describe('the fixtures as a corpus', () => {
  it('converts each expected.angular, and what converts compiles back to the same template', () => {
    const root = fileURLToPath(new URL('../spec/fixtures/', import.meta.url));
    const failures: string[] = [];
    let converted = 0;
    for (const name of readdirSync(root)) {
      const file = join(root, name, 'expected.angular');
      if (!existsSync(file)) continue;
      const source = readFileSync(file, 'utf8');
      try {
        const out = angularToBraceml(source);
        if (out === null) continue;
        converted++;
        if (!sameAngularMarkup(source, compileAngular(out))) failures.push(`${name}: differs`);
      } catch (error) {
        if (!(error instanceof UnsupportedError)) failures.push(`${name}: ${(error as Error).message.split('\n')[0]}`);
      }
    }
    expect(failures).toEqual([]);
    expect(converted).toBeGreaterThan(20);
  });
});

describe('angular whitespace in pre and textarea', () => {
  it('refuses text with whitespace in pre and in an element nested in it', () => {
    expect(() => angularToBraceml('<pre><code>a\n  b</code></pre>')).toThrow('whitespace');
    expect(() => angularToBraceml('<pre>a\n  b</pre>')).toThrow('whitespace');
    expect(roundTrip('<pre><code>x y</code></pre>').same).toBe(true);
  });

  it('compares whitespace inside pre and textarea exactly, and elsewhere loosely', () => {
    expect(sameAngularMarkup('<pre><code>a\n  b</code></pre>', '<pre><code>a b</code></pre>')).toBe(false);
    expect(sameAngularMarkup('<textarea>a  b</textarea>', '<textarea>a b</textarea>')).toBe(false);
    expect(sameAngularMarkup('<div> a\n b </div>', '<div>a b</div>')).toBe(true);
  });
});

describe('the space inside an element BraceML prints inline (angular)', () => {
  it('round trips a line break between two @if blocks inside text', () => {
    expect(roundTrip('<p>You@if (a) {<b>x</b>}\n@if (b) {<b>y</b>}</p>').same).toBe(true);
  });

  it('round trips a line break between two elements inside an element with text', () => {
    expect(roundTrip('<p>a <b><i>x</i>\n<i>y</i></b></p>').same).toBe(true);
    expect(roundTrip('<p>a <i>x</i> <i>y</i></p>').same).toBe(true);
  });
});

describe('an expression over several lines with a string or a comment (angular)', () => {
  it('is joined in an interpolation with a conditional and a pipe', () => {
    const source = "<span>{{\n  (type === 'PROJECT'\n    ? T.A.B\n    : T.A.C\n  ) | translate\n}}</span>\n<i>{{\n  isOn() ? 'check' : 'off'\n}}</i>\n<b>{{\n  T.X\n    | translate\n      : {\n          date: f(d) | localeDate: 'short',\n        }\n}}</b>\n";
    const { braceml, same } = roundTrip(source);
    expect(braceml).toContain("{(type === 'PROJECT' ? T.A.B : T.A.C ) | translate}");
    expect(braceml).toContain("{isOn() ? 'check' : 'off'}");
    expect(same).toBe(true);
  });

  it('is joined in the head of @if, @for and @switch, and in @let', () => {
    const source = [
      "@if (",
      "  p.key === 'JIRA' &&",
      "  IS_WEB &&",
      "  !isOn()",
      ") {",
      '  <p>a</p>',
      '}',
      '@for (',
      '  entry of entries();',
      "  track entry.id + ':' + entry.key",
      ') {',
      '  <p>{{ entry }}</p>',
      '}',
      "@let label =",
      "  (T.X | translate) + ': ' + year.key;",
      '<p>{{ label }}</p>',
      '',
    ].join('\n');
    const { braceml, same } = roundTrip(source);
    expect(braceml).toContain("if p.key === 'JIRA' && IS_WEB && !isOn() {");
    expect(braceml).toContain("each entries() as entry (entry.id + ':' + entry.key) {");
    expect(braceml).toContain("@const label = (T.X | translate) + ': ' + year.key");
    expect(same).toBe(true);
  });

  it('is joined in an attribute with an interpolation', () => {
    const source = "<button title=\"{{ T.A | translate }} {{\n  kb.x ? '[' + kb.x + ']' : ''\n}}\" [matTooltip]=\"a ?\n  'x' : 'y'\">x</button>\n";
    const { braceml, same } = roundTrip(source);
    expect(braceml).toContain("title=\"{T.A | translate} {kb.x ? '[' + kb.x + ']' : ''}\"");
    expect(same).toBe(true);
  });

  it('keeps the spaces inside a string and reads // inside a string as text', () => {
    const source = "<p>{{ f('a  b',\n  'http://x') }}</p>\n";
    const { braceml, same } = roundTrip(source);
    expect(braceml).toContain("{f('a  b', 'http://x')}");
    expect(same).toBe(true);
  });

  it('refuses a // comment and a template literal over lines', () => {
    expect(() => angularToBraceml('<p>{{ a // c\n  + b }}</p>')).toThrow('comment');
    expect(() => angularToBraceml('@if (a // c\n  && b) { x }')).toThrow('comment');
    expect(() => angularToBraceml('<p>{{ `a\n  b` }}</p>')).toThrow('over several lines');
  });

  it('compares a string exactly and the layout around it loosely', () => {
    // (Angular itself collapses the spaces of a text, also inside an interpolation, so only an attribute tells them apart)
    expect(sameAngularMarkup("<p [title]=\"f('x  y')\">a</p>", "<p [title]=\"f('x y')\">a</p>")).toBe(false);
    expect(sameAngularMarkup("<p>{{ a ?\n 'x' : 'y' }}</p>", "<p>{{ a ? 'x' : 'y' }}</p>")).toBe(true);
    expect(sameAngularMarkup("<p>{{ a ?\n 'x' : 'y' }}</p>", "<p>{{ a ? 'x' : 'z' }}</p>")).toBe(false);
  });

  it('still refuses a line break that separates statements', () => {
    expect(() => angularToBraceml("<button (click)=\"a = 'x'\n  b = 'y'\">x</button>")).toThrow();
  });
});

describe('a line break between statements in an event handler', () => {
  it('is not turned into one statement: the file is refused, or the comparison sees it', () => {
    const source = '<button (click)="a = 1\n  b = 2">x</button>';
    let result: ReturnType<typeof roundTrip> | null = null;
    try {
      result = roundTrip(source);
    } catch {
      // Angular reads statements separated by `;` only, so it rejects this
    }
    if (result) expect(result.same).toBe(false);
    expect(() => angularToBraceml('<button (click)="() => {\n a = 1\n b = 2\n}">x</button>')).toThrow();
  });

  it('keeps a handler with semicolons', () => {
    expect(roundTrip('<button (click)="a = 1;\n  b = 2">x</button>').same).toBe(true);
  });
});

describe('@for that tracks the index by its alias, and an empty class attribute', () => {
  it('converts `track i; let i = $index`, which is `track $index`', () => {
    const source = '@for (col of cols; track i; let i = $index) {\n  <p>{{ col }}</p>\n}\n';
    expect(roundTrip(source).same).toBe(true);
    // the key of a loop that tracks something else is kept
    expect(roundTrip('@for (col of cols; track col; let i = $index) {\n  <p>{{ i }}</p>\n}\n').same).toBe(true);
  });

  it('does not take `track i` for the index when `i` is something else', () => {
    expect(sameAngularMarkup('@for (a of b; track i; let k = $index) { x }', '@for (a of b; track $index; let k = $index) { x }')).toBe(false);
  });

  it('leaves out an empty class attribute, which sets no class, and keeps one with a class', () => {
    for (const markup of ['<span class="">x</span>', "<span class=' '>x</span>", '<span class>x</span>']) {
      const { braceml, same } = roundTrip(`${markup}\n`);
      expect(same, markup).toBe(true);
      expect(braceml).not.toContain('class');
    }
    expect(roundTrip('<span class="a">x</span>\n').braceml).toContain('class="a"');
    expect(sameAngularMarkup('<span class="a">x</span>', '<span>x</span>')).toBe(false);
  });
});

describe('the spaces at the edge of a block body in a line with text', () => {
  // `[ · ]`: the spaces around the dot are page content, and the body prints with none added
  const source = '<div>@if (a) {\n Step:\n <b>x</b>\n @if (b) {\n ·\n }\n <b>y</b>\n}</div>';

  it('are written in the quotes, so the page is the same', () => {
    const { braceml, same } = roundTrip(source);
    expect(braceml).toContain("' · '");
    expect(same).toBe(true);
    expect(compileAngular(braceml)).toContain('@if (b) { · }');
  });

  it('are told from a body that has none', () => {
    const back = (body: string) => `<div>@if (a) {\n  Step: <b>x</b>@if (b) {${body}}<b>y</b>\n}\n</div>\n`;
    expect(sameAngularMarkup(source, back(' · '))).toBe(true);
    expect(sameAngularMarkup(source, back('·'))).toBe(false);
    // in a list with no text the body prints one node per line, and the edges stay trimmed
    expect(sameAngularMarkup('@if (a) {\n @if (b) {\n ·\n }\n}', '@if (a) {\n @if (b) {·}\n}')).toBe(true);
  });
});

describe('a no-break space is not whitespace', () => {
  const nb = '\u00a0';

  it('is told from no space, and kept by the converter', () => {
    expect(sameAngularMarkup('<p>&nbsp;y</p>', '<p>y</p>')).toBe(false);
    expect(sameAngularMarkup(`<p>${nb}y</p>`, '<p>y</p>')).toBe(false);
    const { braceml, same } = roundTrip(`<p>${nb}y${nb}</p>`);
    expect(braceml).toContain(`p '${nb}y${nb}'`);
    expect(same).toBe(true);
  });
});

describe('audit 12-20 WP19', () => {
  it('keeps text with quotes next to an interpolation that has quotes (quoteText)', () => {
    const { same } = roundTrip(`<p>Don't "hi" {{ ok ? 'a' : "b" }}<span>hi</span></p>`);
    expect(same).toBe(true);
  });

  it('reads an interpolation and a @for header past a string with a ; (Angular rejects a regex with one itself)', () => {
    expect(roundTrip("<p>{{ a.split(';') }}</p>").same).toBe(true);
    expect(roundTrip("@for (x of xs.filter(y => y == ';'); track f(';')) {\n  <i>{{ x }}</i>\n}").same).toBe(true);
  });

  it('round trips [attr.x] and attr.x with the names the target prints as attributes', () => {
    expect(roundTrip('<td [attr.colspan]="n">x</td>').same).toBe(true);
    expect(roundTrip('<div [attr.role]="r" [attr.aria-label]="l"></div>').same).toBe(true);
    expect(roundTrip('<td attr.colspan="{{ n }}">x</td>').same).toBe(true);
    expect(roundTrip('<div attr.aria-label="x {{ t }}"></div>').same).toBe(true);
    expect(roundTrip('<app-x attr.aria-label="x {{ t }}"></app-x>').same).toBe(true);
    expect(roundTrip('<svg><circle attr.cx="{{ x }}" /></svg>').same).toBe(true);
  });

  it('keeps attr. on a name that is a property too: attr.title is not title', () => {
    const { braceml, same } = roundTrip('<div attr.title="{{ t }}"></div>');
    expect(braceml).toContain('attr.title=');
    expect(same).toBe(true);
  });

  it('keeps a comment in a textarea as the text it is', () => {
    const { same } = roundTrip('<textarea><!-- x --></textarea>');
    expect(same).toBe(true);
  });

  it('refuses several @case blocks that share one body: the angular target prints a case with several values as an @if', () => {
    const source = "@switch (a) {\n  @case ('a') @case ('b') {\n    <p>x</p>\n  }\n  @default {\n    <i>y</i>\n  }\n}";
    expect(() => angularToBraceml(source)).toThrow('Several @case blocks');
  });

  it("leaves 'track(x.id)' to Angular, which rejects it itself", () => {
    expect(() => angularToBraceml('@for (x of xs; track(x.id)) {\n  <i>{{ x }}</i>\n}')).toThrow(UnsupportedError);
  });
});
