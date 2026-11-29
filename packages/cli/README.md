# @braceml/cli

Command-line compiler for [BraceML](https://github.com/pavlovt/braceml), a brace-based HTML template language.

```sh
npx @braceml/cli page.braceml                       # HTML to stdout
npx @braceml/cli page.braceml -t svelte -o out.svelte
npx @braceml/cli build src -t angular --watch       # x.component.html per x.component.braceml
npx @braceml/cli check --watch                      # svelte-check on a Svelte project's BraceML blocks
npx @braceml/cli agents                             # add the BraceML reference to AGENTS.md
```

Installed in a project, the command is `braceml`. `braceml check` needs `svelte-check` in
the project: see [Type-checking](https://github.com/pavlovt/braceml/blob/main/docs/svelte.md#type-checking).
