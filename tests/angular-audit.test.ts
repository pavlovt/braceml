import { CssSelector, DomElementSchemaRegistry, SelectorMatcher, createCssSelectorFromNode, parseTemplate } from '@angular/compiler';
import { describe, expect, it } from 'vitest';
import { lint, parse } from '@braceml/core';
import { compileAngular } from '@braceml/angular';

// Tests for audit 12-20 WP10. Angular's own packages are the oracle: `parseTemplate` for the syntax, and
// `DomElementSchemaRegistry`, the DOM schema that ngtsc asks when it reports NG8002, for the properties of an element.

const registry = new DomElementSchemaRegistry();
const ng = (source: string, options = {}) => compileAngular(source, options).trimEnd();

/** the Angular parser's errors for a template, as text; '' when there are none */
const parseErrors = (template: string) => (parseTemplate(template, 'x.component.html', {}).errors ?? []).map(String).join('\n');

/** the inputs of the first element of a template: name and kind (0 property, 1 attribute, 2 class, 3 style) */
function inputsOf(template: string): { name: string; type: number }[] {
  const { nodes } = parseTemplate(template, 'x.component.html', {});
  return ((nodes[0] as unknown as { inputs?: { name: string; type: number }[] } | undefined)?.inputs ?? []).map(({ name, type }) => ({ name, type }));
}

const failure = (source: string, options = {}): string => {
  try {
    compileAngular(source, options);
  } catch (err) {
    return (err as Error).message;
  }
  throw new Error(`'${source}' compiled`);
};

/** whether a directive with this selector is applied to the first element of a template, as ngtsc matches them */
function matches(template: string, selector: string): boolean {
  const { nodes } = parseTemplate(template, 'x.component.html', {});
  const matcher = new SelectorMatcher<number>();
  matcher.addSelectables(CssSelector.parse(selector), 1);
  let hit = false;
  matcher.match(createCssSelectorFromNode(nodes[0] as never), () => void (hit = true));
  return hit;
}

/** what ngtsc does for a property binding on an element: maps the name (`for` to `htmlFor`), then asks the registry */
const hasDomProperty = (tag: string, name: string) => registry.hasProperty(tag, registry.getMappedPropName(name), []);

/** the elements of Angular's DOM schema that are plain tags */
const elements = registry.allKnownElementNames().filter((t) => /^[a-z][a-z0-9]*$/.test(t));

describe('on… on a component (Q4)', () => {
  it('reads online and once as inputs, not as the events line and ce', () => {
    expect(ng('app-badge online={x}')).toBe('<app-badge [online]="x"></app-badge>');
    expect(ng('app-badge once={x}')).toBe('<app-badge [once]="x"></app-badge>');
    expect(parseErrors(ng('app-badge online={x}'))).toBe('');
    expect(inputsOf(ng('app-badge once={x}'))).toEqual([{ name: 'once', type: 0 }]);
  });

  it('still rejects a DOM event, with the Angular syntax in the hint', () => {
    expect(failure('app-badge onclick={save}')).toContain('Write (click)="save($event)"');
    expect(failure('app-badge onchange={x}')).toContain('Write (change)="x($event)"');
    expect(failure('app-badge ontouchstart={x}')).toContain('Write (touchstart)="x($event)"');
    expect(failure('app-badge onoffline={x}')).toContain('Write (offline)="x($event)"');
  });

  it('knows every event of Angular\'s DOM schema', () => {
    const known = new Set<string>();
    for (const tag of [...registry.allKnownElementNames(), 'unknown']) for (const event of registry.allKnownEventsOfElement(tag)) known.add(event);
    expect(known.size).toBeGreaterThan(100);
    const missed = [...known].filter((event) => !/is not supported by the 'angular' target/.test(failureOrEmpty(`app-badge on${event}={x}`)));
    expect(missed).toEqual([]);
  });

  it('changes nothing on an HTML element', () => {
    expect(failure('div online={x}')).toContain('Write (line)="x($event)"');
    expect(failure('button onclick={x}')).toContain('Write (click)="x($event)"');
    expect(failure('ng-container onclick={x}')).toContain('Write (click)="x($event)"');
  });

  it('leaves a static value alone', () => {
    expect(ng('app-badge online')).toBe('<app-badge online></app-badge>');
    expect(ng("app-badge online='yes'")).toBe('<app-badge online="yes"></app-badge>');
  });

  it('rejects the events that Vue knows too, compositionstart and visibilitychange', () => {
    expect(failure('app-badge oncompositionstart={x}')).toContain('Write (compositionstart)="x($event)"');
    expect(failure('app-badge onvisibilitychange={x}')).toContain('Write (visibilitychange)="x($event)"');
  });

  it('warns that on + a name that is no DOM event is an input, with the way to write the output', () => {
    const warnings = (source: string, target: 'angular' | 'vue' = 'angular') => lint(parse(source), source, { target }).map((d) => d.message);
    const [message, ...others] = warnings('app-dialog onsave={f}');
    expect(others).toEqual([]);
    expect(message).toContain("'onsave'");
    expect(message).toContain('<app-dialog>');
    expect(message).toContain('(save)="handler($event)"');
    expect(warnings('app-badge online={x}')).toHaveLength(1);
    // an HTML element, a DOM event, a static value, ng-container and the other target
    expect(warnings('div onsave={f}')).toEqual([]);
    expect(warnings('app-badge onclick={f}')).toEqual([]);
    expect(warnings("app-badge onsave='x'")).toEqual([]);
    expect(warnings('ng-container onsave={f}')).toEqual([]);
    expect(warnings('app-dialog onsave={f}', 'vue')).toEqual([]);
  });
});

