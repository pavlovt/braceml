---
'@braceml/core': patch
---
`classNames` (and so `braceml classes`) now lists the unquoted keys of an object in `class={…}`, such as `flex` and `hidden` in `class={{ flex: on, hidden: !open }}`; before, only strings were read and Tailwind left those classes out.
