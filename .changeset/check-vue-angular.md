---
'@braceml/cli': minor
'@braceml/vue': minor
'@braceml/angular': minor
'@braceml/core': minor
---

`braceml check` type-checks Vue projects with their own `vue-tsc` and Angular projects with `ngc`, and reports each error at its line and column in the BraceML source. `compileAngularWithMap` from `@braceml/angular` returns a template with its source map, `transformVue` returns segments, and the vue and angular source maps point at columns.
