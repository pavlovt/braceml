---
'@braceml/convert': patch
'@braceml/cli': patch
---
`braceml migrate` compares the markup as Svelte keeps it, so it no longer adds or drops the space between two elements or blocks. A file where BraceML can't keep that space is left alone and listed.
