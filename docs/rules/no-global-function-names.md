<!-- markdownlint-disable MD024 -->

# sass/no-global-function-names

Disallow use of global Sass function names that have been moved to built-in modules.

**Default**: `true`
**Fixable**: No

## Why?

Dart Sass deprecates the global functions since 1.80. Each one lives in a module that `@use` loads:
`sass:color`, `sass:map`, `sass:math` and others. The name of the module shows the reader that the
function belongs to Sass.

Dart Sass 2 treats them in two ways:

- It removed the global functions that read or change one channel of a color, and `feature-exists()`.
  The call goes to the CSS as text, with no error and no warning: `color: darken($brand, 10%)` gives
  `color: darken(#036, 10%)`. They are `red()`, `green()`, `blue()`, `hue()`, `saturation()`,
  `lightness()`, `adjust-hue()`, `saturate()`, `desaturate()`, `lighten()`, `darken()`,
  `opacify()`, `fade-in()`, `transparentize()` and `fade-out()`.
- It runs the others, such as `percentage()` and `map-get()`, with a warning. Dart Sass 3 removes
  them.

The message names the replacement. Dart Sass 2 runs each one with no warning:

- `map-get()` is `map.get()`, `percentage()` is `math.percentage()`, and so on.
- `darken()`, `lighten()`, `saturate()`, `desaturate()`, `fade-in()`, `opacify()`, `fade-out()` and
  `transparentize()` have two replacements. `color.scale()` moves a channel by a part of the way to
  its end, so the result differs. `color.adjust()` gives the same color while the channel stays
  inside its range. Past the end, `darken($c, 90%)` stops at black, and
  `color.adjust($c, $lightness: -90%)` goes on to a negative lightness.
- `red()`, `green()`, `blue()`, `hue()`, `saturation()`, `lightness()`, `alpha()` and `opacity()`
  are `color.channel()`, with the name of the channel.
- `red()`, `green()` and `blue()` round to a whole number, and `color.channel()` gives the exact
  value, such as `53.13`. Where you need a whole number, write
  `math.round(color.channel($c, "red", $space: rgb))`.
- `feature-exists()` has no replacement. `meta.feature-exists()` is an error in Dart Sass 2, so the
  rule reports it too.

## Configuration

```json
{
  "sass/no-global-function-names": true
}
```

### Options

#### `checkUnknownUnits: true`

Report `round()` also when the file does not show whether its value has a unit:

```json
{
  "sass/no-global-function-names": [true, { "checkUnknownUnits": true }]
}
```

Dart Sass warns on `round($gap)` when `$gap` holds `26.4px`, and accepts it when `$gap` holds `2.6`
or `var(--gap)`. With the option, each of these gets a report:

- A parameter, or a variable of another file: `round($gap)`, `round(theme.$gap * 2)`.
- A variable with two units in the file, or with a unit in one assignment alone.
- The result of a function that Sass runs: `round(map.get($gaps, large))`.
- A calculation that Sass computes to one number: `round(calc($gap * 2))`.

`round(var(--gap))`, `round(calc(1px + 1vw))` and `round(2.6)` stay accepted.

Use the option when you move a project to Dart Sass 3, which removes the global `round()`. Such calls
are common in libraries. `math.round($gap)` takes each number, and it stops on `var()` and on a
calculation that stays in the CSS.

## What the rule reads

Each call with no namespace in a Sass expression: a value, a variable, a condition, a `@return`, an
argument, a default and `#{}`. The report names the function.

CSS has some of the names too. The rule reports these calls when Sass runs its own function:

- `alpha($color)`. `alpha(opacity=50)` is a filter of Internet Explorer.
- `saturate($color, 10%)` and `invert($color, 10%)`, with two arguments.
- `invert()`, `grayscale()` and `opacity()` on a color, or on a variable of the file that holds a
  color. A color is a name, a hex color, `rgb()`, `rgba()`, `hsl()`, `hsla()` or `hwb()`.
