---
'@braceml/prettier-plugin': minor
---

Format the templates in `.svelte`, `.astro`, `.jsx` and `.tsx` files. The plugin wraps `prettier-plugin-svelte` and `prettier-plugin-astro` (optional peer dependencies; list `@braceml/prettier-plugin` after them) and Prettier's `babel`, `babel-ts` and `typescript` parsers. A template in a `.vue` file is now indented under `<template>`, as `braceml fmt` indents it.
