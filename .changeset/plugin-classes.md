---
'@braceml/core': minor
'@braceml/react': minor
'@braceml/vue': minor
'@braceml/astro': minor
---

`braceml({ classes: true })` in the React, Vue and Astro Vite plugins writes the classes the templates use to `.braceml/classes.txt` when a build starts and when a template changes, for Tailwind's `@source`. `@braceml/core/node` exports `collectClasses`, `writeClasses` and `classListHooks`.
