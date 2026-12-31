# sass/dollar-variable-no-undeclared-global

Disallow `!global` on a variable that the root of the file does not declare first.

**Default**: `true`
**Fixable**: No

## Why?

`!global` lets a block write a variable of the root. Dart Sass 1 creates the variable when the root
has none, and gives the `new-global` deprecation. Dart Sass 2 stops with an error.

The repair depends on the place of the write:

- **In a mixin, a function or another block:** declare the variable at the root. It shows the reader
  each variable of the file. `$theme: null !default` is enough. The `!default` keeps the value of a
  file that loads this one with `@import`. `$theme: null` alone overwrites that value, and a
  declaration such as `color: $theme` disappears from the CSS.
- **In a mixin, below `@if not meta.global-variable-exists("done")`:** the declaration makes the
  variable exist, so this condition is false and the content disappears from the CSS. Declare
  `$done: null !default` at the root, and write `@if not $done`.
- **At the root:** remove `!global`. A variable of the root is global.
- **Below `@if not meta.global-variable-exists("theme")` at the root:** write `$theme: light !default`
  at the root in place of the whole `@if`. Sass sets the variable when no other file gave it a value.

A partial that another file loads with `@import` inside a rule needs another repair, for each of
these places. Its root is local to that rule, so a declaration in the partial can hide the global
value, and a declaration such as `color: $theme` disappears from the CSS. Three steps keep the CSS:

1. Write `$theme: null !default` at the root of the file that loads the partial, above the
   `@import`.
2. In the partial, write `@if $theme == null` in place of
   `@if not meta.global-variable-exists("theme")`. Leave each other line as it is.
3. Turn the rule off for the line in the partial, with
   `// stylelint-disable-next-line sass/dollar-variable-no-undeclared-global` above it.

## Configuration

```json
{
  "sass/dollar-variable-no-undeclared-global": true
}
```

## What the rule reads

Each variable with `!global`, also with `!default`. The report names the variable. The root declares
a variable in one of these ways:

- With `$theme: light` before the write, outside each block. A variable in `@if` or in a loop of the
  root belongs to that block.
- With `@use "theme" as *` or `@import "theme"` before the write. The rule cannot read the other
  file, so it accepts each name.

In a mixin and in a function, a declaration after the write counts too, because a call can stand
below it.

The message asks for a declaration, and for a write at the root it asks to remove `!global`.

## Known limits

- A call of the mixin above the declaration gets no report, and Dart Sass 2 stops there.
- `@use "theme" as *` counts for each name, also for one that the file `theme` does not have.
- A partial that another file loads with `@import` can write a variable of that file. The rule reads
  one file, and reports the write. When each `@import` of the partial stands at the root, declare the
  variable in the partial with `$theme: null !default`, which keeps the value of the other file.
  For an `@import` inside a rule, take the three steps above.
- `$theme: dark !default !global` below a local `$theme` with a value does nothing in Sass, and the
  rule reports it.

## BAD

```sass
=use-dark-theme
  $theme: dark !global
```

```sass
@if $dark
  $theme: dark !global
```

```sass
.card
  $theme: dark !global

$theme: light
```

```sass
$theme: dark !global
```

## GOOD

```sass
$theme: light

=use-dark-theme
  $theme: dark !global
```

```sass
$theme: null !default

.card
  $theme: dark !global
```
