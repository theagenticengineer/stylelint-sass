# sass/dollar-variable-no-missing-interpolation

Disallow a Sass variable outside `#{}` where the CSS needs its text.

**Default**: `true`
**Fixable**: No

## Why?

Sass writes some parts of a stylesheet to the CSS as raw text. `--gap: $gap` gives the text
`$gap`, and `@keyframes $name` gives an animation with the name `$name`. Sass gives no error and
no warning.

In other places Sass evaluates the variable, and a quoted string keeps its quotes.
`will-change: $name` with `$name: "opacity"` gives `will-change: "opacity"`, which the browser
drops.

## Configuration

```json
{
  "sass/dollar-variable-no-missing-interpolation": true
}
```

## What the rule reports

Each variable outside `#{}`, with or without a namespace, in raw text:

- a custom property, also with an interpolated name: `--#{$key}: $value`;
- a function of CSS, such as `@function --gap()`: its `result`, also inside `@media` and `@if`, the
  defaults of its parameters, and its types;
- the name after `@keyframes`, with or without a vendor prefix, and after `@counter-style`;
- a custom property, `selector()`, `font-tech()` and `font-format()` in `@supports`, also inside
  nested parentheses: `selector(:is($name, .b))`.

A variable that holds a quoted string, as an item of the value:

- in `animation`, `animation-name`, `counter-increment`, `counter-reset`, `counter-set` and
  `will-change`, also as nested properties and with a vendor prefix;
- in a condition of `@supports`, such as `(display: $value)` and `(display: ($value))`.

A variable holds a quoted string when the file assigns it and each assignment is a string in
quotes. An assignment with `!global` sets the variable of the file, also from inside a block.

## What the rule skips

- `list-style-type`, and each condition of `@supports` on a property that takes a string, such
  as `content`. The quotes belong to the value there.
- A parameter, a loop variable and a variable of another file outside raw text. Its value is
  unknown.
- A string that a function or an operator gives: `unquote($name)`, `$name + "-in"`.
- A string, a comment, `$` inside a word of a `url()`, and a parameter name of a URL query:
  `url(https://a.b/?$filter=1)`. Any other `$` of a URL, such as `url(/api/$metadata)`, looks like
  a variable and is reported. Put such a URL in quotes.
- `#{$name}: $value`, where `$name` holds `--x`. Sass evaluates this value.
- `result` outside a function of CSS, also in a mixin that the function includes. Sass evaluates it.
- Any other property in a function of CSS, except a custom property. Sass evaluates it, also a
  `result` nested under another property.

## Comments in a custom property

Sass writes a `//` comment after a custom property to the CSS as a part of the value. It does the same
after the `result` of a function of CSS. Use
`/* stylelint-disable-line sass/dollar-variable-no-missing-interpolation */` there.

## BAD

```sass
$gap: 4px

.card
  --gap: $gap
```

```sass
@use "theme"

.card
  --gap: calc(theme.$gap * 2)
```

```sass
$name: "slide"

@keyframes $name
  to
    top: 0

.card
  animation-name: $name
```

```sass
$gap: 2px

@function --double(--size: $gap)
  result: calc($gap * 2)
```

## GOOD

```sass
$gap: 4px

.card
  --gap: #{$gap}
```

```sass
$name: "slide"

@keyframes #{$name}
  to
    top: 0

.card
  animation-name: #{$name}
```

```sass
// a word needs no quotes and no interpolation
$name: slide

.card
  animation-name: $name
```

```sass
$gap: 2px

@function --double(--size: #{$gap})
  result: calc(#{$gap} * 2)
```
