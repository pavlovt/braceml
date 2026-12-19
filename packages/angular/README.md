# @braceml/angular

Compile [BraceML](https://github.com/pavlovt/braceml) to Angular 17+ templates.

For AI coding agents: the BraceML reference is in `node_modules/@braceml/angular/dist/llms.txt`; `npx @braceml/cli agents` adds it to your AGENTS.md.

```sh
npm i -D @braceml/cli
npx braceml build src -t angular --watch
```

`braceml build` writes `x.component.html` next to each `x.component.braceml`, which the
component loads with `templateUrl`. Git-ignore the generated files.

```svelte braceml
// users.component.braceml
ul {
  each users() as user (user.id) {
    li '{user.name}'
  } else {
    li 'No users'
  }
}
```

`compileAngular(source)` is also exported for direct use. See the
[Angular guide](https://github.com/pavlovt/braceml/blob/main/docs/angular.md).
