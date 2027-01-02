# sass/no-slash-division

Disallow `/` as a division that Dart Sass 1 runs.

**Default**: `true`
**Fixable**: No

## Why?

Dart Sass 1 divides with `/` and gives the [`slash-div`](https://sass-lang.com/d/slash-div)
deprecation. Dart Sass 2 writes the slash to the CSS, with no error and no warning. With `$gap: 7px`:

| Sass               | Dart Sass 1 | Dart Sass 2  |
| ------------------ | ----------- | ------------ |
| `$gap / 2`         | `3.5px`     | `7px / 2`    |
| `($gap / 2) + 1px` | `4.5px`     | `7px / 21px` |

Say what the slash means, and both versions agree:

- **A division:** `math.div($gap, 2)`. The file loads `@use "sass:math"`. A sign stays inside the
  call: `math.div(-$gap, 2)`.
- **A division in CSS:** `calc($gap / 2)`. Sass computes it when it knows the values.
  `calc(-$gap / 2)` is an error in Sass, so use `math.div()` for a sign before a variable. Inside
  `calc()`, a call of `math.div()` works too.
- **A slash that separates two values:** `#{$size}/#{$line-height}`, as in `font: 12px/1.5`. For a list
  in a variable, write `list.join((), ($size, $line-height), $separator: slash)`.

## Configuration

```json
{
  "sass/no-slash-division": true
}
```

## What the rule reads

Each Sass expression: a value, a variable, a condition, an argument, a default, a `@return`, a map
and `#{}`, also inside `calc()`. The report names the slash. Dart
Sass 1 divides at these slashes:

- A slash beside a variable, a sum, or the result of a Sass function: `$gap / 2`,
  `math.max(1px, $gap) / 2`.
- A slash of two numbers in parentheses, or where Sass stores one number: `(1px / 2)` and
  `$half: 1px / 2`.
- A slash beside `abs()` and `round()`, and beside `min()` and `max()` when Sass can compare their
  arguments: `max($gap, 3px) / 2`.
- The slash before a variable in an alpha channel. Dart Sass 1 divides the last `0` by `$alpha` in
  `rgb(0 0 0 / $alpha)`. Dart Sass 2 reads the alpha channel there. Two forms work in both, with no
  report: `rgb(0 0 0 / calc($alpha))`, also in `oklch()`, and `rgb(0, 0, 0, $alpha)`.
  `rgb(0 0 0 / #{$alpha})` works in Dart Sass 1 alone, and Dart Sass 2 stops at it.

[`sass/operator-no-unspaced`](operator-no-unspaced.md) reads the slash in the same way. It reports a
division with no spaces, such as `$gap/2`, so this slash gets one report from each rule.

## What the rule skips

- The slash of two numbers that Sass writes to the CSS: `font: 12px/1.5`, `grid-area: 1 / 2`,
  `aspect-ratio: 16 / 9`, `rgb(0 0 0 / 50%)`.
- A slash with a name, an interpolation, a color, a list, or `var()` on one side.
- A slash beside a variable of the file that holds text, a list or a calculation that Sass keeps in
  each of its assignments. With `$size: clamp(1rem, 2vw, 3rem)`, Sass writes the slash of
  `font: $size/1.5` to the CSS.
- A slash inside `calc()`, `min()`, `max()`, `clamp()` and the other math functions of CSS. In
  `max(-$gap / 2, 1px)` the sign before the variable makes Sass run its own `max()`. Dart Sass 1
  divides there, and Dart Sass 2 stops, so this slash gets a report.

Known limits:

- A variable can hold text or a list that the file does not show: a parameter, a loop variable, a
  variable with `!default` and a variable of another file. Sass writes the slash of
  `$position / $size` to the CSS then, in both versions, and the rule reports it. Write
  `#{$position}/#{$size}`.
- `not $a / 2` gets a report. Sass reads `(not $a) / 2` and writes
  `false/2` in Dart Sass 1, and `false / 2` in Dart Sass 2.
- A function that the file does not define counts as a Sass function, so `size(1px) / 2` gets a
  report.
- A stored calculation that Sass keeps has no division: `$width: calc(100% - 1px) / 2` and
  `$width: max(1px, 1vw) / 2` get a report. Write `calc((100% - 1px) / 2)`.
- `max($gap, 1vw) / 2` in a CSS value gets no report. Dart Sass 1 divides there when `$gap` is
  in `vw`.
- In a file with no `@function pow`, `pow($gap / 2, 2)` is the function of CSS, and gets no report.
- A function that `@import` or `as *` loads counts as a CSS function, so `half(1px / 2)` gets no
  report. `half($gap / 2)` gets one.
- `@supports (width: max(1px, 2px) / 2)` gets a report, and Sass writes this slash to the CSS.

## BAD

```sass
.card
  width: $gap / 2
```

```sass
$half: 1px / 2
```

```sass
.card
  margin: 0 (-$gap/2)
```

```sass
.card
  background: $position / $size
```

```sass
.card
  font: $size/$line-height serif
```

```sass
.card
  // the alpha channel is lost in Dart Sass 1
  color: rgb(0 0 0 / $alpha)
```

## GOOD

```sass
@use "sass:math"

.card
  width: math.div($gap, 2)
```

```sass
.card
  width: calc($gap / 2)
```

```sass
@use "sass:math"

.card
  margin: 0 math.div(-$gap, 2)
```

```sass
.card
  background: #{$position}/#{$size}
```

```sass
.card
  font: #{$size}/#{$line-height} serif
```

```sass
.card
  color: rgb(0, 0, 0, $alpha)
  background: oklch(50% 0.1 20 / calc($alpha))
```

```sass
.card
  font: 12px/1.5 serif
  aspect-ratio: 16 / 9
  color: rgb(0 0 0 / 50%)
```
