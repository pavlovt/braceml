---
'@braceml/cli': patch
---
`braceml check` no longer passes `--threshold` and `--fail-on-warnings` to `tsc`, `vue-tsc` and `ngc`, skips a dangling link in `node_modules`, copes with a file that became a folder or the other way round, strips empty Eleventy front matter, prints the errors of a template once in `--watch`, and keeps the continuation lines of an `ngc` error. A `package.json` that is not JSON, and an error of the file system, are one line and exit 1. `braceml agents CLAUDE.md` no longer warns about itself. `braceml build --watch` skips dot folders and reads the selectors of components added while it runs.
