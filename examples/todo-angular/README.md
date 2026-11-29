# BraceML todo app: Angular

The [todo app](../todo-react) with Angular 22 templates written in BraceML. Each
`x.component.braceml` compiles to the `x.component.html` its component loads with
`templateUrl`. The generated files are git-ignored.

```sh
pnpm install
pnpm build
pnpm --filter braceml-example-todo-angular dev
pnpm --filter braceml-example-todo-angular check   # type-check the templates with ngc
```

`dev` compiles the templates once and starts `ng serve`. To recompile them while you edit,
run `pnpm --filter braceml-example-todo-angular watch` in a second terminal; `ng serve`
reloads when a generated file changes.

The app shows a list (`@for` with `track`), a form (`ngModel`), and a component,
`app-todo-item`, whose content is a projected snippet rendered with `ngTemplateOutlet`.
