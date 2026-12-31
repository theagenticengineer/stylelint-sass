# sass/function-color-channel

Disallow the functions of `sass:color` that read one channel, such as `color.red()`.

**Default**: `true`
**Fixable**: No

## Why?

`color.channel()` reads a channel of any color, in the color space that you name. The older
functions read legacy colors alone: `color.alpha(oklch(50% 0.1 20))` is an error.

| Functions                                      | Color space | Deprecated | Dart Sass 2 |
| ---------------------------------------------- | ----------- | ---------- | ----------- |
| `color.red()`, `color.green()`, `color.blue()` | `rgb`       | 1.79       | an error    |
| `color.hue()`, `color.saturation()`            | `hsl`       | 1.79       | an error    |
| `color.lightness()`                            | `hsl`       | 1.79       | an error    |
| `color.whiteness()`, `color.blackness()`       | `hwb`       | 1.79       | an error    |
| `color.alpha()`, `color.opacity()`             | each one    | 1.109      | a warning   |

For a color, the message names the replacement of the function, with its channel and its color space.
The alpha channel needs no color space.

`color.red()`, `color.green()` and `color.blue()` round to a whole number, and `color.channel()`
gives the exact value, such as `53.13`. Where you need a whole number, put `math.round()` around it.

## Configuration

```json
{
  "sass/function-color-channel": true
}
```

## What the rule reads

Each call of these functions in a Sass expression: as `color.red()`, under an alias of
`sass:color`, and as `red()` after `@use "sass:color" as *`.

## What the rule skips

- The global `red()`, with no `@use`.
  [`sass/no-global-function-names`](no-global-function-names.md) reports it and names the same
  replacement.
- A function of the file or of a project module that has one of these names.

## Filters of CSS

`opacity()` and `alpha()` are filters too. `color.opacity(50%)` and `color.alpha(opacity=20)` write
the filter in Dart Sass 1, with a warning, and stop with an error in Dart Sass 2. The message names
the filter there: `opacity(50%)`, `alpha(opacity=20)`.

In some files a function of Sass answers `opacity()`: after `@use "sass:color" as *`, in a file with
`@function opacity`, and after `as *` on a module of the project or `@import`, where that file has one.
The message names `#{"opacity"}(50%)` there. Sass always writes a name in an interpolation to the CSS.

## Known limit

The message of `color.opacity($n)` names the filter when the file shows that `$n` is a number. In any
other case, it names `color.channel()`, which takes a color and stops with an error for a number. Write
the filter there when the value is a number:

- a parameter, a loop variable, or a variable of another file
- a variable that its own value sets, such as `$n: $n + 1`
- an operation with two units, such as `1in + 1cm`
- a list of arguments, `if()`, `calc()`, or the result of another function

## BAD

```sass
@use "sass:color"

$red: color.red($brand)
```

```sass
@use "sass:color"

@function is-light($color)
  @return color.lightness($color) > 60%
```

```sass
@use "sass:color"

$is-solid: color.alpha($brand) == 1
```

```sass
@use "sass:color"

.card
  filter: color.opacity(50%)
```

## GOOD

```sass
@use "sass:color"

$red: color.channel($brand, "red", $space: rgb)
```

```sass
@use "sass:color"
@use "sass:math"

$whole: math.round(color.channel($brand, "red", $space: rgb))
```

```sass
@use "sass:color"

$is-solid: color.channel($brand, "alpha") == 1
```

```sass
@use "sass:color"

@function is-light($color)
  @return color.channel($color, "lightness", $space: hsl) > 60%
```

```sass
.card
  filter: opacity(50%)
```
