# sass/function-no-missing-interpolation-in-custom-property

Disallow a Sass function call outside `#{}` in a custom property and in a function of CSS.

**Default**: `true`
**Fixable**: No

## Why?

A custom property holds raw text. Sass evaluates `#{}` in it, and writes everything else to the
CSS as it is. So `--size: math.div(16px, 2)` gives the text `math.div(16px, 2)`, and each
`var(--size)` is invalid in the browser. Sass gives no error and no warning.

A function of CSS, such as `@function --gap()`, holds raw text too: its `result`, also inside `@media`
and `@if`, the defaults of its parameters, and its types. Sass evaluates every other property there,
except a custom property.

## Configuration

```json
{
  "sass/function-no-missing-interpolation-in-custom-property": true
}
```

## What the rule reports

- A call with the namespace of a loaded module: `lib.gap()` after `@use "lib"`.
- A function of a `sass:` module under the name of the module, also with no `@use`: `map.get()`.
- A global Sass function: `map-get()`, `percentage()`, `darken()`.
- A `@function` of the same file, also one with the name of a CSS function. With `@function style()`
  in the file, the query in `result: if(style(--x: 1): 1px)` gets a report too.
- A function of a `sass:` module that `as *` loads, when CSS has no function with that name.

The report covers the name of the outer call. `#{}` around it covers the calls inside it.

Dart Sass 2 removed `darken()`, `red()` and the other global functions for one channel of a color,
and `feature-exists()`. It writes `#{darken(red, 10%)}` to the CSS as text too, so these calls need
the replacement that [`sass/no-global-function-names`](no-global-function-names.md) names.

## What the rule skips

- A name that CSS defines too: `min()`, `round()`, `rgb()`, `invert()`, `saturate()`,
  `random()`, `if()`. The text can be the CSS function.
- A function that another file defines and `as *` or `@import` loads. The rule reads one file.
- A string, a comment and a plain CSS function such as `--gap()`.
- `#{$name}: ceil(1.2)`, where `$name` holds `--x`. Sass evaluates this value.

## Comments in a custom property

Sass writes a `//` comment after a custom property to the CSS as a part of the value. It does the same
after the `result` of a function of CSS. Use
`/* stylelint-disable-line sass/function-no-missing-interpolation-in-custom-property */` there.

## BAD

```sass
@use "sass:math"

.card
  --size: math.div(16px, 2)
```

```sass
@function gap($n)
  @return $n * 4px

.card
  --gap: calc(gap(2) + 1px)
```

```sass
@use "sass:math"

@function --half(--size: math.div(16px, 2))
  result: math.div(4px, 2)
```

## GOOD

```sass
@use "sass:math"

.card
  --size: #{math.div(16px, 2)}
```

```sass
.card
  --size: min(100%, 40rem)
```

```sass
@use "sass:math"

@function --half(--size: #{math.div(16px, 2)})
  result: #{math.div(4px, 2)}
```
