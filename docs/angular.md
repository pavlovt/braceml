# Using BraceML with Angular

This guide shows how to write Angular templates in BraceML. Your components stay ordinary
Angular classes with `templateUrl`, and your styles are untouched. Only the template file
changes, from `users.component.html` to `users.component.braceml`:

```svelte braceml
// users.component.braceml
ul.users {
  each users() as user (user.id) {
    li '{user.name}'
  } else {
    li.muted 'No users yet'
  }
}
```

```ts
// users.component.ts
@Component({
  selector: 'app-users',
  templateUrl: './users.component.html',
  styleUrl: './users.component.css',
})
export class UsersComponent {
  readonly users = input.required<User[]>();
}
```

The BraceML CLI compiles each `.braceml` file to the `.html` file next to it, which Angular
then builds as usual:

```html
<!-- users.component.html, generated -->
<ul class="users">
  @for (user of users(); track user.id) {
    <li>{{ user.name }}</li>
  } @empty {
    <li class="muted">No users yet</li>
  }
</ul>
```

## Setup

You need Angular 17 or later, because the output uses Angular's built-in control flow
(`@if`, `@for`). `@const` becomes `@let`, which needs Angular 18.1.

### 1. Install the CLI

```sh
npm i -D @braceml/cli
```

### 2. Generate the templates before Angular builds

Angular's build has no hook for other template languages, so the CLI writes the `.html`
files. Add it to your scripts:

```json
{
  "scripts": {
    "templates": "braceml build src -t angular",
    "watch:templates": "braceml build src -t angular --watch",
    "start": "braceml build src -t angular && ng serve",
    "build": "braceml build src -t angular && ng build"
  }
}
```

`braceml build <dir> -t angular` writes `x.component.html` next to each
`x.component.braceml` under `<dir>`, and skips `node_modules`. Only files named
`*.component.braceml` are compiled.

With `--source-map` it also writes `x.component.html.map` next to each output, which leads from a
position in the HTML back to the `.braceml` file. The HTML gets no `sourceMappingURL` comment,
because Angular would print it, so point your tool at the map file.

