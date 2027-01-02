# sass/dimension-no-non-numeric-values

Disallow constructing dimension values by concatenating a number with a unit string.

**Default**: `true`
**Fixable**: No

## Why?

Sass supports two common (but dangerous) shortcuts for attaching a unit to a number:

1. **String concatenation**: `$n + "px"` gives the quoted string `"10px"`, which the browser drops.
   `$n + px` gives the same text with no quotes.
2. **Interpolation and a unit**: `#{$n}px` gives the text `10px` with no quotes. `#{$n}%` is another
   case: Sass reads `%` as an operator. It writes `10 %` at the end of a file and inside a call
   such as `calc(100% - #{$n}%)`, and the browser drops it. It stops with an error when another
   statement follows.

The text looks like a dimension, and Sass counts it as a string:

- `$result * 2` stops with "Undefined operation".
- `$result + 1` gives `10px1`, and `$result / 2` gives `10px/2` in Dart Sass 1 and
  `10px / 2` in Dart Sass 2.

The safe alternative is **multiplication by a unit literal**: `$n * 1px`. This produces a genuine
Sass number with a unit, fully compatible with arithmetic, comparisons, and `math.*` functions.

## Configuration

```json
{
  "sass/dimension-no-non-numeric-values": true
}
```

## What the rule reads

- The value of each property, nested property and variable.
- The arguments of `@include`, the condition of `@if`, `@else if` and `@while`, the list of `@each`,
  the value of `@return`, and the defaults of `@mixin` and `@function`.
- The Sass expressions inside `#{}` in these places.

The unit after `+` counts with and without quotes: `$n + "px"` and `$n + px`. Each unit of CSS
counts, such as `px`, `%`, `fr`, `dvh` and `cqw`.

## What the rule skips

- A string in quotes: `content: "#{$n}px"`. It builds text.
- An interpolation inside a longer name: `slide-#{$n}s` and `#{$n}s-in`.
- The text of `url()`, and of a function that sass-parser reads as text, such as
  `-webkit-calc(#{$n}px)`.
- A unit after text: `"fade-" + "in"`.
- The message of `@debug`, `@warn` and `@error`.
- The value of a custom property, `--gap: #{$n}px`. Sass writes it as text in each case.
- A selector, a property name and the query of `@media`.
- `$n + "x"`, because `x` is a part of many names.

## BAD

```sass
// String concatenation with a unit string
.box
  width: $n + "px"
```

```sass
// Interpolation immediately followed by a unit
.container
  max-width: #{$column-count * 80}px
```

```sass
// Concatenation with em
.heading
  font-size: $scale-factor + "em"
```

```sass
// Concatenation with rem
.body
  margin-top: $spacing-value + "rem"
```

```sass
// Interpolation with %
.progress
  width: #{$ratio * 100}%
```

```sass
// Inside a mixin
=responsive-width($count)
  width: #{$count * 120}px
```

```sass
// Inside a function return
@use "sass:math"

@function to-rem($px)
  @return math.div($px, 16) + "rem"
```

```sass
// The argument of a mixin
.box
  +size(#{$n}px)
```

```sass
// The condition of @if
.box
  @if $width == #{$n}px
    top: 0
```

## GOOD

```sass
// Multiply by a unit literal
.box
  width: $n * 1px
```

```sass
// Division then multiply by unit
@use "sass:math"

.text
  font-size: math.div($base-size, 16) * 1rem
```

```sass
// Multiply with em
.heading
  font-size: $scale-factor * 1em
```

```sass
// Multiply with %
.progress
  width: $ratio * 100%
```

```sass
// Plain string concatenation (not a dimension)
.greeting
  content: "hello" + " world"
```

```sass
// Direct dimension literals
$padding: 16px
$gutter: 1.5rem
```

```sass
// Arithmetic between dimensioned values
.wrapper
  width: $total-width - $sidebar-width
  padding: $base-padding + 4px
```

```sass
// Interpolation in selectors is fine — only values are flagged
.col-#{$i}
  flex: 0 0 $i * 1%
```
