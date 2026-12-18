---
'@braceml/convert': patch
---

convert: `braceml migrate` converts a Vue `<slot>` with fallback content or other props, and a slot template whose props aren't `{ a, b }`, whose name has a dash or is dynamic, that has a `v-if`, or that sits in a lower-case component (`i18n-t`), writing Vue's own `slot` and `template #x` elements, which the Vue target passes through (roadmap 29.2 step 9).
