#include "tree_sitter/parser.h"

// External tokens:
//   _head_end    ends an element without a body: at a newline, before a `}` and at the end of the file.
//                A newline anywhere else is whitespace, which the extras skip because it is not valid there.
//   header       a block header (`if x`, `await p`, `then v`, `case 'a'`...) up to the `{` that opens the block
//   each_header  the same for `each`, where an object pattern after `as`, or a leading `{ length: 3 }`, stays inside
//   line_expr    what follows `@render`, `@html`, `@const` and `@debug`: to the end of the line or an unbalanced `}`
//   switch_keyword  `switch` that opens a block: `switch x {` is one, `switch {` and `switch(` are SVG's element
//   spread_expr  what follows a bare `...` in an element head: `...a.b('x')`, up to a blank at the top level
//   preview_value  the object or array after `@preview`, to the bracket that closes it
//   block_start, block_content, block_end   a multi-line backtick text, opened by a backtick that ends its
//                line and closed by one with nothing before it on its line; md_* are those of an `md` text
//
// The header rules mirror readHeader() in packages/core/src/parser.ts.

enum TokenType {
  HEAD_END, HEADER, EACH_HEADER, LINE_EXPR, SWITCH_KEYWORD, SPREAD_EXPR, PREVIEW_VALUE,
  BLOCK_START, BLOCK_CONTENT, BLOCK_END, MD_BLOCK_START, MD_BLOCK_CONTENT, MD_BLOCK_END,
};

void *tree_sitter_braceml_external_scanner_create(void) { return NULL; }
void tree_sitter_braceml_external_scanner_destroy(void *payload) { (void)payload; }
unsigned tree_sitter_braceml_external_scanner_serialize(void *payload, char *buffer) {
  (void)payload;
  (void)buffer;
  return 0;
}
void tree_sitter_braceml_external_scanner_deserialize(void *payload, const char *buffer, unsigned length) {
  (void)payload;
  (void)buffer;
  (void)length;
}

static void next(TSLexer *l) { l->advance(l, false); }
static bool is_space(int32_t c) { return c == ' ' || c == '\t' || c == '\r' || c == '\n'; }
static bool word_char(int32_t c) {
  return (c >= 'a' && c <= 'z') || (c >= 'A' && c <= 'Z') || (c >= '0' && c <= '9') || c == '_' || c == '$';
}

// Consumes a quoted string starting at the quote; false when it runs to the end of the file.
static bool skip_string(TSLexer *l) {
  int32_t q = l->lookahead;
  next(l);
  while (!l->eof(l)) {
    if (l->lookahead == 0x5c) {  // backslash
      next(l);
      if (!l->eof(l)) next(l);
    } else if (l->lookahead == q) {
      next(l);
      return true;
    } else {
      next(l);
    }
  }
  return false;
}

// Consumes a balanced {...} starting at the `{`.
static bool skip_braces(TSLexer *l) {
  int depth = 0;
  while (!l->eof(l)) {
    int32_t c = l->lookahead;
    if (c == '"' || c == '\'' || c == '`') {
      if (!skip_string(l)) return false;
      continue;
    }
    next(l);
    if (c == '{') depth++;
    else if (c == '}' && --depth == 0) return true;
  }
  return false;
}

// Reads a block header up to the `{` that opens the block, which is left unconsumed.
static bool scan_header(TSLexer *l, bool each, int symbol) {
  while (is_space(l->lookahead)) l->advance(l, true);
  int depth = 0;
  bool any = false;
  // the word being read, and whether the word before it was exactly `as`
  char word[8] = {0};
  int length = 0;
  bool after_as = false;
  bool after_then = false;
  while (!l->eof(l)) {
    int32_t c = l->lookahead;
    if (c == '"' || c == '\'' || c == '`') {
      if (!skip_string(l)) return false;
      l->mark_end(l);
      any = true;
      length = 0;
      after_as = false;
      after_then = false;
      continue;
    }
    if (c == '}' && depth <= 0) break;
    if (c == '{' && depth <= 0) {
      bool inside = false;
      if (each && length == 0 && after_as) inside = true;
      if (each && !any) {
        // `each { length: 3 }, i {`: a leading object, when the header goes on after it
        if (!skip_braces(l)) return false;
        while (l->lookahead == ' ' || l->lookahead == '\t') next(l);
        int32_t n = l->lookahead;
        if (n != '{' && n != ',' && n != 'a') return false;
        l->mark_end(l);
        any = true;
        length = 0;
        after_as = false;
      after_then = false;
        continue;
      }
      if (!each && length == 0 && (after_then || !any)) {
        // `then { default: Map } {`: a destructuring pattern, when the block's `{` follows it
        if (!skip_braces(l)) return false;
        while (l->lookahead == ' ' || l->lookahead == 9) next(l);
        if (l->lookahead != '{') {
          if (!any) return false;
          break;
        }
        l->mark_end(l);
        any = true;
        length = 0;
        after_as = false;
        after_then = false;
        continue;
      }
      if (!inside) break;
      if (!skip_braces(l)) return false;
      l->mark_end(l);
      length = 0;
      after_as = false;
      after_then = false;
      continue;
    }
    if (c == '(' || c == '[') depth++;
    else if (c == ')' || c == ']') depth--;
    next(l);
    if (is_space(c)) {
      if (length > 0) {
        after_as = length == 2 && word[0] == 'a' && word[1] == 's';
        after_then = (length == 4 && word[0] == 't' && word[1] == 'h' && word[2] == 'e' && word[3] == 'n') ||
                     (length == 5 && word[0] == 'c' && word[1] == 'a' && word[2] == 't' && word[3] == 'c' && word[4] == 'h');
        length = 0;
      }
      continue;
    }
    l->mark_end(l);
    any = true;
    if (word_char(c)) {
      if (length < 7) word[length] = (char)c;
      length++;
    } else {
      length = 0;
      after_as = false;
      after_then = false;
    }
  }
  if (!any) return false;
  l->result_symbol = symbol;
  return true;
}

