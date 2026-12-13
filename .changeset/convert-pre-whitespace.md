---
'@braceml/convert': patch
---

convert: whitespace inside `pre` and `textarea` is kept in nested elements, by `htmlToBraceml` (which no longer drops the elements inside `pre`), and compared exactly by the Svelte, Vue and Angular normalizers. The Vue converter reports an empty `:key` instead of crashing, and writes `<slot v-if>` and `<slot v-for>` as `@render`.
