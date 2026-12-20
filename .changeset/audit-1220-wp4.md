---
'@braceml/html': patch
---
`componentResolver` refuses a component file that is a link to a file outside its directory, and a name that holds a path, and reads the file whose real path it checked; its errors point at the component's tag in the template that uses it, as a `BraceMLError` with the file and line. `render` says a directory is "View not found" instead of throwing `EISDIR`.
