---
'@braceml/cli': patch
---
`braceml copy-jsx <dir>` where `<dir>` is itself a symlink or junction copies the real folder, not the link, so the marker `.gitignore` and the compiled templates can't be written into the real source, and an `-o` inside or around the real source is refused when it is named through a link. `braceml build -t angular` reads the project's `@Component` selectors once, not once per template.
