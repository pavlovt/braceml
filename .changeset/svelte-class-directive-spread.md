---
'@braceml/core': patch
---

core (svelte target): a `class:` directive whose name Svelte can't read (`class:w-1/2`) is an error next to a spread, where the spread's `class` replaced the class array, and its quoted form (`class:w-1/2="{x}"`) goes into the array too.
