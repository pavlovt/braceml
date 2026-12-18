(comment) @comment

(tag_name) @tag
(type_arguments) @type
(prop_type) @type
(class_name) @attribute
(id_name) @constant

(attribute_name) @property
(unquoted_value) @string
(shorthand_attribute) @variable

(string_start) @string
(string_content) @string
(string_end) @string
(escape) @string.escape

(interpolation ["{" "}"] @punctuation.special)
(js_string) @string
(js_template) @string
(js_text) @variable
(header) @variable
(line_expr) @variable
(spread_expr) @variable

[
  "if"
  "else"
  "each"
  "await"
  "then"
  "catch"
  "key"
  "snippet"
  "switch"
  "case"
  "default"
  "defer"
  "placeholder"
  "loading"
  "error"
] @keyword

(special_name) @function.special
"doctype" @keyword
"as" @keyword
(doctype_value) @string

"..." @operator
">" @operator
"/-" @punctuation.special
"=" @operator

["{" "}" "(" ")"] @punctuation.bracket
