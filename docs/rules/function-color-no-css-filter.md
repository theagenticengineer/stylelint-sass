# sass/function-color-no-css-filter

Disallow a CSS filter through `sass:color`, such as `color.grayscale(50%)`.

**Default**: `true`
**Fixable**: No

## Why?

`grayscale()` and `invert()` have two meanings. In `sass:color` they change a color. In CSS they are
filters, and they take a number.

`color.grayscale(50%)` calls the function of Sass with a number. Dart Sass writes the filter
`grayscale(50%)` to the CSS, and gives the `color-module-compat` deprecation. The filter with no
namespace gives the same CSS, with no warning.

`opacity()` and `alpha()` have two meanings too, and Dart Sass 2 stops there:

| Sass                      | Dart Sass 1.109                     | Dart Sass 2 |
| ------------------------- | ----------------------------------- | ----------- |
| `color.grayscale(50%)`    | `grayscale(50%)`, with a warning    | the same    |
| `color.invert(50%)`       | `invert(50%)`, with a warning       | the same    |
| `color.opacity(50%)`      | `opacity(50%)`, with a warning      | an error    |
| `color.alpha(opacity=20)` | `alpha(opacity=20)`, with a warning | an error    |

This rule reports the first two. [`sass/function-color-channel`](function-color-channel.md) reports
the last two, because it reports each call of these functions. It names the filter as the repair.

## How to repair it

| Sass                            | Repair            |
| ------------------------------- | ----------------- |
| `color.grayscale(50%)`          | `grayscale(50%)`  |
| `color.invert($color: $amount)` | `invert($amount)` |
| `color.invert(50%, 100%)`       | `invert(50%)`     |

In some files a function of Sass answers `grayscale()`:

- after `@use "sass:color" as *`, the function of the module;
- in a file with `@function grayscale`, the function of the file;
- after `as *` on a module of the project, or after `@import`, a function of that file can answer;
- in a file that another file loads with `@import`, a function of that other file can answer.

Write the name in an interpolation there: `#{"grayscale"}(50%)`. Sass always writes it to the CSS,
and the message names this form in the first three cases. Two points about the interpolation:

- Write only the amount in it. `#{"invert"}(50%, 100%)` is invalid CSS.
- Sass writes the slash of `#{"invert"}(1/2)` to the CSS, which is invalid there. Use
  `math.div(1, 2)`.

## Configuration

```json
{
  "sass/function-color-no-css-filter": true
}
```

## What the rule reads

Each call of `grayscale()` and `invert()` of `sass:color`, under an alias and with `as *`, when its
first argument is a number:

- a number, or an operation on numbers: `50%`, `1 - 0.2`, `math.div(1, 2)`
- a variable of the file that holds such a number in each of its assignments

A call with a color passes: `color.invert($brand)`, `color.grayscale(#369)`.

## Known limits

Dart Sass warns about a number in these places too, and the rule gives no report there:

- a parameter, a loop variable, a variable of another file, and a variable of a module such as
  `math.$pi`
- a variable that its own value sets, such as `$n: $n + 1`
- an operation with two units, such as `1in + 1cm`
- a list of arguments, such as `color.invert($values...)`
- `if()`, `calc()`, and the result of another function

## BAD

```sass
@use "sass:color"

.card
  filter: color.grayscale(50%)
```

```sass
@use "sass:color"

$amount: 1

.card
  filter: color.invert($amount)
```

## GOOD

```sass
.card
  filter: grayscale(50%)
```

```sass
@use "sass:color"

$amount: 1

.card
  color: color.invert(#336699)
  filter: invert($amount)
```

```sass
@use "sass:color" as *

.card
  opacity: channel(#33669980, "alpha")
  filter: #{"invert"}(50%)
```