To move an existing project to BraceML, run `npx braceml migrate src`: it writes an
`x.component.braceml` for every `x.component.html` it can convert, and checks that each compiles back
to the same template. See the [language guide](language.md#migrating-an-angular-project).

While you work, run `npm run watch:templates` in a second terminal next to `npm start`.
The watcher rewrites a component's `.html` file when you save its `.braceml` file, and
`ng serve` reloads the page.

### 3. Ignore the generated files

```gitignore
*.component.html
```

If some components keep hand-written `.html` templates, list the generated files instead.

### 4. Use it in a component

```svelte braceml
// counter.component.braceml
button type=button (click)="count.set(count() + 1)" 'Clicked {count()} times'
```

```ts
// counter.component.ts
@Component({ selector: 'app-counter', templateUrl: './counter.component.html' })
export class CounterComponent {
  readonly count = signal(0);
}
```

A component without a `.braceml` file is left alone, so you can convert a project one
component at a time.

### 5. Optional: editor support

The [VS Code extension](../editors/vscode) highlights `.braceml` files, shows errors while
you type, completes elements, attributes and blocks, and formats files. It checks
templates with the Svelte rules, so a few Angular-only errors, such as an upper-case tag,
only show up when you run `braceml build`.

The Angular Language Service works on the generated `.html` files, so open one to see
Angular's own errors and types for a template. To see them at the `.braceml` source, run
`braceml check` (see [Type-checking](#type-checking)).

## Writing templates

The [language reference](language.md) covers the full syntax. This section covers what
you'll use most in Angular.

### Elements, text and expressions

Text is always quoted, and expressions in text go inside the quotes. They become Angular
interpolation:

```svelte braceml
h1.title 'Hello {user().name}'
a.button href="/users/{user().id}" 'Profile'
img src={user().avatar} alt="{user().name}'s avatar"
```

```html
<h1 class="title">Hello {{ user().name }}</h1>
<a class="button" href="/users/{{ user().id }}">Profile</a>
<img [src]="user().avatar" alt="{{ user().name }}'s avatar">
```

Expressions are Angular expressions, so pipes, signals, `?.` and `!` work:

```svelte braceml
p '{order.date | date:"short"}'
p '{(total$ | async) ?? 0} items'
```

Use `tag(` with no space before the `(` to spread attributes over several lines:

```svelte braceml
button.btn(
  type=button
  disabled={!ready()}
  (click)="save()"
) 'Save'
```

Angular reserves `{`, `}` and `@` in templates since version 17. A literal one in your
text is printed as an entity, so `p 'Mail me at a@b.com'` just works. For a literal brace,
write the entity yourself: `'A brace: &#123;'`. Angular decodes entities before it looks
for `{{`, so for a literal `{{`, also add `ngNonBindable`:
`p ngNonBindable '&#123;&#123; not bound &#125;&#125;'`.

### Text next to inline elements

For a sentence with inline elements, put the markup in the string:

```svelte braceml
p 'Hello <strong>{name()}</strong>, welcome.'
```

You can also put each piece on its own line. The quotes decide the spaces, so this prints
`Hello <strong>…</strong>, welcome.` with no space before the comma:

```svelte braceml
p {
  'Hello '
  strong '{name()}'
  ', welcome.'
}
```

### Bindings

BraceML's `name={expression}` becomes a property binding:

| BraceML                       | Angular                                  |
|-------------------------------|------------------------------------------|
| `.a.b` or `class="a b"`       | `class="a b"`                            |
| `disabled={busy}`             | `[disabled]="busy"`                      |
| `href="/users/{id}"`          | `href="/users/{{ id }}"`                 |
| `aria-label={label}`          | `[attr.aria-label]="label"`              |
| `td colspan={n}`              | `[attr.colspan]="n"`                      |
| `class={classes}`             | `[class]="classes"`, next to the static classes |
| `class:active={on}`           | `[class.active]="on"`                    |
| `class:active="{on}"`         | `[class.active]="on"`                    |
| `style:color={c}`             | `[style.color]="c"`                      |
| `style:color=red`             | `[style.color]="'red'"`                  |
| `circle cx={x}` inside `svg`  | `[attr.cx]="x"`                          |

Names with a dash, and every name inside `svg`, are bound as attributes, because they
aren't DOM properties. So are the HTML attributes that Angular's DOM schema has no property
of that name for: the property is spelled with capitals (`colspan` is `colSpan`, `maxlength` is
`maxLength`) or the schema lacks it (`role`, `list`). `[colspan]="n"` on a `td` is the error
"Can't bind to 'colspan' since it isn't a known property of 'td'", `[attr.colspan]="n"` is
not. Write the property's own spelling to bind the property (`colSpan={n}` is `[colSpan]="n"`).
Angular maps `for`, `readonly`, `tabindex` and `formaction` to their properties itself, so
`label for={id}` stays `[for]="id"`. The input of a directive (`ngModel={x}`, `routerLink={x}`) and
every input of a component (`app-cell colspan={n}`) stay `[x]`. So do `maxlength` and `minlength` on an element that has
`ngModel`, `formControl` or `formControlName`: Angular's `MaxLengthValidator` is `[maxlength][ngModel]`, which matches a
property binding and not `[attr.maxlength]`, so `input maxlength={n} [(ngModel)]="v"` prints `[maxlength]="n"` and the
validation works; without a form directive it is `[attr.maxlength]="n"`. An attribute binding sets the
attribute to the string of the value and removes it for `null` or `undefined`, so a boolean
attribute is `allowfullscreen={on ? '' : null}`.

In `class:name`, the value is the condition: `class:active={on}`, or `class:active="{on}"`
with the one expression in quotes. Any other quoted value is an error.

`[class]` accepts a string, an object or an array of class names. It doesn't accept
everything the other targets do: a falsy array entry becomes a class (`"false"`), a nested
array is joined with commas, and a bare `false` throws in development. Write
`class={on ? 'b' : ''}` or `class={{ b: on }}` rather than `class={on && 'b'}`.

### Events, two-way binding and references

Angular's own syntax passes through as you write it: `(event)`, `[prop]`, `[(model)]`,
`*directive`, `#ref`, `let-x` and animation triggers (`[@fade]`). Write events and forms
the Angular way:

```svelte braceml
form #form="ngForm" (ngSubmit)="save(form)" {
  label.field {
    'Email'
    input name=email type=email required [(ngModel)]="user.email" (keyup.enter)="save(form)"
  }
  button type=submit disabled={!form.valid} 'Save'
}
```

Quoted values of Angular attributes stay exactly as written, so object literals work:
`div [ngClass]="{ active: on, done: !on }"`.

Svelte's event and binding syntax has no meaning in Angular, so it is an error with the
Angular form in the message: `onclick={save}` suggests `(click)="save($event)"`, and
`bind:value={v}` suggests `[(ngModel)]="v"`.

On a component (a tag with a dash, such as `app-badge`), `on` followed by the name of a DOM
event is an event in the same way, but any other name is an input: `app-badge online={x}`
is `[online]="x"`, and `once={x}` is `[once]="x"`, since `line` and `ce` are no events. `braceml lint -t angular`
warns about such a name (`app-dialog onsave={f}` is the input `onsave`, not the output `save`: write
`(save)="handler($event)"`). The list of DOM event names is the same as the Vue target's (`DOM_EVENTS` in
`@braceml/core`). On an HTML element every `on…={…}` is an error.

### Components and content projection

Angular templates use selectors, which are lower-case names with a dash. Write them as
they are, and list the component in `imports`:

```svelte braceml
app-card title="Welcome" {
  p 'Glad you are here.'
}
```

An upper-case tag such as `Card` is an error that suggests the selector, `app-card`.

In the card, `@render children()` becomes `<ng-content />`. For named slots, use Angular's
`ng-content select` directly:

```svelte braceml
// card.component.braceml
section.card {
  header > ng-content select="[card-title]"
  @render children()
}
```

### Blocks

| BraceML                          | Angular                               |
|----------------------------------|---------------------------------------|
| `if a { … } else if b { … } else { … }` | `@if (a) { … } @else if (b) { … } @else { … }` |
| `if user$ \| async; as user { … }` | `@if (user$ \| async; as user) { … }` |
| `each xs as x, i (x.id) { … }`   | `@for (x of xs; track x.id; let i = $index) { … }` |
| `each xs as x { … } else { … }`  | `@for (x of xs; track $index) { … } @empty { … }` |
| `switch s { case 'a' { … } default { … } }` | `@switch (s) { @case ('a') { … } @default { … } }` |
| `defer on viewport { … } placeholder { … }` | `@defer (on viewport) { … } @placeholder { … }` |
| `snippet row(user) { … }`        | `<ng-template #row let-user="user">…</ng-template>` |
| `@render row(u)`                 | `<ng-container *ngTemplateOutlet="row; context: { user: u }" />` |
| `@render children()`             | `<ng-content />`                      |
| `@html raw`                      | `[innerHTML]="raw"` on the parent     |
| `@const y = x * 2`               | `@let y = x * 2;`                     |

```svelte braceml
each orders() as order (order.id) {
  @const total = order.price * order.quantity
  p class:first={$first} '{order.name}: {total | currency}'
} else {
  p.muted 'No orders yet'
}
```

- Angular requires `track`, so an `each` without a key tracks `$index`, which is how the
  other targets key it too. `$index`, `$first`, `$last`, `$even`, `$odd` and `$count` can
  be used inside the loop. To keep one under another name, write `@const last = $last` first in
  the body; `braceml migrate` does that for `let last = $last`.
- A condition that starts with `{` is an object literal in `@if ({ a: x | async }; as v)`. Write
  it in parentheses, `if ({ a: x | async }); as v { }`, so that the `{` doesn't open the children.
- `@for` can't destructure, so `each rows as [id, name]` and `each rows as { id }` are errors. Write
  `each rows as row` and use `@const` inside the loop.
- `key x { }` has no Angular form, so it is a loop over one item: `@for ($key of [x]; track $key) { }`.
  Its content is recreated when `x` changes.
- A `case` with several values (`case 'a', 'b'`) becomes an `@if` chain, because `@case`
  takes one value.
- Tags starting with `@` run to the end of the line.
- `@let` takes one declaration, so `@const x = 1, y = 2` is an error. Write one `@const` for each name.

### Snippets

A snippet becomes an `ng-template`, and `@render` an `ngTemplateOutlet`. Import
`NgTemplateOutlet` from `@angular/common` in the component.

```svelte braceml
snippet row(user, index) {
  li '{index}: {user.name}'
}
ul {
  each users() as u, i (u.id) {
    @render row(u, i)
  }
}
```

`@render` matches its arguments to the snippet's parameters by name, so the snippet must
be in the same template, and its parameters must be plain names. It takes the snippet of that
name that it sees: one next to it or in a block around it, the innermost first. Angular
keeps the references of a template (`#row`) in one scope per view, so two snippets of the same
name in the same view are an error in Angular: give them different names unless they are
in different blocks (`if` and `else`, say). A snippet without
arguments can come from anywhere, such as a `TemplateRef` input: `@render header()`
becomes `<ng-container *ngTemplateOutlet="header" />`.

You can also write `ng-template` and `ng-container` yourself, which is the way to use
`$implicit` or a context object from a library:

```svelte braceml
ng-template #item let-entry {
  li '{entry}'
}
```

### Internationalization

`i18n` attributes pass through, and ICU messages in text are printed as they are:

```svelte braceml
h1 i18n="@@welcome" 'Welcome'
p i18n '{count, plural, =0 {No items} =1 {One item} other {{{count}} items}}'
span i18n '{role, select, admin {Administrator} other {User}}'
```

A `{…}` whose content is an expression, a comma and `plural`, `select` or `selectordinal` is
read as an ICU message, such as `{items().length, plural, …}` or `{user?.kind, select, …}`. The comma
is the first one outside brackets and strings, so Angular reads an expression that holds a
comma, such as `f(a, b)`, as an error. Any other `{…}` is an interpolation.

### Not supported

These have no Angular equivalent and are errors: `await` (use
`@if (promise | async; as value)`), `@debug`, spreads (`{...props}`), `{@attach}`,
`use:`, `transition:`, `svelte:` elements, `doctype` and `@props` (declare props with `input()`).

### Styles

Styles stay in your `.css` or `.scss` file, or in `styles` in the component, so
encapsulation works as before. Classes from selectors are ordinary `class` attributes.

## Options

`compileAngular(source, options)` from `@braceml/angular` takes:

| Option             | Default     | Meaning                                       |
|--------------------|-------------|-----------------------------------------------|
| `filename`         | none        | The file name shown in error messages.        |
| `indent`           | two spaces  | Indentation of the generated markup.          |
| `allowUnknownTags` | `false`     | Accept any lower-case tag name, or only the names in a list. |

Leave `allowUnknownTags` off if you can. The check is what catches `p {name}`. Selectors
with a dash are always accepted. A selector with no dash (`selector: 'collapsible'`) is
accepted by `braceml build`, `braceml check` and `braceml migrate`, which read the selectors
of the `@Component`s under the project. A lower-case element from a library (`<qrcode>`) needs
`--allow-unknown-tags` on `build`, `check` and `migrate`; `ngc` then judges the tag. From the
API, pass `allowUnknownTags: true`, or a list of names.

## Compiling one file

```sh
npx @braceml/cli users.component.braceml -t angular -o users.component.html
```

From code:

```js
import { compileAngular } from '@braceml/angular';

const markup = compileAngular("p 'Hello {name}'"); // <p>Hello {{ name }}</p>
```

## Troubleshooting

**A change doesn't show up.** The watcher isn't running, so the `.html` file is old. Run
`braceml build src -t angular --watch` next to `ng serve`.

**`Unknown element 'name'`.** You most likely wrote an expression without quotes:
`p {name}`. Write `p '{name}'`. Tag names with typos give the same error.

**`<Card> is a component`.** Write the component's selector, such as `app-card`.

**`Can't bind to 'ngTemplateOutlet'`.** Add `NgTemplateOutlet` to the component's
`imports`. A template that uses `@render` with a snippet needs it.

**`Can't bind to 'x' since it isn't a known property`.** The name isn't a DOM property, and BraceML
didn't know it for an HTML attribute (it binds `colspan`, `role`, `maxlength` and the like as attributes).
Give it a dash, or bind the attribute yourself: `[attr.x]="value"`.

**`'@for' can't destructure`.** Write `each rows as row` and `@const id = row[0]` inside
the loop.

**An Angular error points at the `.html` file.** The line is in the generated file, and
the template it came from is the `.braceml` file with the same name. The generated file
keeps the structure of your template, so the place is easy to find.

**`input ' Name'` is an error.** Void elements can't have a body. Put the text on its own
line:

```svelte braceml
label {
  input type=checkbox
  ' Name'
}
```

**A class with a dot has no effect.** `.w-1.5` compiles to two classes, `w-1` and `5`.
Use `class="w-1.5"`, which merges with selector classes. With Tailwind, run
`braceml classes` and add its list as an `@source` (see the Tailwind section of the
[language guide](language.md#tailwind)), because Tailwind reads only the last class of a selector.

**A multi-line head fails.** Remove any space before the `(`: `button(`, not `button (`.

## Type-checking

`braceml check` builds the templates, runs the project's `ngc` with `strictTemplates` (from
the project's tsconfig), and reports every template error at its line and column in the
`.braceml` file instead of the generated `.html`:

```sh
npx braceml check            # in a project with angular.json
npx braceml check --watch    # check again when a .braceml, .ts or .json file changes
```

```text
src/app/app.component.braceml:21:22
Error: Type 'string' is not assignable to type 'Todo'. (ts2322)

ngc found 1 error and 0 warnings in 1 file
```

- It writes `x.component.html` next to each `x.component.braceml`, as `braceml build` does,
  so the check sees the current templates.
- It uses the tsconfig in `angular.json`'s build options, and `ngc --noEmit`, so nothing
  else is written.
- A BraceML syntax error is reported as an error too.

## Limitations

- `ng build` and the debugger still point at the generated `.html` file. `braceml check`
  maps type errors back to the `.braceml` file.
- The language server checks `.braceml` files with the Svelte rules, not the Angular ones.
- Templates must be in separate files. Inline `template:` strings in a component aren't
  compiled.

## A complete app

[examples/todo-angular](../examples/todo-angular) is a todo app in Angular 22 with signals:
a list with `@for`, a form with `ngModel`, and a component whose content is a snippet
rendered with `ngTemplateOutlet`. [examples/todo-vue](../examples/todo-vue),
[examples/todo-svelte](../examples/todo-svelte) and
[examples/todo-react](../examples/todo-react) are the same app in the other frameworks.
