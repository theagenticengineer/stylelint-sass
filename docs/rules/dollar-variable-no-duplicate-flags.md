# sass/dollar-variable-no-duplicate-flags

Disallow a second `!default` or `!global` on one variable.

**Default**: `true`
**Fixable**: No

## Why?

A second flag of the same name changes nothing. Dart Sass 1 gives the
[`duplicate-var-flags`](https://sass-lang.com/d/duplicate-var-flags) deprecation, and Dart Sass 2
stops with an error.

## Configuration

```json
{
  "sass/dollar-variable-no-duplicate-flags": true
}
```

## What the rule reads

The flags at the end of each variable, also of a variable of a module: `theme.$gap`. The report names
each repeated flag. One `!default` beside one `!global` stays accepted.

## BAD

```sass
$gap: 8px !default !default
```

```sass
$theme: light

=use-dark-theme
  $theme: dark !global !default !global
```

## GOOD

```sass
$gap: 8px !default
```

```sass
$theme: light

=use-dark-theme
  $theme: dark !default !global
```
