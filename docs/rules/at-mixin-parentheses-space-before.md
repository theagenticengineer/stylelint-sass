# sass/at-mixin-parentheses-space-before

Require or disallow a space before the parenthesis of a `@mixin` declaration.

**Default**: off (opt-in)
**Fixable**: No

## Why?

One form in the whole project makes mixins easy to read and to search. With `"never"`, a declaration
has the form of its call: `=size($width)` and `+size(10px)`.

## Configuration

```json
{
  "sass/at-mixin-parentheses-space-before": "never"
}
```

- `"never"` reports each space, tab and line break before the parenthesis: `=size ($width)`.
- `"always"` asks for one space: `=size ($width)`.

## How to repair a report

Put the parenthesis beside the name, or after one space with `"always"`. The CSS stays the same.

## What the rule reads

- Each `@mixin` and each `=`. A declaration with no parentheses passes.
- The white space beside the parenthesis counts, also after a comment: `=size /* x */ ($width)` gets
  a report with `"never"`, and `=size /* x */($width)` passes.
- In a `.scss` file, a parenthesis on the line after a `//` comment passes, because the line break
  ends the comment.
- The calls of a mixin pass.

## BAD

The examples show `"never"`.

```sass
=box ($width)
  width: $width

.card
  +box(10px)
```

```sass
@mixin box ($width)
  width: $width

.card
  @include box(10px)
```

## GOOD

```sass
=box($width)
  width: $width

@mixin flat
  border: 0

.card
  +box(10px)
  +flat
```
