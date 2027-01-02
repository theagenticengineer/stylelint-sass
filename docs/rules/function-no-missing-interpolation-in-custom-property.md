# sass/function-no-missing-interpolation-in-custom-property

Disallow a Sass function call outside `#{}` in a custom property, in a function of CSS and after an
at-rule that Sass writes as text.

**Default**: `true`
**Fixable**: No

## Why?

A custom property holds raw text. Sass evaluates `#{}` in it, and writes everything else to the
CSS as it is. So `--size: math.div(16px, 2)` gives the text `math.div(16px, 2)`, and each
`var(--size)` is invalid in the browser. Sass gives no error and no warning.

A function of CSS, such as `@function --gap()`, holds raw text too: its `result`, also inside `@media`
and `@if`, the defaults of its parameters, and its types. Sass evaluates every other property there,
except a custom property.

The header of most at-rules is raw text as well. `@container (width > math.div(9px, 2))` gives a query
that no browser reads. Sass evaluates the calls of `@media`, and of a condition on a property in
`@supports`.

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

The rule reads each header that Sass writes as text:

- after `@layer`, `@container`, `@page`, `@property`, `@scope`, `@custom-media` and any at-rule that
  Sass does not know. A name in capital letters, such as `@MEDIA`, is one of them;
- `layer()` and any other function in an `@import` of CSS, except `url()` and `supports()`;
- a custom property, `selector()`, `font-tech()` and `font-format()` in `@supports` and in the
  `supports()` of an `@import`, also inside nested parentheses.

The report covers the name of the outer call. `#{}` around it covers the calls inside it.

Dart Sass 2 removed `darken()`, `red()` and the other global functions for one channel of a color,
and `feature-exists()`. It writes `#{darken(red, 10%)}` to the CSS as text too, so these calls need
the replacement that [`sass/no-global-function-names`](no-global-function-names.md) names.

## What the rule skips

- A name that CSS defines too: `min()`, `round()`, `rgb()`, `invert()`, `saturate()`,
  `random()`, `if()`. The text can be the CSS function.
- A function that another file defines and `as *` or `@import` loads. The rule reads one file.
- A function that belongs to an at-rule itself, also when the file has a `@function` with its name:
  - `style()`, `scroll-state()` and `anchored()`, which `@container` takes, in every at-rule
  - `url-prefix()`, `domain()`, `regexp()` and `media-document()`, which `@document` takes, in every
    at-rule
  - `to()` in `@scope`
  - `selector()`, `supports()`, `media()`, `font-tech()` and `font-format()` in `@when`
  - a selector such as `:has()` or `:nth()`

  A call of any other `@function` of the file gets a report, also with a name of CSS such as `env`
  or `attr`. So `@container (width > min(1px, 2px))` gets one when the file has a `@function min()`.

- An at-rule of Sass in capital letters, such as `@Include`, `@DEBUG` or `@IF`. Sass writes it to the
  CSS as text. The repair is its name in small letters.
- Three forms of `@supports` that Sass writes as text:
  - a function that it does not know, such as `f(gap(2))`. In `f(--size: gap(2))` the rule reports
    the call
  - a custom property with no colon, such as `(--size gap(2))`
  - a group that starts with a function, such as `(selector(:focus-visible) and (top: gap(2)))`
- `@media`, a condition on a property in `@supports`, and each at-rule of Sass, such as `@include`.
  Sass evaluates the call there.
- A string, a comment and a plain CSS function such as `--gap()`.
- `#{$name}: ceil(1.2)`, where `$name` holds `--x`. Sass evaluates this value.

## With a PostCSS plugin after Sass

Some PostCSS plugins read a call in their own at-rules, such as `@apply p-[theme(a)]`. Sass writes it
as text there, so the rule reports it when the file has a `@function theme()`. Turn the rule off for
that line with a disable comment.

## Comments in a custom property

Sass writes a `//` comment after a custom property to the CSS as a part of the value. It does the same
after the `result` of a function of CSS. Use
`/* stylelint-disable-line sass/function-no-missing-interpolation-in-custom-property */` there.

## How to repair it

Put `#{}` around the whole expression: `@container (width > #{math.div(9px, 2) + 1px})`. Sass computes
nothing outside it. `#{}` takes the quotes of a string away.
[`sass/dollar-variable-no-missing-interpolation`](dollar-variable-no-missing-interpolation.md#how-to-repair-it)
shows the repair where CSS needs them.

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

```sass
@use "sass:math"

@container (width > math.div(900px, 2))
  .card
    padding: 1rem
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

```sass
@use "sass:math"

@container (width > #{math.div(900px, 2)})
  .card
    padding: 1rem

@media (width > math.div(900px, 2))
  .card
    margin: 1rem
```