function failureOrEmpty(source: string): string {
  try {
    compileAngular(source);
    return '';
  } catch (err) {
    return (err as Error).message;
  }
}

describe('x={e} on an HTML element: [x] or [attr.x] (Q5)', () => {
  it('Angular says a td has no property colspan, and has colSpan; the parser takes both', () => {
    expect(hasDomProperty('td', 'colspan')).toBe(false);
    expect(hasDomProperty('td', 'colSpan')).toBe(true);
    expect(parseErrors('<td [colspan]="n"></td>')).toBe('');
  });

  it('prints [attr.x] for an attribute that has no property of that name', () => {
    expect(ng('td colspan={n}')).toBe('<td [attr.colspan]="n"></td>');
    expect(ng('td rowspan={n}')).toBe('<td [attr.rowspan]="n"></td>');
    expect(ng('div role={r}')).toBe('<div [attr.role]="r"></div>');
    expect(ng('input list={id}')).toBe('<input [attr.list]="id">');
  });

  // Angular's MaxLengthValidator and MinLengthValidator are `[maxlength][ngModel]`, `[maxlength][formControl]` and
  // `[maxlength][formControlName]`: a selector matches the name of a property binding, never `attr.maxlength`
  it('prints [attr.maxlength] where no form directive reads it, and [maxlength] where one does', () => {
    expect(ng('input maxlength={n}')).toBe('<input [attr.maxlength]="n">');
    expect(ng('input minlength={n}')).toBe('<input [attr.minlength]="n">');
    const selector = '[maxlength][ngModel],[maxlength][formControl],[maxlength][formControlName]';
    // the old output: the validator is not applied, with no error
    expect(matches('<input [attr.maxlength]="n" [(ngModel)]="v">', selector)).toBe(false);
    expect(matches('<input [maxlength]="n" [(ngModel)]="v">', selector)).toBe(true);
    for (const form of ['[(ngModel)]="v"', '[ngModel]="v"', 'ngModel', '[formControl]="c"', 'formControl="c"', 'formControlName="f"', '[formControlName]="f"']) {
      const out = ng(`input maxlength={n} minlength={m} ${form}`);
      expect(out).toContain('[maxlength]="n"');
      expect(out).toContain('[minlength]="m"');
      expect(matches(out, '[maxlength][ngModel],[maxlength][formControl],[maxlength][formControlName]')).toBe(true);
      expect(parseErrors(out)).toBe('');
    }
  });

  it('prints [maxlength] for a form directive written as ngModel={x} or in any order', () => {
    expect(ng('input ngModel={v} maxlength={n}')).toBe('<input [ngModel]="v" [maxlength]="n">');
    expect(ng('textarea [(ngModel)]="v" minlength={n}')).toBe('<textarea [(ngModel)]="v" [minlength]="n"></textarea>');
  });

  it('leaves the other attribute-only names alone next to a form directive', () => {
    expect(ng('input list={id} role={r} [(ngModel)]="v"')).toBe('<input [attr.list]="id" [attr.role]="r" [(ngModel)]="v">');
  });

  it('keeps [x] where Angular has the property', () => {
    expect(ng('input value={v}')).toBe('<input [value]="v">');
    expect(ng('img src={s}')).toBe('<img [src]="s">');
    expect(ng('a href={u}')).toBe('<a [href]="u"></a>');
    expect(ng('td colSpan={n}')).toBe('<td [colSpan]="n"></td>');
    expect(ng('label htmlFor={id}')).toBe('<label [htmlFor]="id"></label>');
  });

  it('keeps [for], [readonly] and [tabindex]: Angular maps them to htmlFor, readOnly and tabIndex', () => {
    // the audit says label for={id} is NG8002; ngtsc maps the name before it asks the schema
    expect(registry.getMappedPropName('for')).toBe('htmlFor');
    expect(hasDomProperty('label', 'for')).toBe(true);
    expect(ng('label for={id}')).toBe('<label [for]="id"></label>');
    expect(ng('input readonly={r}')).toBe('<input [readonly]="r">');
    expect(ng('div tabindex={i}')).toBe('<div [tabindex]="i"></div>');
  });

  it('keeps [x] for the input of a directive, which the schema does not know either', () => {
    expect(ng('input ngModel={x}')).toBe('<input [ngModel]="x">');
    expect(ng('a routerLink={x}')).toBe('<a [routerLink]="x"></a>');
    expect(ng('div tooltip={x}')).toBe('<div [tooltip]="x"></div>');
    expect(ng('div foo={x}')).toBe('<div [foo]="x"></div>');
  });

  it('keeps [x] on a component, whose inputs the schema does not describe', () => {
    expect(ng('app-cell colspan={n}')).toBe('<app-cell [colspan]="n"></app-cell>');
    expect(ng('app-field role={r}')).toBe('<app-field [role]="r"></app-field>');
  });

  it('keeps the other forms', () => {
    expect(ng('td colspan=2')).toBe('<td colspan="2"></td>');
    // an interpolation is a property binding too: colspan="{{ n }}" is NG8002, attr.colspan="{{ n }}" is not
    expect(ng('td colspan="{n}"')).toBe('<td attr.colspan="{{ n }}"></td>');
    expect(ng('td colSpan="{n}"')).toBe('<td colSpan="{{ n }}"></td>');
    expect(inputsOf(ng('td colspan="a {n}"'))).toEqual([{ name: 'colspan', type: 1 }]);
    expect(ng('div aria-label={l}')).toBe('<div [attr.aria-label]="l"></div>');
    expect(ng('svg { path d={x} }')).toContain('<path [attr.d]="x"></path>');
  });

  // HTML attributes whose DOM property Angular's schema spells with capitals (colSpan) or lacks (role)
  const attributeOnly = (
    'role accesskey alink allowfullscreen allowpaymentrequest bgcolor capture cellpadding cellspacing choff codebase codetype colspan contenteditable ' +
    'controlslist crossorigin datetime dirname disablepictureinpicture disableremoteplayback elementtiming enterkeyhint fetchpriority formenctype ' +
    'formmethod formnovalidate formtarget frameborder imagesizes imagesrcset inputmode is ismap itemid itemprop itemref itemscope itemtype list ' +
    'longdesc marginheight marginwidth maxlength minlength nohref nomodule noresize noshade novalidate nowrap playsinline popovertarget ' +
    'popovertargetaction referrerpolicy rowspan scrollamount scrolldelay truespeed usemap valign valuetype vlink'
  ).split(' ');

  it('prints [attr.x] for those attributes on every element of the schema that lacks the property', () => {
    const wrong: string[] = [];
    let attributes = 0;
    for (const tag of elements) {
      for (const name of attributeOnly) {
        const out = ng(`${tag} ${name}={v}`, { allowUnknownTags: true });
        const [input] = inputsOf(out);
        if (!input) continue;
        attributes++;
        // never [attr.x] where Angular has the property; never [x] where it has not
        if (input.type === 0 && !hasDomProperty(tag, name)) wrong.push(`${tag} ${name}: ${out} (NG8002)`);
        if (input.type === 1 && hasDomProperty(tag, name)) wrong.push(`${tag} ${name}: ${out} (has a property)`);
      }
    }
    expect(attributes).toBeGreaterThan(5000);
    expect(wrong).toEqual([]);
  });

  it('covers the attributes that Angular spells with capitals on some element', () => {
    // the properties of the schema that are the camel-case spelling of an HTML attribute
    const missed = new Set<string>();
    for (const tag of elements) {
      for (const property of registry.allKnownAttributesOfElement(tag)) {
        const name = property.toLowerCase();
        if (property === name || attributeOnly.includes(name) || hasDomProperty(tag, name)) continue;
        missed.add(name);
      }
    }
    // what is left has no attribute of that name: DOM-only properties (innerHTML, srcObject), the aria* reflections, which are
    // aria-* attributes, and names that are written with a hyphen in HTML (accept-charset, http-equiv)
    expect([...missed].filter((n) => !/^aria/.test(n)).sort()).toEqual([
      'acceptcharset', 'classlist', 'classname', 'currenttime', 'defaultchecked', 'defaultmuted', 'defaultplaybackrate', 'defaultselected',
      'defaultvalue', 'htmlfor', 'httpequiv', 'innerhtml', 'innertext', 'outerhtml', 'outertext', 'playbackrate',
      'popovertargetelement', 'preservespitch', 'rellist', 'returnvalue', 'scrollleft', 'scrolltop', 'selectedindex', 'selectiondirection',
      'selectionend', 'selectionstart', 'srcobject', 'textcontent', 'tfoot', 'thead', 'valueasdate', 'valueasnumber', 'virtualkeyboardpolicy',
    ]);
  });
});

