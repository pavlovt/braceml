((expression) @injection.content
  (#set! injection.language "javascript")
  (#set! injection.include-children))

((header) @injection.content
  (#set! injection.language "javascript"))

((line_expr) @injection.content
  (#set! injection.language "javascript"))

((spread_expr) @injection.content
  (#set! injection.language "javascript"))

((interpolation) @injection.content
  (#set! injection.language "javascript")
  (#set! injection.include-children))
