---
'@braceml/cli': minor
'@braceml/svelte': minor
'@braceml/core': minor
---

`braceml check` type-checks a Svelte or SvelteKit project: it runs the project's `svelte-check` on a copy with each `<template lang="braceml">` block compiled, and reports every diagnostic at its line and column in the BraceML source. `--watch` checks again on change. `compileSvelteFile` from `@braceml/svelte` and `originalOffset` from `@braceml/core` map compiled positions back to the source, and the svelte target's source maps now carry columns.
