---
'@braceml/angular': minor
'@braceml/cli': minor
---

Add an Angular target. `@braceml/angular` exports `compileAngular(source)`, which prints Angular 17+ templates: `if`, `each` and `switch` become `@if`, `@for` and `@switch`, `@const` becomes `@let`, snippets become `ng-template`s rendered with `ngTemplateOutlet`, `@render children()` becomes `<ng-content />`, and `x={e}` becomes `[x]="e"`. Literal `{`, `}` and `@` in text are escaped, and i18n ICU messages (`{count, plural, …}`, `select`, `selectordinal`) are printed as they are. Angular's own `(event)`, `[prop]` and `#ref` syntax passes through, and Svelte-only features are errors that suggest the Angular form. In the CLI, `-t angular` compiles one file and `braceml build <dir> -t angular [--watch]` writes `x.component.html` next to each `x.component.braceml`.
