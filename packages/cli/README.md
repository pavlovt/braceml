# @braceml/cli

Command-line compiler for [BraceML](https://github.com/pavlovt/braceml), a brace-based HTML template language.

```sh
npx @braceml/cli page.braceml                       # HTML to stdout
npx @braceml/cli page.braceml -t svelte -o out.svelte
npx @braceml/cli build src -t angular --watch       # x.component.html per x.component.braceml
npx @braceml/cli lint src --json                    # errors and warnings of templates, no project or type checker
npx @braceml/cli check --watch                      # svelte-check, vue-tsc or ngc on BraceML templates
npx @braceml/cli migrate src --dry-run              # convert a Svelte, Vue, Angular or React project
npx @braceml/cli classes src --watch               # class list for Tailwind's @source
npx @braceml/cli preview Card.braceml              # a page with sample data, reloaded on change
npx braceml fmt src/*.braceml --sort-classes       # format, with Tailwind classes in order
npx @braceml/cli agents                             # add the BraceML reference to AGENTS.md
npx @braceml/cli agents --target vue --target server  # only the sections for these targets
```

Installed in a project, the command is `braceml`. `--sort-classes` uses the project's
`prettier-plugin-tailwindcss` (0.7 or later); give `--tailwind-stylesheet src/app.css` (Tailwind v4) or
`--tailwind-config` (v3) so your own classes sort too. The Prettier config is not read. `braceml preview` is described in
[Previews](https://github.com/pavlovt/braceml/blob/main/docs/language.md#previews). `braceml check` uses the project's own checker:
`svelte-check` in a Svelte project, `vue-tsc` in a Vue project, `tsc` in a React one (where `--unused`
also reports unused names), `@angular/compiler-cli` in an Angular one and `tsc` in a server project (`@braceml/html`,
express or eleventy), where it checks the views against the types `@props` declares, and `--components <dir>` says where
the components are (see [Checking views](https://github.com/pavlovt/braceml/blob/main/docs/server.md#checking-views)). `braceml copy-jsx` writes compiled copies of
React templates for tools that read source files, such as message extractors. See Type-checking in the
[React](https://github.com/pavlovt/braceml/blob/main/docs/react.md#type-checking-and-unused-names), [Svelte](https://github.com/pavlovt/braceml/blob/main/docs/svelte.md#type-checking),
[Vue](https://github.com/pavlovt/braceml/blob/main/docs/vue.md#type-checking) and
[Angular](https://github.com/pavlovt/braceml/blob/main/docs/angular.md#type-checking) guides.
