---
'@braceml/core': patch
---
In an `md` text, a backtick run that no later run of the same length closes is text, all of it, as in CommonMark: ``` ```hello`` ``` is no longer a backtick and the code `hello`, and the braces of `{x}` after such a run are an expression again. Many such runs take linear time; before, a run of 20000 backticks took about a second.
