# sass/dollar-variable-no-missing-interpolation

Disallow a Sass variable outside `#{}` where the CSS needs its text.

**Default**: `true`
**Fixable**: No

## Why?

Sass writes some parts of a stylesheet to the CSS as raw text. `--gap: $gap` gives the text
`$gap`, `@keyframes $name` gives an animation with the name `$name`, and
`@container (width > $small)` gives a query that no browser reads. Sass gives no error and no warning.

In other places Sass evaluates the variable, and a quoted string keeps its quotes.
`will-change: $name` with `$name: "opacity"` gives `will-change: "opacity"`, which the browser
drops.

## Configuration

```json
{
  "sass/dollar-variable-no-missing-interpolation": true
}
```

## What the rule reports

Each variable outside `#{}`, with or without a namespace, in raw text:

- a custom property, also with an interpolated name: `--#{$key}: $value`;
- a function of CSS, such as `@function --gap()`: its `result`, also inside `@media` and `@if`, the
  defaults of its parameters, and its types;
- after each at-rule that Sass writes as text: `@layer`, `@container`, `@keyframes`, `@counter-style`,
  `@property`, `@page`, `@scope`, `@font-feature-values`, `@namespace`, `@custom-media` and any
  at-rule that Sass does not know. A name in capital letters, such as `@MEDIA`, is one of them;
- `layer()` and any other function in an `@import` of CSS, except `url()` and `supports()`:
  `@import "a.css" layer($name)`;
- a custom property, `selector()`, `font-tech()` and `font-format()` in `@supports` and in the
  `supports()` of an `@import`, also inside nested parentheses: `selector(:is($name, .b))`
  and `(--gap: (a: $name))`.

A variable that holds a quoted string, as an item of the value:

- in `animation`, `animation-name`, `counter-increment`, `counter-reset`, `counter-set` and
  `will-change`, also as nested properties and with a vendor prefix;
- in a condition of `@supports`, such as `(display: $value)` and `(display: ($value))`.

A variable holds a quoted string when the file assigns it and each assignment is a string in
quotes. An assignment with `!global` sets the variable of the file, also from inside a block.

## How to repair it

`#{}` writes a computed value to the CSS. Put it around the whole expression, because Sass computes
nothing outside it:

| Source                                  | Repair                                    |
| --------------------------------------- | ----------------------------------------- |
| `@layer $name`                          | `@layer #{$name}`                         |
| `@container (width > ($gap + 1px))`     | `@container (width > #{$gap + 1px})`      |
| `@container (width > math.div($a, 2))`  | `@container (width > #{math.div($a, 2)})` |
| `@namespace $url`, with `$url: "a.org"` | `@namespace "#{$url}"`                    |

`#{}` takes the quotes of a string away. Where CSS needs them, the repair depends on the value:

| Value                                              | Repair                              |
| -------------------------------------------------- | ----------------------------------- |
| a string with no quote and no `\` in it: `"a.org"` | `"#{$url}"`                         |
| a string with a quote or a `\` in it: `"\f101"`    | `#{meta.inspect($icon)}`            |
| a list with no list in it: `"Open Sans", Arial`    | `#{meta.inspect($fonts)}`           |
| a list with another list in it: `bold 1rem $fonts` | `bold 1rem #{meta.inspect($fonts)}` |

`meta.inspect()` needs `@use "sass:meta"`. It writes one string, and a list of two or more strings and
words, as a property does. These values come out in another way:

- `null`, also in a list, comes out as `null`. A property leaves it out.
- A list inside a list can come out in parentheses, which CSS cannot read there. Write one `#{}` for
  each part, as in the last row.
- A list of one item comes out as `("a",)`.

A string with two backslashes, such as `"\\f101"`, needs `"#{$icon}"` for the character `\f101`.
`meta.inspect()` writes both backslashes, and CSS then shows the text `\f101`.

## What the rule skips

- `@media`, a condition on a property in `@supports`, and the declarations in the block of an at-rule.
  Sass evaluates them. It also evaluates `url()`, the media queries and a condition on a property in
  `@import`.
- Three forms of `@supports` that Sass writes as text:
  - a function that it does not know, such as `f($name)`. In `f(--gap: $name)` the rule reports the
    variable
  - a custom property with no colon, such as `(--gap $name)`
  - a group that starts with a function, such as `(selector(:focus-visible) and (top: $gap))`. The
    rule reports a variable with a string there
- An at-rule of Sass in capital letters, such as `@Include`. The repair is its name in small letters.
  `at-rule-no-unknown` reports such a line, except for `@Function`, which is also a name of CSS.
- `list-style-type`, and each condition of `@supports` on a property that takes a string, such
  as `content`. The quotes belong to the value there.
- A parameter, a loop variable and a variable of another file outside raw text. Its value is
  unknown.
- A string that a function or an operator gives: `unquote($name)`, `$name + "-in"`.
- A string, a comment, `$` inside a word of a `url()`, and a parameter name of a URL query:
  `url(https://a.b/?$filter=1)`. Any other `$` of a URL, such as `url(/api/$metadata)`, looks like
  a variable and is reported. Put such a URL in quotes.
- `#{$name}: $value`, where `$name` holds `--x`. Sass evaluates this value.
- `result` outside a function of CSS, also in a mixin that the function includes. Sass evaluates it.
- Any other property in a function of CSS, except a custom property. Sass evaluates it, also a
  `result` nested under another property.

## With a PostCSS plugin after Sass

Some PostCSS plugins read `$name` in their own at-rules, such as `@define-mixin icon $name`. Sass writes
it as text there, so the rule reports it. Turn the rule off for that line with a disable comment.

## Comments in a custom property

Sass writes a `//` comment after a custom property to the CSS as a part of the value. It does the same
after the `result` of a function of CSS. Use
`/* stylelint-disable-line sass/dollar-variable-no-missing-interpolation */` there.

## BAD

```sass
$gap: 4px

.card
  --gap: $gap
```

```sass
@use "theme"

.card
  --gap: calc(theme.$gap * 2)
```

```sass
$name: "slide"

@keyframes $name
  to
    top: 0

.card
  animation-name: $name
```

```sass
$small: 30rem

@container (width > $small)
  .card
    padding: 1rem
```

```sass
$gap: 2px

@function --double(--size: $gap)
  result: calc($gap * 2)
```

## GOOD

```sass
$gap: 4px

.card
  --gap: #{$gap}
```

```sass
$name: "slide"

@keyframes #{$name}
  to
    top: 0

.card
  animation-name: #{$name}
```

```sass
// a word needs no quotes and no interpolation
$name: slide

.card
  animation-name: $name
```

```sass
$small: 30rem

@container (width > #{$small})
  .card
    padding: 1rem

@media (width > $small)
  .card
    margin: 1rem
```

```sass
$gap: 2px

@function --double(--size: #{$gap})
  result: calc(#{$gap} * 2)
```
