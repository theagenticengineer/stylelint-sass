# sass/function-calculation-no-interpolation

Disallow an interpolation that stands for a whole value in a calculation, such as `calc()`.

**Default**: off (opt-in)
**Fixable**: No

## Why?

Dart Sass reads `calc()`, `min()`, `max()`, `clamp()` and the other math functions of CSS. A variable
works there as it is, and Sass computes what it can: with `$gap: 10px`, `calc($gap + 1px)` gives
`11px`.

An interpolation turns the value into text. Sass then computes nothing and checks nothing:
`calc(#{$gap} + 1px)` gives `calc(10px + 1px)`, and a wrong unit goes to the CSS with no error.

## Configuration

```json
{
  "sass/function-calculation-no-interpolation": true
}
```

## How to repair a report

The message gives the new text:

- **Write "$gap"**: put this text in the place of the whole interpolation. `math.div()` needs
  `@use "sass:math"` at the top of the file.
- **Store "$gap + 1px" in a variable**: write `$space: $gap + 1px` above the statement, and
  `$space` in the place of the interpolation.

A browser keeps a calculation in the range of its property: `border-radius: calc(0px - 1px)` works as
`0px`, and `z-index: calc(5 / 2)` as `3`. Sass now writes the result, and a browser drops `-1px` and
`2.5` there. Where the result can leave the range, write a form that holds it:

- **No negative values**, as for `padding`, `width` or `border-radius`: `calc(#{$gap} - 12px)`
  becomes `max(0px, $gap - 12px)`. For `transition-duration`, write `max(0s, $duration - 1s)`.
  A property that takes negative values, such as `margin` or `transition-delay`, keeps the plain
  form: `calc($delay - 1s)`.
- **Whole numbers**, as for `z-index` or `order`: `calc(#{$count} / 2)` becomes
  `math.floor(calc($count / 2) + 0.5)`, with `@use "sass:math"`. A half goes up, as in a browser:
  `2.5` gives `3`, and `-2.5` gives `-2`. Where `$count` holds a `var()`, write `calc($count / 2)`
  alone.

A variable, an argument or the result of a function can hold the calculation. It holds a number now,
so look at each place that reads it, in other files too:

- **A comparison**: remove the `#{ }` there too. `@if $margin == calc(-1 * #{$gap})` becomes
  `@if $margin == calc(-1 * $gap)`.
- **A comparison with a number**: `@if $margin == 11px` is false for the text, and true for the
  number `11px`. Look at the block: it can now go to the CSS.
- **`meta.type-of()`**: it gives `"number"` in the place of `"calculation"`. Accept both names.
- **A `/` beside it**: write the value in `#{ }`, because Dart Sass 1 divides two numbers.
  `font: $size/1.5 serif` becomes `font: #{$size}/1.5 serif`.

Sass can stop on the new text. Its message names the value:

- A string in quotes: write `string.unquote($gap)`, with `@use "sass:string"`.
- A division with `/` in a variable, in Dart Sass 2: write `math.div()` where the variable gets its
  value.
- Two units that do not fit, such as `0` and `10px`: the calculation is wrong in CSS too. Give the
  value its unit: `0px`.
- A list: keep the interpolation, and turn the rule off for the line.

Sass computes `max(0, 1px)` to `1px`, and a browser drops `max(0, 1px)`. So a declaration that had no
effect can start to work.

## What the rule reads

The rule reads each place with a Sass value: a declaration, a variable, `@return`, `@if`, `@media`,
and the arguments of an `@include` or of a function.

The functions are `calc()`, `calc-size()`, `clamp()`, `max()`, `min()`, `acos()`, `asin()`, `atan()`,
`atan2()`, `cos()`, `exp()`, `hypot()`, `log()`, `mod()`, `pow()`, `rem()`, `sign()`, `sin()`,
`sqrt()` and `tan()`, and `round()` with `up`, `down` or `to-zero`.

An interpolation passes where Sass needs it, or where the new text can give other CSS:

- A part of a text: `#{$n}px`, `-#{$gap}`, `var(--#{$name})`, or an operator.
- A custom property, `-webkit-calc()` and the condition of `@supports`, which Sass keeps as text.
- A string in quotes, a list, a map, a color, a boolean or `null`, also in a variable of the file.
- The call of `list.slash()`.
- A division after a division: `calc(100% / #{$gap / 2})`.
- An operation in the default of a parameter, in the condition of `@while` or in a condition after
  `@else`, which have no place for a variable above them.
- A calculation beside `/`, `==` or `!=`: `$font: calc(#{$size} + 1px)/1.5`. Dart Sass 1 divides two
  numbers there.
- `round()` in each other form: Sass rounds `-2.5` to `-3`, and CSS to `-2`.
- `abs()`: Dart Sass 1 computes `abs(-10%)`, and CSS first finds the length behind the percentage.
- A function that the file defines. When the file has `@import` or `@use … as *` of another file, the
  rule reads `calc()`, `calc-size()`, `clamp()`, `max()` and `min()` alone.

## BAD

```sass
$gap: 10px

.panel
  width: calc(100% - #{$gap})
```

```sass
$gap: 10px

.panel
  width: calc(100% - #{$gap * 2})
```

## GOOD

```sass
$gap: 10px

.panel
  width: calc(100% - $gap)
```

```sass
$gap: 10px

.panel
  $space: $gap * 2
  width: calc(100% - $space)
```

```sass
$columns: 3

.panel
  --panel-width: calc(100% / #{$columns})
```
