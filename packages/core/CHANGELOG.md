# @braceml/core

## 0.4.0

No changes in this release.

## 0.3.0

### Minor Changes

- 6e5f91f: Add a formatter (`braceml fmt`), an HTML converter (`braceml convert`), a Prettier plugin and source maps for the Svelte preprocessor and the React Vite plugin. The language server now works in `.jsx` and `.tsx` templates and can format documents. Multi-line text in `pre` and `textarea` no longer gains indentation.

## 0.2.0

### Minor Changes

- 0bb847b: Add a language server with diagnostics, completion and hover. `BraceMLError` now has a `reason` property that holds the message without the position and code frame.

## 0.1.0

The first version, not published to npm.

### Minor Changes

- 930a016: The parser, the AST, errors with code frames and the markup printer shared by the targets, following `spec/SPEC.md` and its conformance fixtures.
