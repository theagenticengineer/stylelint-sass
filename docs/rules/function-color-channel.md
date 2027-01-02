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

The message names the replacement of the function, with its channel and its color space. The alpha
channel needs no color space.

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

## Known limit

After `@use "sass:color" as *`, the filters `alpha(opacity=50)` and `opacity(50%)` call the
functions of the module. Dart Sass 1 writes the filter with a warning, and Dart Sass 2 stops with an
error. The rule reports the call, and `color.channel()` does not fit there. Load the module with a
namespace, `@use "sass:color"`, and the filter is plain CSS.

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