describe('@const with several declarations', () => {
  it('is something Angular rejects', () => {
    expect(parseErrors('@let x = 1, y = 2;')).toContain('Unexpected token');
    expect(parseErrors('@let x = 1;\n@let y = 2;')).toBe('');
  });

  it('is an error in the angular target, with a hint', () => {
    expect(failure('@const x = 1, y = 2')).toContain("one name per '@const'");
    expect(failure('@const x = 1, y = 2')).toContain("is not supported by the 'angular' target");
    expect(failure('@const x = 1,')).toContain("one name per '@const'");
    expect(failure('@const x = a, b')).toContain("one name per '@const'");
  });

  it('reads a comma inside brackets, a string or a template literal as part of the expression', () => {
    for (const expression of ['x = f(1, 2)', 'x = [1, 2]', 'x = { a: 1, b: 2 }', "x = a ? 'b,c' : \"d,e\"", 'x = `a, ${b}`', 'x = (a, b) => a', 'x = /,/.test(s)']) {
      const out = ng(`@const ${expression}`);
      expect(out).toBe(`@let ${expression};`);
    }
    expect(parseErrors(ng('@const x = f(1, 2)'))).toBe('');
  });

  it('keeps one declaration per @const', () => {
    expect(ng('@const total = a + b')).toBe('@let total = a + b;');
  });
});

