---
'@braceml/cli': minor
'@braceml/core': patch
'@braceml/angular': patch
---
`braceml migrate` and `braceml build` take `--allow-unknown-tags`. In an Angular project, `migrate`, `build` and `check` accept the selectors with no dash that the project's own `@Component`s declare (`<collapsible>`). `migrate` says to use the flag when it leaves files for an unknown element. `allowUnknownTags` can also be a list of names.