// Reads to the end of the line or an unbalanced `}`.
static bool scan_line_expr(TSLexer *l) {
  while (l->lookahead == ' ' || l->lookahead == '\t') l->advance(l, true);
  int depth = 0;
  bool any = false;
  while (!l->eof(l)) {
    int32_t c = l->lookahead;
    if (c == '\n') break;
    if (c == '"' || c == '\'' || c == '`') {
      if (!skip_string(l)) break;
      l->mark_end(l);
      any = true;
      continue;
    }
    if (c == '}' && depth == 0) break;
    if (c == '(' || c == '[' || c == '{') depth++;
    else if (c == ')' || c == ']' || c == '}') depth--;
    next(l);
    if (!is_space(c)) {
      l->mark_end(l);
      any = true;
    }
  }
  if (!any) return false;
  l->result_symbol = LINE_EXPR;
  return true;
}

// `@preview`'s object or array, to the bracket that closes it; comments may hold quotes and brackets
static bool scan_preview(TSLexer *l) {
  while (l->lookahead == ' ' || l->lookahead == '\t') l->advance(l, true);
  if (l->lookahead != '{' && l->lookahead != '[') return false;
  int depth = 0;
  while (!l->eof(l)) {
    int32_t c = l->lookahead;
    if (c == '"' || c == '\'' || c == '`') {
      if (!skip_string(l)) return false;
      continue;
    }
    next(l);
    if (c == '/' && l->lookahead == '/') {
      while (!l->eof(l) && l->lookahead != '\n') next(l);
    } else if (c == '/' && l->lookahead == '*') {
      next(l);
      int32_t before = 0;
      while (!l->eof(l)) {
        int32_t d = l->lookahead;
        next(l);
        if (before == '*' && d == '/') break;
        before = d;
      }
    } else if (c == '(' || c == '[' || c == '{') {
      depth++;
    } else if ((c == ')' || c == ']' || c == '}') && --depth == 0) {
      l->mark_end(l);
      l->result_symbol = PREVIEW_VALUE;
      return true;
    }
  }
  return false;
}

// `switch` followed by blanks and something other than a `{` or a line break
static bool scan_switch(TSLexer *l) {
  while (is_space(l->lookahead)) l->advance(l, true);
  const char *word = "switch";
  for (int i = 0; word[i]; i++) {
    if (l->lookahead != word[i]) return false;
    next(l);
  }
  l->mark_end(l);
  if (l->lookahead != ' ' && l->lookahead != 9) return false;
  while (l->lookahead == ' ' || l->lookahead == 9) next(l);
  if (l->eof(l) || l->lookahead == '{' || l->lookahead == 10 || l->lookahead == 13) return false;
  l->result_symbol = SWITCH_KEYWORD;
  return true;
}

// `...props.fields[name]?.as("x", { y: 1 })`: to the first blank outside brackets, strings and braces
static bool scan_spread(TSLexer *l) {
  if (is_space(l->lookahead) || l->lookahead == '{' || l->lookahead == ')' || l->lookahead == '}') return false;
  int depth = 0;
  bool any = false;
  while (!l->eof(l)) {
    int32_t c = l->lookahead;
    if (c == '"' || c == 39 || c == '`') {
      if (!skip_string(l)) break;
      l->mark_end(l);
      any = true;
      continue;
    }
    if (depth == 0 && (is_space(c) || c == ')' || c == '}')) break;
    if (c == '(' || c == '[' || c == '{') depth++;
    else if (c == ')' || c == ']' || c == '}') depth--;
    next(l);
    l->mark_end(l);
    any = true;
  }
  if (!any) return false;
  l->result_symbol = SPREAD_EXPR;
  return true;
}

