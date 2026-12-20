---
'@braceml/cli': patch
---
`braceml lint` compiles a `@props` template with the same `--markdown` converter and `allowUnknownTags` list as its parse, skips `dist` and `build` folders like `check` and `copy-jsx` do, and prints files and problems in a fixed order. `braceml preview` keeps the default of a `@props` prop, lets a declared type win over a guess from an attribute, reads `(() => void)[]` and `{ a: number } & { b: string }` types, reads regexes and `${…}` with a `}` in a string in expressions, and no longer breaks the page for a `--css` file that holds `</style>`.
