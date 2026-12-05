# Editors

| Editor | Highlighting | Language server |
|---|---|---|
| VS Code | the [extension](../editors/vscode) | built in |
| Zed | the [Zed extension](../editors/zed) | not yet |
| Neovim | the tree-sitter grammar | `braceml-language-server` |
| Helix | the tree-sitter grammar | `braceml-language-server` |

The grammar is in [`editors/tree-sitter-braceml`](../editors/tree-sitter-braceml). It parses every
fixture of the language without errors, and ships highlights, JavaScript injections for expressions
and block headers, folds and indents. It is not published to npm: editors build it from this
repository. Install the server with `npm install -g @braceml/language-server`.

## Zed

Run `zed: install dev extension` from the command palette and pick `editors/zed`. Zed builds the grammar from
GitHub, so it needs the repository's `rev` in `extension.toml` to be pushed.

## Neovim

With [nvim-treesitter](https://github.com/nvim-treesitter/nvim-treesitter), register the parser and
filetype, then run `:TSInstall braceml`:

```lua
vim.filetype.add({ extension = { braceml = 'braceml' } })

vim.api.nvim_create_autocmd('User', {
  pattern = 'TSUpdate',
  callback = function()
    require('nvim-treesitter.parsers').braceml = {
      install_info = {
        url = 'https://github.com/pavlovt/braceml',
        location = 'editors/tree-sitter-braceml',
        files = { 'src/parser.c', 'src/scanner.c' },
        queries = 'queries',
      },
    }
  end,
})
```

Copy `editors/tree-sitter-braceml/queries/*.scm` to `~/.config/nvim/queries/braceml/` if your
nvim-treesitter version doesn't install the queries itself. For the language server:

```lua
vim.lsp.config('braceml', {
  cmd = { 'braceml-language-server', '--stdio' },
  filetypes = { 'braceml' },
  root_markers = { 'package.json', '.git' },
})
vim.lsp.enable('braceml')
```

## Helix

In `~/.config/helix/languages.toml`:

```toml
[language-server.braceml]
command = "braceml-language-server"
args = ["--stdio"]

[[language]]
name = "braceml"
scope = "source.braceml"
file-types = ["braceml"]
comment-tokens = ["//"]
block-comment-tokens = { start = "/*", end = "*/" }
indent = { tab-width = 2, unit = "  " }
language-servers = ["braceml"]

[[grammar]]
name = "braceml"
source = { git = "https://github.com/pavlovt/braceml", rev = "main", subpath = "editors/tree-sitter-braceml" }
```

Run `hx --grammar fetch && hx --grammar build`, then copy the grammar's `queries/*.scm` to
`~/.config/helix/runtime/queries/braceml/`. Helix reads its own capture names, so
some highlights may differ from the other editors.

## Working on the grammar

```powershell
cd editors/tree-sitter-braceml
pnpm generate   # grammar.js to src/parser.c, commit the result
pnpm test       # the corpus, the highlight test, and every spec/fixtures input
```

Newlines end an element, so the grammar has an external scanner ([`src/scanner.c`](../editors/tree-sitter-braceml/src/scanner.c)):
it ends an element's head at a line break, reads block headers like the parser does, and tells a `switch x {` block from SVG's `switch {`.
