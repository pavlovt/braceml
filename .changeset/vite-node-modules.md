---
'@braceml/react': patch
'@braceml/vue': patch
'@braceml/astro': patch
---

The Vite plugins leave a file under `node_modules` alone also when its path has backslashes, and match only a folder named `node_modules`.
