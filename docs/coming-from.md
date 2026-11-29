# Coming from HTML, Nunjucks or Pug

This page maps what you already write to BraceML, one table per language. The examples use
the html target with render functions, the way a server renders Nunjucks or Pug views (see
the [server guide](server.md)). Everything except `doctype` also compiles for Svelte, React,
Angular and Vue.

Three rules cover most of the differences:

- `{ }` wraps an element's children, so there are no closing tags and indentation has no
  meaning.
- Text is always quoted: `p 'Hello'`, never `p Hello`.
- `{expr}` inside quotes is an expression. A `{` after `=` opens an expression, and a `{`
  anywhere else in a head opens the children.

The [language guide](language.md) has the full rules.

## HTML

`braceml convert page.html` converts a page for you (see
[Converting HTML](language.md#converting-html)).

| HTML | BraceML |
|---|---|
| `<div class="row">…</div>` | `.row { … }` |
| `<section id="main" class="a b">` | `section#main.a.b { … }` |
| `<p>Hello</p>` | `p 'Hello'` |
| `<li><a href="/">Home</a></li>` | `li > a href=/ 'Home'` |
| `<input type="email" required>` | `input type=email required` |
| `<input placeholder="Your name">` | `input placeholder="Your name"` |
| `<div class="w-1.5">` | `div class="w-1.5"`: a dot can't go in a selector class |
| `<label><input> Name</label>` | `label {` / `input` / `' Name'` / `}`, with the text on its own line |
| `<p>Text <strong>bold</strong>.</p>` | `p { 'Text ' strong 'bold' '.' }`, or `p 'Text <strong>bold</strong>.'` |
| A long start tag over several lines | `input(` with one attribute per line and `)` |
| `<!-- note -->` | `/* note */`; `// note` is dropped from the output |
| `<!DOCTYPE html>` | `doctype html` |
| `&nbsp;`, `&copy;` | written inside the quotes, as they are |
| A literal `{` in text | `&#123;` (and `&#125;` for `}`) |

## Nunjucks

| Nunjucks | BraceML |
|---|---|
| `{{ user.name }}` | `'{user.name}'` |
| `<a href="/u/{{ id }}">` | `a href="/u/{id}"` |
| `{{ html \| safe }}` | `@html html` |
| `{{ title \| upper }}` | `'{title.toUpperCase()}'`, or `'{upper(title)}'` with `upper` in the data or globals |
| `{# note #}` | `// note` |
| `{% if a %}…{% elif b %}…{% else %}…{% endif %}` | `if a { … } else if b { … } else { … }` |
| `{% for x in xs %}…{% else %}…{% endfor %}` | `each xs as x { … } else { … }` |
| `loop.index0` / `loop.index` | `each xs as x, i`, then `i` / `i + 1` |
| `loop.first` / `loop.last` | `i === 0` / `@const last = i === xs.length - 1` |
| `{% for k, v in obj %}` | `each Object.entries(obj) as [k, v] { … }` |
| `{% set x = a * 2 %}` | `@const x = a * 2` |
| `{% switch s %}{% case 'a' %}…{% default %}…{% endswitch %}` | `switch s { case 'a' { … } default { … } }` |
| `{% raw %}{{ x }}{% endraw %}` | `'&#123;&#123; x &#125;&#125;'` |

For `include`, `extends`, `block` and `macro`, see
[Coming from Nunjucks or Pug](language.md#coming-from-nunjucks-or-pug): they become
components and snippets.

```jinja
{% extends "layout.njk" %}
{% block content %}
  <ul>
    {% for post in posts %}
      <li><a href="/p/{{ post.slug }}">{{ post.title }}</a></li>
    {% else %}
      <li>No posts yet.</li>
    {% endfor %}
  </ul>
{% endblock %}
```

```svelte braceml
Layout {
  ul {
    each posts as post {
      li > a href="/p/{post.slug}" '{post.title}'
    } else {
      li 'No posts yet.'
    }
  }
}
```

## Pug

| Pug | BraceML |
|---|---|
| `.row` + indented children | `.row { … }` |
| `p Hello` / `p= greeting` | `p 'Hello'` / `p '{greeting}'` |
| `p Hi #{name}` | `p 'Hi {name}'` |
| `p!= raw` | `p { @html raw }` |
| `\| text` on its own line | `'text'` on its own line |
| `p.` + an indented block of text | `p '''` + the lines + `'''` |
| `a(href="/" target="_blank") Home` | `a href=/ target=_blank 'Home'` |
| `li: a(href="/") Home` | `li > a href=/ 'Home'` |
| `div&attributes(attrs)` | `div {...attrs}` |
| `p Read #[strong this].` | `p { 'Read ' strong 'this' '.' }`, or `p 'Read <strong>this</strong>.'` |
| `// note` / `//- note` | `/* note */` / `// note` |
| `if a` / `else if b` / `else` | `if a { … } else if b { … } else { … }` |
| `unless a` | `if !a { … }` |
| `each x, i in xs` + `else` | `each xs as x, i { … } else { … }` |
| `case s` / `when 'a'` / `default` | `switch s { case 'a' { … } default { … } }` |
| `- var x = a * 2` | `@const x = a * 2` |
| `doctype html` | `doctype html` |

Pug's `include`, `extends`, `block` and `mixin` also become components and snippets, as in
the Nunjucks table above.

Indentation in Pug is the structure. In BraceML it isn't, so pasting or reformatting a
template never changes its meaning, and `braceml fmt` sets the indentation for you.

```pug
ul
  each post in posts
    li: a(href="/p/" + post.slug)= post.title
  else
    li No posts yet.
```

```svelte braceml
ul {
  each posts as post {
    li > a href="/p/{post.slug}" '{post.title}'
  } else {
    li 'No posts yet.'
  }
}
```
