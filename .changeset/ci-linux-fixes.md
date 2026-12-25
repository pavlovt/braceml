---
'@braceml/html': patch
'@braceml/cli': patch
'@braceml/convert': patch
'@braceml/markdown': patch
---
An expression whose brackets nest more than 500 levels is a compile error with its place, on every Node version and platform. `braceml check` no longer stops with `ENOTDIR` on Linux and macOS when a file became a folder, and copies a file again when its copy has the same size and time. parse5 is 8.1.1, which fixes a denial of service.
