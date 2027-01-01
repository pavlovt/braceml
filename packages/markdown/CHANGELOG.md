# @braceml/markdown

## 0.9.0

### Minor Changes

- f91827f: Audit 12-20 final: an expression as an attribute name in raw HTML of a Markdown text (`<a {x}>`) is an error, as `<{x}` is, where it printed an attribute `braceml0braceml=""`; the closing-tag check of `script` and `style` skips the end of a branch of an `if`, `switch` or `key` that is the last thing in the element, which is followed by the element's own end; `positionAt` clamps an offset past the end of the text to the end, with its column.

### Patch Changes

- fd5eced: Full Markdown text: a `<style>` or `<script>` no longer turns the `{name}` expressions after it into literal text, the text of a `<script>` or `<style>` is raw as in BraceML (the braces of a code span in it stay braces, with no private-use characters) and an expression that holds `</script` or `</style` is an error, a comment keeps its `{expr}` and code-span braces, and literal text such as `bRaCeMl0bRaCeMl` is no longer read as the placeholder of an expression, however it is spelled (`&#98;RaCeMl0&#98;RaCeMl`, `&#x62;`, in a link destination or title): the text is converted twice, with two different placeholders, and converted again with longer ones if an expression comes back a different number of times.
- 151b55d: In an `md` text, the private-use characters U+E000 to U+E003 written in the text, such as the glyphs of an icon font, are printed as written: before, U+E002 and U+E003 became `&#123;` and `&#125;`, and U+E000, digits and U+E001 were read as an expression, which printed the value of another expression. The same holds with the `markdown()` option of `@braceml/markdown`, which hides the braces of code as two characters the text doesn't hold (`markdownCodeMarks`). The inline Markdown nests at most 200 levels of elements, those of the template around the text included; past that the text is kept as written. A template that writes the characters `\0` or `\x01` itself keeps them when the output is tracked for a source map (the Svelte preprocessor, the Vite plugins, `braceml check`): a mark holds a random key, and `leadingMark` reads one.
- e54c48d: An expression whose brackets nest more than 500 levels is a compile error with its place, on every Node version and platform. `braceml check` no longer stops with `ENOTDIR` on Linux and macOS when a file became a folder, and copies a file again when its copy has the same size and time. parse5 is 8.1.1, which fixes a denial of service.
- Updated dependencies [f91827f]
- Updated dependencies [f91827f]
- Updated dependencies [151b55d]
- Updated dependencies [fd5eced]
- Updated dependencies [fd5eced]
- Updated dependencies [fd5eced]
- Updated dependencies [fd5eced]
- Updated dependencies [fd5eced]
- Updated dependencies [fd5eced]
- Updated dependencies [fd5eced]
- Updated dependencies [151b55d]
- Updated dependencies [fd5eced]
- Updated dependencies [151b55d]
- Updated dependencies [f3fa3a0]
- Updated dependencies [7d08513]
- Updated dependencies [5008361]
- Updated dependencies [39c46a4]
- Updated dependencies [e6b497c]
- Updated dependencies [7daacba]
- Updated dependencies [fd7be2b]
- Updated dependencies [f3a24dc]
- Updated dependencies [7a091de]
- Updated dependencies [b111341]
  - @braceml/core@0.9.0

## 0.8.1

### Patch Changes

- d73a36d: No code change: this release is the first of `@braceml/markdown` that goes out through the release workflow, which validates its npm trusted publisher. 0.8.0 was published by hand.
- @braceml/core@0.8.1

## 0.8.0

### Minor Changes

- c489df6: Full Markdown in `md` texts with the new `@braceml/markdown` package: pass `markdown: markdown()` to a compiler,
  preprocessor or Vite plugin, or `--markdown` to the CLI. Multi-line `md'''` and `` md` `` texts become headings,
  lists, tables and code blocks at compile time. The react target now keeps the line breaks of text with entities
  inside `pre`, and a line starting with a code fence no longer ends an `` md` `` text.
- e044528: All packages: Node 20 or newer is required (`engines.node` is `>=20`); Node 18 reached its end of life.

### Patch Changes

- f27d853: core, markdown: in an `md` text a code span or a code block is read before `{expr}`, so `` `{` `` and `` `}` `` in two spans no longer pair up; the inline reader leaves HTML tags and their attributes alone; `&` in an interpolated link stays as written for the targets; and `${x}` in the code of an `md` backtick text is no longer an error.
- 110390f: markdown: an expression right after `<` in `md` text is a BraceML error at the expression.
- bff3500: The nodes made from `md` text carry the spans of their `{…}` expressions, so a source map puts each expression at its own column.
- Updated dependencies [bbe9f02]
- Updated dependencies [0b412ce]
- Updated dependencies [7b400e4]
- Updated dependencies [4f845d4]
- Updated dependencies [48b8eae]
- Updated dependencies [ce5537a]
- Updated dependencies [af14883]
- Updated dependencies [e39258c]
- Updated dependencies [96f2f08]
- Updated dependencies [17c2450]
- Updated dependencies [bff7a78]
- Updated dependencies [e0f17f2]
- Updated dependencies [b07cab3]
- Updated dependencies [c489df6]
- Updated dependencies [170d364]
- Updated dependencies [a931da5]
- Updated dependencies [bfe2008]
- Updated dependencies [2fd2c31]
- Updated dependencies [c73a589]
- Updated dependencies [3bcfd1b]
- Updated dependencies [7669613]
- Updated dependencies [f27d853]
- Updated dependencies [110390f]
- Updated dependencies [e72e28c]
- Updated dependencies [4aeae8c]
- Updated dependencies [e044528]
- Updated dependencies [ca2124a]
- Updated dependencies [9a3f867]
- Updated dependencies [71fa8d0]
- Updated dependencies [faaba9f]
- Updated dependencies [ec1ffc3]
- Updated dependencies [f9cdbe9]
- Updated dependencies [4a4ebcb]
- Updated dependencies [67b04cc]
- Updated dependencies [b3ae867]
- Updated dependencies [8bacd8a]
- Updated dependencies [bff3500]
- Updated dependencies [2f12dc9]
- Updated dependencies [281dd02]
- Updated dependencies [715df48]
- Updated dependencies [65d0fc7]
- Updated dependencies [f7709ea]
- Updated dependencies [8a36751]
- Updated dependencies [b15e633]
  - @braceml/core@0.8.0
