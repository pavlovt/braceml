---
'@braceml/astro': minor
'@braceml/react': minor
---

`@braceml/astro` compiles BraceML to the markup of `.astro` components with `compileAstro`, and its integration (`integrations: [braceml()]`) compiles `<template lang="braceml">` in `.astro` files; `@braceml/astro/vite` is the Vite plugin on its own. `@braceml/react/compiler` exports the JSX printer and its helpers, which the astro target extends.
