---
'@braceml/markdown': patch
---
Full Markdown text: a `<style>` or `<script>` no longer turns the `{name}` expressions after it into literal text, the text of a `<script>` or `<style>` is raw as in BraceML (the braces of a code span in it stay braces, with no private-use characters) and an expression that holds `</script` or `</style` is an error, a comment keeps its `{expr}` and code-span braces, and literal text such as `bRaCeMl0bRaCeMl` is no longer read as the placeholder of an expression, however it is spelled (`&#98;RaCeMl0&#98;RaCeMl`, `&#x62;`, in a link destination or title): the text is converted twice, with two different placeholders, and converted again with longer ones if an expression comes back a different number of times.
