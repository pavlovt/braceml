# BraceML for Zed

Highlighting for `.braceml` files, from the grammar in [`../tree-sitter-braceml`](../tree-sitter-braceml).

Until the extension is in Zed's registry, install it as a dev extension: open the command palette, run
`zed: install dev extension` and pick this folder (`editors/zed`). Zed compiles the grammar itself, so it needs
the repository to be on GitHub at the `rev` in `extension.toml`.

`languages/braceml/highlights.scm` and `injections.scm` are copies of the grammar's queries. After changing
a query there, copy it here and update `rev` in `extension.toml` to the commit that has the change.
