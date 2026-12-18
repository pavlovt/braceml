---
'@braceml/core': patch
'@braceml/html': patch
'@braceml/react': patch
'@braceml/vue': patch
'@braceml/astro': patch
'@braceml/convert': patch
---
An empty `class=""` on a component is kept (`class: ''` in Svelte, Astro, Vue and the html renderer, `className=""` in React), so the component receives the prop, which differs from none when it gives `class` a default. On an element it is still dropped. `braceml migrate`'s check tells a component with an empty class from one without.
