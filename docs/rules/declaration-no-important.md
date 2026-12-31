# sass/declaration-no-important

Disallow `!important` within declarations.

**Default**: off (opt-in)
**Fixable**: No

## Why?

`!important` lifts a declaration above the cascade. The next author who needs another value
writes a second `!important`, and the stylesheet stops following specificity.

The core rule `declaration-no-important` throws `Not yet implemented` on a `.sass` file, also
on a Sass variable such as `$x: red !important`. This rule reads the mark from the source text
of each declaration, and `recommended` turns the core rule off. The report covers the mark
itself.

## Configuration

```json
{
  "sass/declaration-no-important": true
}
```

## What the rule reads

- `!important` after a space, `red!important` and `! important`, in any letter case, with or
  without a `;` at the end.
- A child of a nested property, a nested property with a value, and a custom property.
- A declaration with an interpolated name, such as `margin-#{$side}: 0 !important`, and each
  child of an interpolated nested property.
- A Sass variable, such as `$x: red !important`. The mark travels with the value into each
  declaration that uses the variable.
- A declaration inside a mixin, a content block, a loop or a branch of `@if`.

## What the rule skips

- The Sass flags `!default` and `!global`, which belong to variables.
- The word inside a string or a comment.
- An argument of a mixin or of a function: `+m(red !important)`.
- A value inside a map: `$m: (a: 1px !important)`.
- A branch of the CSS `if()` function: `if(sass(true): red !important; else: blue)`.

## Disable comments

A disable comment names this rule:
`sass/declaration-no-important`.
A comment for the core name has no effect on this rule.

## BAD

```sass
.card
  color: red !important
```

```sass
.card
  // no space before the mark
  color: red!important
```

```sass
=text
  font:
    // a child of a nested property
    size: 12px !important
```

```sass
// an interpolated name
=side($side)
  margin-#{$side}: 0 !important
```

```sass
// a variable carries the mark into each use
$alert: red !important
```

## GOOD

```sass
.card
  color: red
```

```sass
// !default is a Sass flag of a variable
$gap: 4px !default

.card
  content: "!important"
```
