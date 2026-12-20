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

; `{...props}` is an object with a spread, so it reads as JavaScript as it is
((braced_spread) @injection.content
  (#set! injection.language "javascript")
  (#set! injection.include-children))

; `{@attach fn}` is not JavaScript with its braces: the code after `@attach` is
((attach
   [(js_text) (js_string) (js_template) (js_braces)] @injection.content)
  (#set! injection.language "javascript")
  (#set! injection.combined))

; a text after a language name, as in js'…', html`…` and md'''…''', is that language
((text
   (string_start) @_start
   (string_content) @injection.content)
  (#match? @_start "^js")
  (#set! injection.language "javascript")
  (#set! injection.combined))

((text
   (string_start) @_start
   (string_content) @injection.content)
  (#match? @_start "^html")
  (#set! injection.language "html")
  (#set! injection.combined))

((text
   (string_start) @_start
   (string_content) @injection.content)
  (#match? @_start "^md")
  (#set! injection.language "markdown")
  (#set! injection.combined))
