# sass/dollar-variable-empty-line-before

Require or disallow an empty line before a variable.

**Default**: off (opt-in)
**Fixable**: No

## Why?

An empty line above a variable separates it from the declarations, so a reader finds it at once.
Some projects want the opposite: short blocks with no empty line. This rule holds a project to one
of the two.

## Configuration

This setting keeps the variables of a group together:

```json
{
  "sass/dollar-variable-empty-line-before": [
    "always",
    { "except": ["after-dollar-variable", "first-nested"], "ignore": ["after-comment"] }
  ]
}
```

### Options

- `"always"`: an empty line stands above each variable.
- `"never"`: no empty line stands above a variable.

### Secondary options

- `except`: the variables that take the opposite of the first option.
  - `"first-nested"`: the first statement of a block.
  - `"after-comment"`: a variable below a comment of its block.
  - `"after-dollar-variable"`: a variable below another one.
- `ignore`: the variables that pass in both forms.
  - `"after-comment"`, `"after-dollar-variable"`: the same places as in `except`.
  - `"inside-single-line-block"`: a block on one line, such as `a { $b: 1px; }` in `.scss`. The rule
    finds no such block in a `.sass` file.

## How to repair a report

- "Expected an empty line": add one above the variable.
- "Unexpected empty line": delete each empty line above the variable.

The CSS stays the same. With `"always"`, a variable below its own comment gets a line between the
two. Set `ignore: ["after-comment"]` to keep them together. A variable below a
`stylelint-disable-next-line` comment needs that, because the command reaches the next line alone.

Two variables below each other share one empty line, which
[`sass/dollar-variable-empty-line-after`](dollar-variable-empty-line-after.md) reads too. The two
rules need the same form there. With `"always"` and `except: ["before-dollar-variable"]`, that rule
leaves the choice to this one.

## What the rule reads

- The variables that the file sets, also the one of a module, such as `config.$gap: 1px`.
- A line with spaces or tabs alone counts as an empty line.
- The first line of the file passes. A variable below `@charset` or `@use` is no first line.
- A comment at the end of a line belongs to that line, so `after-comment` does not read it.
- The lines inside a map pass.

## BAD

The examples show `"always"`.

```sass
.card
  color: inherit
  $gap: 8px

  padding: $gap
```

```sass
@use "sass:math"
$gap: math.div(16px, 2)

.card
  padding: $gap
```

## GOOD

```sass
.card
  color: inherit

  $gap: 8px

  padding: $gap
```

```sass
@use "sass:math"

$gap: math.div(16px, 2)

.card
  padding: $gap
```
