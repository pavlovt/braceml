/// <reference types="tree-sitter-cli/dsl" />
// @ts-check

// BraceML: a newline ends an element's head, `{` opens children except right after `=`,
// and text is always quoted. The external scanner emits `_head_end` where an element without a
// body ends: at a newline, at a `}` and at the end of the file. Everywhere else newlines are
// plain whitespace.

const LANG = '(html|js|md)?';

// a class or id name: any character but whitespace and `. # { } ' " ( ) = >`, as in the parser's SELECTOR_STOP
const SELECTOR_NAME = /[^\s.#{}'"()=>]+/;

/**
 * A quoted text: an opening token that may start with a language name (`js'`), content, escapes,
 * `{…}` expressions, and the closing quote.
 */
function quoted($, open, close, content) {
  return seq(
    alias(token(open), $.string_start),
    repeat(choice(alias(token.immediate(content), $.string_content), $.escape, $.interpolation)),
    alias(token.immediate(close), $.string_end),
  );
}

/** a multi-line backtick text, whose end the scanner finds: other backticks are part of it */
function block($, start, content, end) {
  return seq(
    alias(start, $.string_start),
    repeat(choice(alias(content, $.string_content), $.escape, $.interpolation)),
    alias(end, $.string_end),
  );
}

module.exports = grammar({
  name: 'braceml',

  externals: ($) => [
    $._head_end, $.header, $.each_header, $.line_expr, $.switch_keyword, $.spread_expr, $.preview_value,
    $._block_start, $._block_content, $._block_end, $._md_block_start, $._md_block_content, $._md_block_end,
    $.props_head, $.prop_type, $.props_tail,
  ],

  extras: ($) => [/\s/, $.comment],

  conflicts: ($) => [],

  rules: {
    source_file: ($) => repeat($._node),

    _node: ($) =>
      choice(
        $.element,
        $.text,
        $.if_block,
        $.each_block,
        $.await_block,
        $.key_block,
        $.snippet_block,
        $.switch_block,
        $.defer_block,
        $.special_tag,
        $.doctype,
        $.dropped,
      ),

    comment: (_) =>
      token(
        choice(
          seq('//', /[^\n]*/),
          seq('/*', /[^*]*\*+([^/*][^*]*\*+)*/, '/'),
        ),
      ),

    // `/-` before a node drops that node
    dropped: ($) => seq('/-', $._node),

    // ----------------------------------------------------------------- elements

    element: ($) =>
      seq($._head, choice($.children, $.chain, $.text, $._head_end)),

    _head: ($) =>
      seq(
        $.selector,
        optional($.attribute_group),
        repeat($._attribute),
      ),

    selector: ($) =>
      choice(
        seq($.tag_name, optional($.type_arguments), repeat(choice($._class_imm, $._id_imm))),
        seq(choice($.class_name, $.id_name), repeat(choice($._class_imm, $._id_imm))),
      ),

    // `Tabs.Root` is a member component; a lower-case name after a dot is a class
    tag_name: (_) => token(/[A-Za-z][\w:$-]*(\.[A-Z][\w$-]*)*/),
    // a component's `<T>`; the `>` of a function type closes nothing
    type_arguments: ($) => seq(token.immediate('<'), repeat($._type_part), '>'),
    _type_part: ($) => choice($._type_nested, $.js_string, $.js_template, token(prec(-1, /([^<>='"`\/]|=>|=)+/)), $._js_slash),
    _type_nested: ($) => seq('<', repeat($._type_part), '>'),

    class_name: (_) => token(seq('.', SELECTOR_NAME)),
    id_name: (_) => token(seq('#', SELECTOR_NAME)),
    _class_imm: ($) => alias(token.immediate(prec(1, seq('.', SELECTOR_NAME))), $.class_name),
    _id_imm: ($) => alias(token.immediate(prec(1, seq('#', SELECTOR_NAME))), $.id_name),

    // `tag(` … `)`: newlines inside are plain whitespace, and `{name}` is `name={name}`
    attribute_group: ($) =>
      seq(token.immediate('('), repeat(choice($._attribute, $.shorthand_attribute)), ')'),

    _attribute: ($) => choice($.attribute, $.spread, $.braced_spread, $.attach),

    attribute: ($) =>
      choice(
        seq($.attribute_name, optional(seq('=', field('value', $._attribute_value)))),
        // Angular's `(click)="…"`; it must end in `=`, or `button(disabled)` would read as an attribute
        seq(alias($._event_name, $.attribute_name), field('value', $._attribute_value)),
      ),

    attribute_name: (_) => token(choice(/[A-Za-z_:@*#][^\s={}'"`>()]*/, /\[[^\s={}'"`>]*/)),
    _event_name: (_) => token(/\([^\s=(){}'"`>]+\)=/),

    _attribute_value: ($) => choice($.expression, $.text, $.unquoted_value),

    unquoted_value: (_) => token(/[^\s{}'"`()>]+/),

    shorthand_attribute: (_) => token(/\{[ \t]*[A-Za-z_$][\w$]*[ \t]*\}/),

    // `...props`, `...a.b('x')`, `{...props}` and `{@attach fn}`
    spread: ($) => seq('...', choice($.expression, $.spread_expr)),
    braced_spread: ($) => seq(token(prec(2, /\{[ \t]*\.\.\./)), repeat($._js_part), '}'),
    attach: ($) => seq(token(prec(2, /\{[ \t]*@attach/)), repeat($._js_part), '}'),

    // ------------------------------------------------------------------ bodies

    children: ($) => seq('{', repeat($._node), '}'),

    chain: ($) => seq('>', choice($.element, $.text, $.special_tag)),

    // -------------------------------------------------------------------- text

    text: ($) =>
      choice(
        // longer openings are listed first, but the lexer takes the longest match anyway
        quoted($, new RegExp(LANG.replace('(', '(?:') + "'''"), "'''", /([^'\\{]|'[^'\\{]|''[^'\\{])+/),
        quoted($, new RegExp(LANG.replace('(', '(?:') + '"""'), '"""', /([^"\\{]|"[^"\\{]|""[^"\\{])+/),
        quoted($, new RegExp(LANG.replace('(', '(?:') + "'"), "'", /[^'\\{]+/),
        quoted($, new RegExp(LANG.replace('(', '(?:') + '"'), '"', /[^"\\{]+/),
        quoted($, new RegExp(LANG.replace('(', '(?:') + '`'), '`', /[^`\\{]+/),
        block($, $._block_start, $._block_content, $._block_end),
        block($, $._md_block_start, $._md_block_content, $._md_block_end),
      ),

    escape: (_) => token.immediate(/\\[\s\S]/),

    interpolation: ($) => seq(token.immediate('{'), repeat($._js_part), '}'),

    // -------------------------------------------------------------- expressions

    expression: ($) => seq('{', repeat($._js_part), '}'),

    _js_part: ($) => choice($.js_string, $.js_template, $.js_braces, $.js_text, alias($._js_slash, $.js_text)),
    js_braces: ($) => seq('{', repeat($._js_part), '}'),
    js_text: (_) => token(prec(-1, /[^{}'"`/]+/)),
    // a lone slash is division; `//` and `/*` are comments, which the extras take (they are longer)
    _js_slash: (_) => token('/'),
    js_string: (_) => token(choice(/'([^'\\\n]|\\.)*'/, /"([^"\\\n]|\\.)*"/)),
    js_template: (_) => token(/`([^`\\]|\\[\s\S])*`/),

    _js_part_paren: ($) => choice($.js_string, $.js_template, $.js_braces, alias(token(prec(-1, /[^(){}\[\]'"`/]+/)), $.js_text), alias($._js_slash, $.js_text), seq('(', repeat($._js_part_paren), ')')),
    _js_part_bracket: ($) => choice($.js_string, $.js_template, $.js_braces, alias(token(prec(-1, /[^(){}\[\]'"`/]+/)), $.js_text), alias($._js_slash, $.js_text), seq('(', repeat($._js_part_paren), ')'), seq('[', repeat($._js_part_bracket), ']')),

    // ----------------------------------------------------------------- blocks

    block: ($) => seq('{', repeat($._node), '}'),

    if_block: ($) =>
      seq(
        'if',
        $.header,
        $.block,
        repeat(seq('else', 'if', $.header, $.block)),
        optional(seq('else', $.block)),
      ),

    each_block: ($) => seq('each', alias($.each_header, $.header), $.block, optional(seq('else', $.block))),

    await_block: ($) =>
      seq(
        'await',
        $.header,
        $.block,
        optional(seq('then', optional($.header), $.block)),
        optional(seq('catch', optional($.header), $.block)),
      ),

    key_block: ($) => seq('key', $.header, $.block),

    snippet_block: ($) => seq('snippet', $.header, $.block),

    switch_block: ($) =>
      seq(alias($.switch_keyword, 'switch'), $.header, '{', repeat(choice($.case_clause, $.default_clause)), '}'),
    case_clause: ($) => seq('case', $.header, $.block),
    default_clause: ($) => seq('default', $.block),

    // Angular's @defer; the branch words are keywords only after its block
    defer_block: ($) =>
      prec.right(seq(
        'defer',
        optional(alias($.header, $.defer_trigger)),
        $.block,
        repeat(seq(choice('placeholder', 'loading', 'error'), optional($.header), $.block)),
      )),

    // ---------------------------------------------------------------- special

    special_tag: ($) =>
      choice(
        seq(alias(choice('@render', '@html', '@const', '@debug'), $.special_name), optional($.line_expr)),
        // names, each with its type after `as`: the names and defaults are read as one expression, the types apart
        seq(
          alias('@props', $.special_name),
          optional(alias($.props_head, $.line_expr)),
          repeat(seq('as', $.prop_type, optional(alias($.props_tail, $.line_expr)))),
        ),
        // its value may go on over lines, unlike the others'; queries see one kind of expression
        seq(alias('@preview', $.special_name), alias($.preview_value, $.line_expr)),
      ),

    doctype: ($) => seq('doctype', $.doctype_value),
    doctype_value: (_) => token(/[^\n]+/),
  },
});
