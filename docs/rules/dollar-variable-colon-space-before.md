# sass/dollar-variable-colon-space-before

Require or disallow a space before the colon of a variable.

**Default**: off (opt-in)
**Fixable**: No

## Why?

One form in the whole project makes variables easy to read and to search. With `"never"`, a search
for `$gap:` finds the declarations of the variable, and no second form stays out of it.

## Configuration

```json
{
  "sass/dollar-variable-colon-space-before": "never"
}
```

- `"never"` reports each space, tab and line break before the colon: `$gap : 1px`.
- `"always"` asks for one space: `$gap : 1px`.

## How to repair a report

Put the colon beside the name, or after one space with `"always"`. The CSS stays the same.

## What the rule reads

- Each variable of the file, at the root and in a block, and the variable of a module, such as
  `config.$gap : 1px`.
- The white space beside the colon counts, also after a comment: `$gap /* small */ : 1px` gets a
  report with `"never"`, and `$gap /* small */: 1px` passes.
- A colon on the line after a `//` comment passes, because the line break ends the comment.
- The variables of `@use "config" with ($gap : 1px)`, the default of a parameter, an argument and
  the key of a map pass.

## BAD

The examples show `"never"`.

```sass
$gap : 1px

.card
  padding: $gap
```

```sass
.card
  $size
    : 2px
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
