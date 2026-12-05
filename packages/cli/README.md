# @braceml/cli

Command-line compiler for [BraceML](https://github.com/pavlovt/braceml), a brace-based HTML template language.

```sh
npx @braceml/cli page.braceml                       # HTML to stdout
npx @braceml/cli page.braceml -t svelte -o out.svelte
npx @braceml/cli build src -t angular --watch       # x.component.html per x.component.braceml
npx @braceml/cli check --watch                      # svelte-check, vue-tsc or ngc on BraceML templates
npx @braceml/cli migrate src --dry-run              # convert a Svelte project's templates
npx @braceml/cli classes src --watch               # class list for Tailwind's @source
npx @braceml/cli preview Card.braceml              # a page with sample data, reloaded on change
npx @braceml/cli agents                             # add the BraceML reference to AGENTS.md
```

Installed in a project, the command is `braceml`. `braceml preview` is described in
[Previews](https://github.com/pavlovt/braceml/blob/main/docs/language.md#previews). `braceml check` uses the project's own checker:
`svelte-check` in a Svelte project, `vue-tsc` in a Vue project and `@angular/compiler-cli` in an
Angular one. See Type-checking in the [Svelte](https://github.com/pavlovt/braceml/blob/main/docs/svelte.md#type-checking),
[Vue](https://github.com/pavlovt/braceml/blob/main/docs/vue.md#type-checking) and
[Angular](https://github.com/pavlovt/braceml/blob/main/docs/angular.md#type-checking) guides.