// An optional language name and a backtick with nothing after it on its line, as opensBlock() in the parser.
static bool scan_block_start(TSLexer *l) {
  char name[5] = {0};
  int length = 0;
  while (length < 4 && l->lookahead >= 'a' && l->lookahead <= 'z') {
    name[length++] = (char)l->lookahead;
    next(l);
  }
  bool md = length == 2 && name[0] == 'm' && name[1] == 'd';
  bool js = length == 2 && name[0] == 'j' && name[1] == 's';
  bool html = length == 4 && name[0] == 'h' && name[1] == 't' && name[2] == 'm' && name[3] == 'l';
  if (length && !md && !js && !html) return false;
  if (l->lookahead != '`') return false;
  next(l);
  l->mark_end(l);
  while (l->lookahead == ' ' || l->lookahead == '\t' || l->lookahead == '\r') next(l);
  if (l->lookahead != '\n') return false;
  l->result_symbol = md ? MD_BLOCK_START : BLOCK_START;
  return true;
}

// Whether the backtick just read, first on its line, closes the text. In Markdown a line can start with a
// code fence or a code span, so there only a blank, a `}` or a comment may follow it.
static bool closes_block(TSLexer *l, bool md) {
  if (!md) return true;
  while (l->lookahead == ' ' || l->lookahead == '\t' || l->lookahead == '\r') next(l);
  if (l->eof(l) || l->lookahead == '\n' || l->lookahead == '}') return true;
  if (l->lookahead != '/') return false;
  next(l);
  return l->lookahead == '/' || l->lookahead == '*' || l->lookahead == '-';
}

// The text up to a `{`, an escape or the closing line; or that line itself, to its backtick.
static bool scan_block(TSLexer *l, bool md) {
  bool any = false;
  while (!l->eof(l) && l->lookahead != '{' && l->lookahead != '\\') {
    if (l->lookahead != '\n' && l->lookahead != '\r') {
      next(l);
      l->mark_end(l);
      any = true;
      continue;
    }
    // the mark stays before this line break until the next line turns out not to be the closing one
    while (is_space(l->lookahead)) next(l);
    if (l->lookahead == '`') {
      next(l);
      if (!any) l->mark_end(l);
      if (closes_block(l, md)) {
        l->result_symbol = any ? (md ? MD_BLOCK_CONTENT : BLOCK_CONTENT) : (md ? MD_BLOCK_END : BLOCK_END);
        return true;
      }
    }
    l->mark_end(l);
    any = true;
  }
  if (!any) return false;
  l->result_symbol = md ? MD_BLOCK_CONTENT : BLOCK_CONTENT;
  return true;
}

bool tree_sitter_braceml_external_scanner_scan(void *payload, TSLexer *lexer, const bool *valid_symbols) {
  (void)payload;
  // all symbols are valid while tree-sitter recovers from an error; the block ones are left out then
  bool recovering = valid_symbols[HEADER] && valid_symbols[BLOCK_CONTENT];
  if (!recovering && valid_symbols[BLOCK_CONTENT]) return scan_block(lexer, false);
  if (!recovering && valid_symbols[MD_BLOCK_CONTENT]) return scan_block(lexer, true);
  if (!recovering && valid_symbols[BLOCK_START]) {
    // a line break ends a head first
    while (lexer->lookahead == ' ' || lexer->lookahead == '\t' || lexer->lookahead == '\r' ||
           (lexer->lookahead == '\n' && !valid_symbols[HEAD_END])) {
      lexer->advance(lexer, true);
    }
    int32_t c = lexer->lookahead;
    if (c == '`' || c == 'h' || c == 'j' || c == 'm') return scan_block_start(lexer);
  }
  if (valid_symbols[SPREAD_EXPR] && scan_spread(lexer)) return true;
  if (valid_symbols[SWITCH_KEYWORD] && scan_switch(lexer)) return true;
  if (valid_symbols[EACH_HEADER]) return scan_header(lexer, true, EACH_HEADER);
  if (valid_symbols[HEADER]) return scan_header(lexer, false, HEADER);
  if (valid_symbols[LINE_EXPR]) return scan_line_expr(lexer);
  if (valid_symbols[PREVIEW_VALUE]) return scan_preview(lexer);
  if (!valid_symbols[HEAD_END]) return false;

  while (lexer->lookahead == ' ' || lexer->lookahead == '\t' || lexer->lookahead == '\r') {
    lexer->advance(lexer, true);
  }
  if (lexer->lookahead == '\n') {
    next(lexer);
    lexer->mark_end(lexer);
    lexer->result_symbol = HEAD_END;
    return true;
  }
  if (lexer->lookahead == '}' || lexer->eof(lexer)) {
    lexer->mark_end(lexer);
    lexer->result_symbol = HEAD_END;
    return true;
  }
  return false;
}
