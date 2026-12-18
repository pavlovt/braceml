---
'@braceml/convert': patch
---
`braceml migrate` joins an expression written over several lines in a Vue or Angular template (an object in `:style`, a conditional in `{{ … }}`, a `v-if`, `@if` or `@for` header) when no string or template literal has a line break in it, instead of leaving the file as it is for any quote or `//`. A template literal over lines, a `//` comment, a block comment over lines and a line break between statements (also after `++` or `--`) are still refused. The check that the BraceML compiles back to the same template now compares the whitespace inside a string in a Vue expression exactly, and a spaced string in the text of a Vue or Svelte expression is no longer collapsed to one space.
