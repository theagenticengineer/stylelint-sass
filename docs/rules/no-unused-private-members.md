# sass/no-unused-private-members

Disallow a private variable, function, mixin or placeholder that its file never uses.

**Default**: `true`
**Fixable**: No

## Why?

A name that starts with `-` or `_` is private in Sass, such as `$-gap`, `_double()`, `=-reset` and
`%-card`. Another file that loads the module with `@use` or `@forward` cannot reach it. So when its
own file never uses it, no file does, and Sass gives no warning.

## Configuration

```json
{
  "sass/no-unused-private-members": true
}
```

## How to repair a report

- **Nothing needs the member:** delete it. In a list such as `.panel, %-card`, delete the placeholder
  alone. The next run can report a member that the deleted one used.
- **The placeholder holds `@at-root`, `@keyframes` or `@font-face`:** that part reaches the CSS with
  no `@extend`. Move it out of the placeholder first.
- **Another file needs it:** make the name public, such as `$gap` for `$-gap`. The other file reads
  `theme.$gap` after `@use "theme"`.
- **The value runs a check with `@error` or `@warn`:** write the check as a mixin, such as
  `=-check($width)`, and include it with `+-check(8px)`. Nothing then needs a variable. A function
  includes no mixin, so a check inside a `@function` keeps its variable: store the result in a
  public name, such as `$checked-width: check($width)`.
- **The value calls a function of another package for its effect:** store the result in a public name
  that says what it holds, such as `$checked-width: lib.check($width)`.
- **The project loads its files with `@import`:** set the rule to `null`. There each file shares its
  private members with the others, and one file does not show it. `meta.load-css()` lets another file
  extend a private placeholder in the same way.

The rule accepts a variable with a name of hyphens and underscores alone, such as `$_`. In
`recommended`, `sass/dollar-variable-pattern` reports that name, and
`sass/no-duplicate-dollar-variables` reports the second one in a block. A project that keeps `$_` sets
both to `null`.

## What counts as a use

- A name in each place that Sass evaluates: a value, an argument, a default, a condition, and an
  interpolation in a selector, a string, a URL or a `/* */` comment.
- A whole name in quotes, such as `meta.get-function("-double")`. A variable in the text of a string
  or a custom property counts too.
- An `@extend` of a longer name that a nested `&` builds: `&-icon` inside `%-card` makes
  `%-card-icon`. With `&` in a value or an argument, such as `$self: &`, each `@extend` of a longer
  name counts.
- A placeholder inside `:not()` or another pseudo-class.
- `-` and `_` are equal in the name of a variable, a function and a mixin, so `$_gap` reads `$-gap`.
  In a placeholder they differ: `@extend %_card` does not find `%-card`.

Two places are no use:

- a call of a function or an include of a mixin inside its own body
- a variable in its own new value, such as `$-gap: $-gap + 1px`

A variable of a block is private too, and `$-gap` inside `.card` is reported when nothing reads it.

## What the rule skips

- The whole file, when it loads a Sass file with `@import`.
- Each function, when the file computes a name in a call such as `meta.get-function("-#{$name}")`. The
  same holds for the mixins with `meta.get-mixin()`, and for the variables with
  `meta.variable-exists()`.
- Each function, when the file has a `call()` of a variable that does not hold the result of
  `get-function()`. In Dart Sass 1, `call($name)` also takes the name of a function.
- Each placeholder, when the file has an `@extend` with an interpolation, such as
  `@extend %-#{$name}`.
- A placeholder with an interpolated name, such as `%-#{$name}`.

Known limit: the rule reads names, without their blocks. A parameter or a local variable with the name
of the member counts as a use. Two private members that use each other count as used too.

## BAD

```sass
// nothing reads the variable
$-gap: 8px

.card
  padding: 4px
```

```sass
// nothing reads the variable except its own new value
$-count: 0

=step
  $-count: $-count + 1 !global
```

```sass
// .card includes another mixin
=-reset
  margin: 0

=box
  padding: 8px

.card
  +box
```

```sass
// no selector extends the placeholder
%-card
  padding: 8px
```

## GOOD

```sass
$-gap: 8px

@function -double($n)
  @return $n * 2

=-box
  padding: -double($-gap)

%-card
  color: inherit

.card
  @extend %-card
  +-box
```

```sass
// a public member is for other files
$gap: 8px
```

```sass
@use "sass:meta"

@function -half($n)
  @return $n * 0.5

.card
  width: meta.call(meta.get-function("-half"), 4px)
```

```sass
// a check is a mixin, so no variable holds its result
=-check($width)
  @if $width < 0
    @error "Expected a positive width"

=box($width)
  +-check($width)
  width: $width
```
