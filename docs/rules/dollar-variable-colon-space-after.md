# sass/dollar-variable-colon-space-after

Require or disallow a space after the colon of a variable.

**Default**: off (opt-in)
**Fixable**: No

## Why?

One space sets the value apart from the name. One form in the whole project makes variables easy to
read and to search.

## Configuration

```json
{
  "sass/dollar-variable-colon-space-after": "always"
}
```

- `"always"` asks for one space: `$gap: 1px`.
- `"never"` reports each space, tab and line break there, and asks for `$gap:1px`.
- `"always-single-line"` asks for one space where the value stands on one line. A value on several
  lines passes.
- `"at-least-one-space"` asks for one space or more, so `$gap:  1px` passes.

## How to repair a report

Write one space after the colon, or no space with `"never"`. Put a value on one line back beside its
colon. The CSS stays the same.

## What the rule reads

- Each variable of the file, at the root and in a block, and the variable of a module, such as
  `config.$gap: 1px`.
- A line break before a value on several lines passes with each option.
  [`sass/dollar-variable-colon-newline-after`](dollar-variable-colon-newline-after.md) asks for it.
- A line break before a `//` comment and its value passes too.
- The white space beside the colon counts, also before a comment: `$gap:/* small */ 1px` gets a
  report with `"always"`.
- The variables of `@use "config" with ($gap:1px)`, the default of a parameter, an argument and the
  key of a map pass.

## BAD

The examples show `"always"`.

```sass
$gap:1px

.card
  padding: $gap
```

```sass
.card
  $size:  2px
  width: $size
```

```sass
$size:
  2px

.card
  width: $size
```

## GOOD

```sass
$gap: 1px

.card
  $size: 2px
  padding: $gap
  width: $size
```

```sass
$size:
  max(10px,
    2em)

.card
  width: $size
```
