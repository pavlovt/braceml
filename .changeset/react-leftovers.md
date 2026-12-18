---
'@braceml/convert': patch
---
`braceml migrate` converts a React `<Fragment key="a">` (a key that is a string) to `key "a" { … }`, and a component whose name starts with an underscore, `<_Chat>`, which BraceML can't read as a tag: `const Chat = _Chat;` goes after the imports, for an import or a function declaration of the file. An empty fragment (`return <></>;`) and a list item without a key stay JSX, as before: `null` is not the same element, and a made-up key changes the code.
