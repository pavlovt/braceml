---
'@braceml/cli': patch
---

cli: `braceml check` names an invalid `tsconfig.json`, repoints `paths` that leave the project also with a `baseUrl`, reports an error in a file outside the project at that file, prints what `ngc` says when it fails without a diagnostic, copies a folder that appears while watching, and skips `.braceml`.
