import { describe, expect, it } from 'vitest';
import { compileAngular } from '@braceml/angular';

const ng = (source: string) => compileAngular(source).trimEnd();

describe('compileAngular', () => {
  it('prints switch cases with several values as an @if chain', () => {
    expect(ng(`switch s {\n  case 'a', 'b' {\n    p 'x'\n  }\n}`)).toBe(
      "@if ((s) === ('a') || (s) === ('b')) {\n  <p>x</p>\n}",
    );
  });

  it('tracks by $index when the key is the index', () => {
    expect(ng('each xs as x, i (i) { li }')).toContain('@for (x of xs; track $index; let i = $index) {');
  });

  it('turns a class={…} binding into [class] next to the static classes', () => {
    expect(ng('p.a class={cls}')).toBe('<p class="a" [class]="cls"></p>');
  });

  it('keeps Angular bindings and template references as written', () => {
    expect(ng('input #box [(ngModel)]="name" (keyup.enter)="go(box.value)"')).toBe(
      '<input #box [(ngModel)]="name" (keyup.enter)="go(box.value)">',
    );
  });

  it('passes a quoted style: value as a string', () => {
    expect(ng('p style:color=red')).toBe(`<p [style.color]="'red'"></p>`);
  });

  it('prints ICU messages as they are', () => {
    expect(ng("p i18n '{count, plural, =0 {none} =1 {one item} other {{{count}} items}}'")).toBe(
      '<p i18n>{count, plural, =0 {none} =1 {one item} other {{{count}} items}}</p>',
    );
    expect(ng("span '{ gender , select, male {he} other {they}}'")).toBe(
      '<span>{ gender , select, male {he} other {they}}</span>',
    );
  });

  it('keeps a comma expression an interpolation', () => {
    expect(ng("p '{a, b}'")).toBe('<p>{{ a, b }}</p>');
  });

  it('prints key as a loop over one item', () => {
    expect(ng('key route {\n  app-page\n}')).toBe('@for ($key of [route]; track $key) {\n  <app-page></app-page>\n}');
  });

  it('renders a snippet without arguments by name', () => {
    expect(ng('@render header?.()')).toBe('<ng-container *ngTemplateOutlet="header" />');
  });

  it.each([
    ['Card', '<Card> is a component. Angular templates use its selector, such as <app-card>'],
    ['UserCard', 'such as <app-user-card>'],
    ['@debug x', "'@debug' is not supported by the 'angular' target"],
    ['div {...props}', "A spread attribute is not supported by the 'angular' target"],
    ['div use:tip', "'use:tip' is not supported by the 'angular' target. Use an attribute directive"],
    ['div bind:this={el}', "'bind:this' is not supported by the 'angular' target. Use a template reference variable such as #el"],
    ['input bind:checked={on}', 'Write [(ngModel)]="on"'],
    ['button onclick={save}', `Write (click)="save($event)"`],
    ['button onclick={() => n++}', `Write (click)="handler($event)"`],
    ['@render row(x)', "'@render row(…)' needs a snippet named 'row' in this template"],
    ['snippet row(u: User) { p }', "Snippet parameter 'u: User' is not supported by the 'angular' target"],
    ['if a { @const { b } = a }', "'@let' can't destructure"],
    ['svelte:head { title }', "<svelte:head> is not supported by the 'angular' target"],
    ['p { @html a\n "b" }', "'@html' must be the only child of an HTML element in the 'angular' target"],
  ])('reports %s', (source, message) => {
    expect(() => compileAngular(source)).toThrow(message);
  });
});
