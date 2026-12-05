---
'@braceml/convert': minor
'@braceml/core': patch
---

`@braceml/convert/svelte` exports `svelteToBraceml(source)`, which converts the markup of a .svelte file to a `<template lang="braceml">` block, and `sameSvelteMarkup(a, b)`, which compares two files' markup. `svelte` is an optional peer dependency. The formatter no longer adds spaces to a one-line children block inside an embedded template.
