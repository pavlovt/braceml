---
'@braceml/html': minor
'@braceml/cli': minor
---

Add components from files to the html target. `compileHtmlFile(path, { components })` from `@braceml/html/node` resolves an upper-case tag such as `Layout` to `Layout.braceml` in the given directories and compiles it into the same render function, with its attributes as data and its children as the `children` snippet. `compileHtmlFileModule` and `braceml page.braceml --module --components <dir>` bundle the components into one standalone module, and a `resolveComponent` option does the same for sources that aren't files. A page becomes async when a component it uses awaits.
