# sass/selector-no-bogus-combinators

Disallow a combinator (`>`, `+` or `~`) with no selector on one of its sides.

**Default**: `true`
**Fixable**: No

## Why?

A browser drops a rule such as `> .title { … }`. Dart Sass 1 writes this rule, drops the rule of
`.card >`, and gives the [`bogus-combinators`](https://sass-lang.com/d/bogus-combinators)
deprecation for both. Dart Sass 2 stops with an error.

## Configuration

```json
{
  "sass/selector-no-bogus-combinators": true
}
```

## What the rule reads

Each selector, joined with the selectors around it. The report names the combinator and its empty
side:

- A selector that starts with a combinator, at the root, in `@media` at the root, in `@scope` and in
  `@at-root`. In another rule, the outer selector stands before it. CSS accepts one in `@scope`, and
  Dart Sass 2 refuses it, so write `:scope > .title` there.
- A selector that ends with a combinator, in a rule with a declaration of its own. An `@extend` and
  a `/* */` comment count as a declaration does: Dart Sass 2 stops there too. Write the comment with
  `//`. With nested rules alone, the inner selectors stand after the combinator.
- `> &` and `> .title:not(&)`, because Sass puts no other selector before a selector with `&`.
- Two combinators that meet, such as `.card >` around `> .title`.
- A combinator at one end of the argument of `:not()`, `:is()`, `:where()` and the other
  pseudo-classes that take a selector. `:has(> .title)` is valid.

Two combinators in a row, such as `.card > > .title`, stop the Sass parser of this plugin with a
`CssSyntaxError`.

The rule also reports a selector that Dart Sass 2 writes with no warning, and that the browser drops.
Sass does so when it moves the declaration, as in `@media` inside `> .title`.

In a `.css` or `.scss` file, a line break counts as a space, so `.card >` on one line and `.title` on
the next are one selector.

In a file with the ending `.css`, the rule reads the selectors as CSS nesting does. A rule in another
rule or in `@scope` can start with a combinator there, also `> &`. Every selector that ends with a
combinator gets a report.

`> %title` gets no report, because Dart Sass accepts it and writes no rule for a placeholder alone.

## Known limits

- In a mixin, and in the block of an `@include` at the root, another rule can stand around the
  selector. So a leading combinator gets no report there, and Dart Sass 2 stops when no rule does.
- `.card >` with an `@include` alone gets no report, because the mixin can write nested rules.
- `> .title` with an `@include` alone gets a report, also when the mixin writes nothing but
  placeholders. An `@include` with a block counts as what its block writes, so a declaration that the
  mixin writes itself is not read.
- A placeholder that another rule extends gets no report: `> %title` and `.card` with
  `@extend %title` give `> .card`. Sass gives no warning, and the browser drops the rule.
- In a placeholder, `&` inside a pseudo-class gets no report: `%title` around `> .icon:not(&)`. Dart
  Sass 2 stops there.
- A placeholder inside a pseudo-class does not count: `> .title:is(%card)` gets a report, and Sass
  writes nothing.
- `@extend` in a rule of placeholders gets no report: `> %title` with `@extend .card`. Dart Sass 2
  stops there.
- Plain CSS in a file with another ending, or with no name, is read as Sass. `.card { > & { … } }`
  gets a report there.
- The text of an interpolation is not read. `.card >` around `#{&}` gets no report, and Dart Sass 2
  stops there.
- Two combinators that meet get a report also when the rule writes nothing.
- A partial that another file loads with `@import` in a rule can start with a combinator. The rule
  reads one file, and reports it.

## BAD

```sass
> .title
  color: red
```

```sass
.card >
  color: red
```

```sass
.card >
  > .title
    color: red
```

```sass
.card:not(> .title)
  color: red
```

```sass
@scope (.card)
  > .title
    color: red
```

## GOOD

```sass
.card
  > .title
    color: red
```

```sass
.card >
  .title
    color: red
```

```sass
.card:has(> .title)
  color: red
```

```sass
@scope (.card)
  :scope > .title
    color: red
```
