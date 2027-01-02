# sass/dollar-variable-empty-line-after

Require or disallow an empty line after a variable.

**Default**: off (opt-in)
**Fixable**: No

## Why?

An empty line below the variables separates them from the code that uses them. Some projects want
the opposite: short blocks with no empty line. This rule holds a project to one of the two.

## Configuration

This setting keeps the variables of a group together:

```json
{
  "sass/dollar-variable-empty-line-after": [
    "always",
    { "except": ["before-dollar-variable", "last-nested"] }
  ]
}
```

### Options

- `"always"`: an empty line stands below each variable.
- `"never"`: no empty line stands below a variable.

### Secondary options

- `except`: the variables that take the opposite of the first option.
  - `"last-nested"`: the last statement of a block.
  - `"before-comment"`: a variable above a comment of its block.
  - `"before-dollar-variable"`: a variable above another one. With `"always"`, both forms pass
    there, and [`sass/dollar-variable-empty-line-before`](dollar-variable-empty-line-before.md) can
    ask for one of them.
- `ignore`: the variables that pass in both forms.
  - `"before-comment"`: the same place as in `except`.
  - `"inside-single-line-block"`: a block on one line, such as `a { $b: 1px; }` in `.scss`. The rule
    finds no such block in a `.sass` file.

## How to repair a report

- "Expected an empty line": add one below the variable. A map on several lines gets it below its
  last line.
- "Unexpected empty line": delete each empty line below the variable.

The CSS stays the same. A `stylelint-disable-next-line` at the end of the line of a variable reaches
the next line alone. Before you add an empty line there, move the command to a line of its own,
directly above the code that it is for.

[`sass/double-slash-comment-empty-line-before`](double-slash-comment-empty-line-before.md) reads the
line between a variable and a `//` comment too. Give the two rules the same form there, or set
`ignore: ["before-comment"]` here.

## What the rule reads

- The variables that the file sets, also the one of a module, such as `config.$gap: 1px`.
- A line with spaces or tabs alone counts as an empty line.
- The last statement of the file passes.
- A comment at the end of the line of the variable belongs to it, so the rule reads the next line.
- **The last line of a block in a `.sass` file:** the empty line below it separates the block from
  the next statement. The rule never asks to delete it. With `"always"` it asks for one that is
  missing, and `except: ["last-nested"]` turns that off.
- **The last line above `@else`:** both forms pass, because
  [`sass/at-else-empty-line-before`](at-else-empty-line-before.md) reads that empty line.

## BAD

The examples show `"always"`.

```sass
.card
  color: inherit

  $gap: 8px
  padding: $gap
```

```sass
$gap: 8px // one column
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
$gap: 8px // one column

.card
  padding: $gap
```
