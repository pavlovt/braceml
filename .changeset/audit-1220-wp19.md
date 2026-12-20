---
'@braceml/convert': patch
---
`braceml migrate`: a Svelte special tag or snippet header with a regex or a comment in it is read with the shared scanner (`{@html a.replace(/\/\//g, '')}` no longer fails, a `}` in a snippet header's regex or comment no longer ends it); Vue's `<template #children>` and `<slot name="children">`, which are not the default slot, stay Vue's own elements; Angular's `attr.x="{{ … }}"` keeps its `attr.` where the target would not add it (`attr.title`).
