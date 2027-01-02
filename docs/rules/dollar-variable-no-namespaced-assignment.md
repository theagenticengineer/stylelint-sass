# sass/dollar-variable-no-namespaced-assignment

Disallow an assignment to the variable of a module.

**Default**: off (opt-in)
**Fixable**: No

## Why?

`config.$gap: 3px` changes the variable for each file that loads the module. The reader of another
file sees no trace of it, and the value depends on the order of the files.

## Configuration

```json
{
  "sass/dollar-variable-no-namespaced-assignment": true
}
```

### Options

- `true`: no file sets the variable of a module with its namespace.

## How to repair a report

Choose by the moment of the change:

- **One value for the whole project.** Give it where the project loads the module for the first
  time: `@use "config" with ($gap: 3px)`. The module needs `$gap: 1px !default`. The CSS and the
  other variables of the module then read the new value too. After `config.$gap: 3px` they keep the
  old one.
- **A change in the middle of a file.** Let the module change its own variable, with a mixin or a
  function that names the change. The CSS stays the same.

```sass
// _config.sass
$gap: 1px !default

=set-gap($value)
  $gap: $value !global

@function set-gap($value)
  $gap: $value !global
  @return $value
```

`config.$gap: 3px` becomes `+config.set-gap(3px)`. For `config.$gap: 3px !default`, the mixin sets
`$gap: $value !default !global`. A list with commas needs parentheses in both forms, as in
`with ($font: (Arial, serif))` and `+config.set-font((Arial, serif))`.

Inside a function, Sass takes no `@include`. Call the function of the module in an `@if`, which runs
it each time:

```sass
@function wide($value)
  @if config.set-gap(3px)
    // The module has its new value.
  @return $value + config.$gap
```

A variable such as `$done: config.set-gap(3px)` is no way out. `sass/dollar-variable-default` asks
for `!default` on the first `$done`, and `sass/no-duplicate-dollar-variables` reports a second one in
the same function. With `!default` on the second too, Sass skips its call. The `@if` serves below a
declaration too, where `sass/mixins-before-declarations` reports the mixin and a move can change the
CSS.

## What the rule reads

The rule reads each assignment with a namespace, at the root and in each block, with and without
`!default`. These pass:

- A value that reads the variable of a module, such as `$size: config.$gap`.
- An assignment after `@use "config" as *`, such as `$gap: 3px`. It has no namespace.

## BAD

```sass
@use "config"

config.$gap: 3px
```

```sass
@use "config"

=wide
  config.$gap: 3px
```

## GOOD

```sass
@use "config" with ($gap: 3px)

.card
  padding: config.$gap
```

```sass
@use "config"

.card
  +config.set-gap(3px)
  padding: config.$gap
```