- `round()` with one argument that has a unit: `round(26.4px)`, `round($gap * 1.5)` with a `$gap` of
  the file, `round(math.div($gap, 3))`.
- `round()`, `max()`, `min()` and `abs()` with an argument that a calculation cannot hold, such as a
  sign before a variable or `%`: `max(-$gap, 1px)`. A list with `...` and an argument with a name are
  two more: `abs($number: -5px)`.

## What the rule skips

- `max($gap, 1px)`, `round(up, $gap, 5px)`, `round(2.6)` and `abs(-5px)`. Sass reads them as the
  functions of CSS and computes them, with no warning.
- `abs()` of a percentage. Dart Sass 1 computes `abs(-10%)` and gives the
  [`abs-percent`](https://sass-lang.com/d/abs-percent) deprecation. Dart Sass 2 writes `abs(-10%)` to
  the CSS, and the browser computes it. Write `math.abs(-10%)` where Sass has to compute the value:
  Dart Sass 2 stops at `abs(-10%) * 2` with an error, and the rule gives no report there.
- `round()` in the condition of `@supports`: `@supports (width: round(5.5px))`. Sass writes it to the
  CSS as it is.
- The CSS filters `invert(50%)`, `grayscale(1)`, `opacity(50%)` and `saturate(140%)`.
- A function of the file with the name of a global function.
- A function that `@use "sass:math" as *` loads.
- The text of a string, of a comment and of a custom property.

## Known limits

- `round($gap)` gets no report when the file does not show the unit: `$gap` is a parameter or a
  variable of another file, or the argument is the result of another function. The option
  `checkUnknownUnits` reports it.
- `max()`, `min()`, `abs()`, and `round()` with two or three arguments get no report for a sum with
  a unit on one side alone. Sass runs its own function for `max(10px - 1, 1px)`, and computes
  `round(up, 10px - 1, 5px)`, with a warning.
- `invert($color)`, `grayscale($color)` and `opacity($color)` get no report when `$color` is a
  parameter, a variable of another file or the result of a function. The value can be a number.
- A file that `@import` or `as *` loads can define a function with the name of a global one. The
  rule reads one file, and reports the call.

## BAD

```sass
// Global adjust-color: use color.adjust()
.link
  color: adjust-color($primary, $lightness: -10%)
```

```sass
// Global darken: use color.scale() or color.adjust()
.btn
  background: darken($primary, 10%)
```

```sass
// Global lighten: use color.scale() or color.adjust()
.surface
  background: lighten($gray, 20%)
```

```sass
// Global mix: use color.mix()
.blend
  color: mix($black, $primary, 50%)
```

```sass
// Global map-get: use map.get()
.theme
  color: map-get($colors, primary)
```

```sass
// Global str-index: use string.index()
$pos: str-index("helvetica", "vet")
```

```sass
// Global unitless: use math.is-unitless()
@function to-rem($val)
  @if unitless($val)
    @return $val * 1px
  @return $val
```

```sass
// Global percentage: use math.percentage()
.col-half
  width: percentage(0.5)
```

```sass
// Global round: use math.round()
.title
  line-height: round(26.4px)
```

```sass
// Global max: use math.max()
.card
  margin-top: max(-$gap, 4px)
```

```sass
// Global red: use color.channel()
$red: red($primary)
```

## GOOD

```sass
// Namespaced color functions
@use "sass:color"

.link
  color: color.adjust($primary, $lightness: -10%)
```

```sass
// Namespaced math functions
@use "sass:math"

@function to-rem($px)
  @return math.div($px, 16) * 1rem
```

```sass
// The functions of CSS
.card
  width: max($width, 50%)
  margin: round(up, $gap, 5px)
```

```sass
// Namespaced map functions
@use "sass:map"

.theme
  color: map.get($colors, primary)
```

```sass
// Namespaced list functions
@use "sass:list"

$first: list.nth($items, 1)
```

```sass
// User-defined global functions are fine
@function spacing($multiplier)
  @return $multiplier * 8px

.box
  padding: spacing(2)
```
