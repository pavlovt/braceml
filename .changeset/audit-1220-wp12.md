---
'@braceml/core': patch
---
`findTemplates` skips a `<script lang="ts" generics="T extends Record<string, unknown>">` whose attribute holds a `<`, and no longer takes `<template-card lang="braceml">`, a `lang` whose quotes don't match or `data-lang` for a template; it reads the tagged templates of a `.jsx` or `.tsx` file with `walkCode`, so one after a `'https://…'` on the same line is found and one in a comment, a string or a regex is not. `@const x = $state<Item[]>([])` and `$derived<number>(…)` are runes: the svelte target prints `{const …}` and the other targets report them.