describe('class: and style: directives', () => {
  it('does not need a fix for class:w-1/2: the Angular parser takes [class.w-1/2] as the class w-1/2', () => {
    expect(ng('p class:w-1/2={ok}')).toBe('<p [class.w-1/2]="ok"></p>');
    expect(parseErrors('<p [class.w-1/2]="ok"></p>')).toBe('');
    expect(inputsOf('<p [class.w-1/2]="ok"></p>')).toEqual([{ name: 'w-1/2', type: 2 }]);
    expect(inputsOf(ng('p class:sm:w-1.5={ok}'))).toEqual([{ name: 'sm:w-1.5', type: 2 }]);
  });

  it('reads class:on="{x}" as class:on={x}, as the react and astro targets do', () => {
    expect(ng('p class:on="{x}"')).toBe('<p [class.on]="x"></p>');
    expect(ng('p class:w-1/2="{ok}"')).toBe('<p [class.w-1/2]="ok"></p>');
    expect(ng('p class:on="{ a ? b : c }"')).toBe('<p [class.on]="a ? b : c"></p>');
    expect(parseErrors(ng('p class:on="{x}"'))).toBe('');
  });

  it('keeps rejecting a quoted value that is not one expression', () => {
    expect(failure('p class:on="yes"')).toContain("A quoted 'class:on' value is not supported");
    expect(failure('p class:on="a {x}"')).toContain("A quoted 'class:on' value is not supported");
    expect(failure('p class:on="{x}{y}"')).toContain("A quoted 'class:on' value is not supported");
  });

  it('keeps class:on and class:on={x}', () => {
    expect(ng('p class:on')).toBe('<p [class.on]="on"></p>');
    expect(ng('p class:on={x}')).toBe('<p [class.on]="x"></p>');
  });
});

