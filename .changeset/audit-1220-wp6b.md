---
'@braceml/core': patch
'@braceml/markdown': patch
'@braceml/html': patch
---
In an `md` text, the private-use characters U+E000 to U+E003 written in the text, such as the glyphs of an icon font, are printed as written: before, U+E002 and U+E003 became `&#123;` and `&#125;`, and U+E000, digits and U+E001 were read as an expression, which printed the value of another expression. The same holds with the `markdown()` option of `@braceml/markdown`, which hides the braces of code as two characters the text doesn't hold (`markdownCodeMarks`). The inline Markdown nests at most 200 levels of elements, those of the template around the text included; past that the text is kept as written. A template that writes the characters `\0` or `\x01` itself keeps them when the output is tracked for a source map (the Svelte preprocessor, the Vite plugins, `braceml check`): a mark holds a random key, and `leadingMark` reads one.
