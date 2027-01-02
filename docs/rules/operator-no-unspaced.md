# sass/operator-no-unspaced

Require spaces around math and comparison operators (`+`, `-`, `*`, `/`, `%`, `==`, `!=`, `<`,
`>`, `<=`, `>=`).

**Default**: `true`
**Fixable**: Yes (insert spaces around operators), and off on `.sass`

On `.sass` the fix is off in `recommended`, which sets `disableFix: true` on this rule: the
report stays, and it carries no edit. sass-parser writes a fixed node as SCSS, and
`stylelint --fix` stops with an error on a `.sass` file
([#146](https://github.com/theagenticengineer/stylelint-sass/issues/146)). Keep
`disableFix: true` when you set the rule yourself.

## Why?

Spaces show at a glance which part of a value is an operation. They also change what Sass reads,
because a hyphen can be a part of a name or of a unit:

| Sass                | What Sass reads                                                            |
| ------------------- | -------------------------------------------------------------------------- |
| `$total - $padding` | A subtraction.                                                             |
| `$total-$padding`   | The variable `$total-`, then `$padding`. Sass stops: "Undefined variable". |
| `10px-$padding`     | The number `10px-`, then `$padding`. The CSS holds `10px- 8px`.            |
| `$total -$padding`  | A subtraction with a warning in Dart Sass 1, and an error in Dart Sass 2.  |

The rule reports an operator that Sass reads, so the second and the third form get no report.

## Configuration

```json
{
  "sass/operator-no-unspaced": [true, { "disableFix": true }]
}
```

## What the rule reads

- The value of each property and variable, each condition, and each default of a mixin or a
  function.
- The arguments of each mixin and of each function: `calc(100%/3)`, `min($a*2, 2px)`, `f($n+1)`.
- The Sass expressions inside `#{}`: in a value, a string, a selector, a property name, a custom
  property and an at-rule.
- The values of `@media` and `@supports`.

The report names the operator, so in a value on several lines it names the line of the operator.

## What the rule skips

A slash that Sass writes to the CSS separates two values:

- Two numbers in a CSS value: `font: 12px/1.5 serif`, `grid-area: 1/3`, and
  `@media (min-aspect-ratio: 16/9)`.
- Two numbers in a list, also in a variable, an argument or a `@return`:
  `$font: 14px/1.5 Arial, serif`, `rgb(0 0 0/50%)`, `inset(0 round 10px/20px)`.
- Two numbers in an argument of a CSS function: `var(--ratio, 16/9)`, `rotate(1turn/3)`.
- A name, an interpolation, a color, a list or a CSS function such as `var()` on one side:
  `font: #{$size}/#{$height} serif`, `grid-row: auto/span 2`, `[a] 1fr/[b] 1fr`.
- A variable of the file that holds text, a list or a calculation that Sass keeps in each of its
  assignments: `font: $size/1.5` with `$size: clamp(1rem, 2vw, 3rem)`.

A slash that Dart Sass 1 divides gets a report. Dart Sass 2 writes it to the CSS, or stops where a
function asks for a number, as in `percentage(1/3)`.
[`sass/no-slash-division`](no-slash-division.md) reports it too, also with spaces:

- A variable on one side, or another operation: `$a/2`, `1/2 + $a`.
- Two numbers alone in a variable, a map, parentheses, a default, a `@return`, or an argument of a
  mixin or a Sass function: `$half: 1px/2`, `(1/2)`, `percentage(1/3)`.
- A call of an `@function` of the file on one side, also when CSS has a function of that name:
  `rem(24)/2`.
- Each slash in `calc()` and the other math functions, `#{$a}/2` included.

Known limits:

- An operator beside the `if()` function, `if($a, 1, 2)+1`, gets no report.
- The result of a math function decides some slashes, and the rule reads the text alone. It accepts
  `max($a, 1vw)/2` in a CSS value, and reports `$x: calc(100% - 1px)/2`.
- A function of a file that `@import` or `as *` loads counts as a CSS function, so
  `half(1px/2)` gets no report.
- In a file with `@import` or `as *`, `rem()`, `mod()`, `pow()`, `sqrt()` and the other math
  functions count as helpers of the project, so `rem(24)/2` gets a report. `calc()`, `min()`,
  `max()` and `clamp()` stay CSS there.

## BAD

```sass
// Unspaced addition
.box
  width: $a+$b
```

```sass
// Unspaced subtraction
.box
  width: ($total)-$padding
```

```sass
// Unspaced multiplication
.grid
  width: $columns*$col-width
```

```sass
// Unspaced division
.half
  width: $width/2
```

```sass
// Unspaced modulo
.alt-row
  @if $index%2==0
    background: $gray
```

```sass
// Unspaced comparison
.box
  @if $size>10
    font-size: 14px
```

```sass
// Unspaced equality
.box
  @if $theme=="dark"
    background: #111
```

```sass
// Partially spaced: a warning in Dart Sass 1, and an error in Dart Sass 2
.box
  margin: $a +$b
```

```sass
// Unspaced operator inside an interpolation
.box
  width: calc(100% - #{$a+$b})
```

## GOOD

```sass
// Spaced addition
.box
  width: $a + $b
```

```sass
// Spaced subtraction
.box
  width: $total - $padding
```

```sass
// Spaced multiplication
.grid
  width: $columns * $col-width
```

```sass
// math.div (modern Sass)
@use "sass:math"

.half
  width: math.div($width, 2)
```

```sass
// Spaced comparison
.box
  @if $size > 10px
    font-size: 14px
```

```sass
// Slashes that CSS reads
.title
  font: 12px/1.5 serif
  grid-area: 1/3
```

```sass
// Negative numbers (unary minus is fine)
.offset
  margin-left: -$spacing
```

```sass
// Minus in property value (not an operator)
.animation
  transition: all 0.3s ease-in-out
```

```sass
// Minus in variable name (not an operator)
$font-size-sm: 12px
```