describe('ICU messages', () => {
  const icu = (expression: string) => ng(`p '{${expression}, plural, =0 {none} other {many}}'`);

  it('are read with a signal call, a chain, an optional chain or an index in front', () => {
    for (const head of ['n', 'a.b', 'items().length', 'items()?.length', 'a?.b', 'a[0]', 'a!.b', 'a ? b : c', "a['k']", 'a() ?? 1']) {
      const out = icu(head);
      expect(out).toBe(`<p>{${head}, plural, =0 {none} other {many}}</p>`);
      expect(parseErrors(out)).toBe('');
    }
  });

  it('are an Icu node for Angular, not an interpolation', () => {
    const { nodes } = parseTemplate(icu('items().length'), 'x.component.html', {});
    expect((nodes[0] as unknown as { children: object[] }).children[0].constructor.name).toBe('Icu');
  });

  it('takes select and selectordinal too', () => {
    expect(ng("p '{a?.kind, select, x {X} other {Y}}'")).toBe('<p>{a?.kind, select, x {X} other {Y}}</p>');
    expect(ng("p '{n(), selectordinal, one {#st} other {#th}}'")).toBe('<p>{n(), selectordinal, one {#st} other {#th}}</p>');
  });

  it('keeps an interpolation with a comma, or one that only looks like an ICU, as an interpolation', () => {
    expect(ng("p '{f(a, b)}'")).toBe('<p>{{ f(a, b) }}</p>');
    expect(ng("p '{a ? 'plural' : 'x'}'")).toBe("<p>{{ a ? 'plural' : 'x' }}</p>");
    expect(ng("p '{plural, plural}'")).toBe('<p>{{ plural, plural }}</p>');
  });
});

describe('errors', () => {
  const body = 'p {foo}\nimg {src}';

  it('compileAngular throws the first error with the others in its message, as the react and svelte compilers do', () => {
    const message = failure(body, { filename: 'a.braceml' });
    expect(message).toContain(':1:');
    expect(message).toContain('Other errors in this file:');
    expect(message).toContain("2:5 '{src}' opens a children block");
  });

  it('a single error has no list', () => {
    expect(failure('img {src}')).not.toContain('Other errors');
  });
});

describe('snippets of the same name in different scopes', () => {
  it('matches the arguments of @render to the snippet it sees, not to the last one of the template', () => {
    const out = ng(`if a {
  snippet row(x) { p '{x}' }
  @render row(1)
} else {
  snippet row(y, z) { p '{y}{z}' }
  @render row(1, 2)
}`);
    expect(out).toContain('<ng-container *ngTemplateOutlet="row; context: { x: 1 }" />');
    expect(out).toContain('<ng-container *ngTemplateOutlet="row; context: { y: 1, z: 2 }" />');
    expect(parseErrors(out)).toBe('');
  });

  it('takes the innermost snippet of a name, and the outer one outside', () => {
    const out = ng(`snippet row(x) { p '{x}' }
section {
  if a {
    snippet row(y) { b '{y}' }
    @render row(2)
  }
  @render row(1)
}`);
    expect(out).toContain('context: { y: 2 }');
    expect(out).toContain('context: { x: 1 }');
  });

  it('still takes a snippet that comes after the @render, or is declared in a block the render is not in', () => {
    expect(ng("@render row(1)\nsnippet row(x) { p '{x}' }")).toContain('context: { x: 1 }');
    expect(ng("if a { snippet row(x) { p '{x}' } }\n@render row(1)")).toContain('context: { x: 1 }');
  });
});
