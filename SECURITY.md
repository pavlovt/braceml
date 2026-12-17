# Security policy

## Reporting a vulnerability

Please report it privately with GitHub's private vulnerability reporting: open the
[Security tab of pavlovt/braceml](https://github.com/pavlovt/braceml/security) and choose "Report a vulnerability".
Don't open a public issue for it. Say what you found, the template or data that shows it and the version. You will
get an answer as soon as possible, and a fix is released with a note in the changelog.

## In scope

- The escaping of the HTML renderer and the trust boundary that [docs/server.md](docs/server.md) describes under
  "What the renderer trusts", in `@braceml/html`, `@braceml/express` and `@braceml/eleventy`: data that reaches
  the page or chooses a file, a view or a prop it should not.
- The files the CLI (`@braceml/cli`) writes or reads outside the paths it was given.
- The editor extensions (VS Code and the others in `editors/`) and the language server.

## Out of scope

A template is code: it is compiled to JavaScript and runs in your process. A template that a developer wrote, or
a template file an attacker can already write, is trusted, so what it does is not a vulnerability.

## Supported versions

The latest released minor version of the `@braceml/*` packages. Fixes are released there.
