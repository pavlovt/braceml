---
'@braceml/svelte': patch
'@braceml/core': patch
---
svelte: a space a template ends with is kept when markup follows on the same line (`'Hello '</template><strong>`). `@braceml/svelte/eslint`: the processor forgets a file's earlier run, reports each BraceML syntax error with its reason, keeps a message on its source line, maps the end of the file, reports the template's lint warnings as warnings of the rule `braceml/lint`, and hands ESLint the copy under the file's own name. core: `joinWithMap` keeps a source-map segment for an indented first line, for text after `</template>` on the same line, and for the end of the file; `originalOffset` takes the source to stay on a line.
