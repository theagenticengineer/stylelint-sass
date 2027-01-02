# sass/double-slash-comment-empty-line-before

Require or disallow an empty line before a `//` comment.

**Default**: off (opt-in)
**Fixable**: No

## Why?

A comment describes the code below it. With an empty line above it, a reader sees where that part
starts. Some projects want the opposite: short blocks with no empty line. This rule holds a project
to one of the two.

## Configuration

This setting accepts a comment at the top of a block and a command of Stylelint:

```json
{
  "sass/double-slash-comment-empty-line-before": [
    "always",
    { "except": ["first-nested"], "ignore": ["stylelint-commands"] }
  ]
}
```

### Options

- `"always"`: an empty line stands above each comment.
- `"never"`: no empty line stands above a comment.

### Secondary options

- `except`: the comments with a form of their own.
  - `"first-nested"`: no empty line above the first line of a block, with both first options.
  - `"inside-block"`: the opposite of the first option in each block.
- `ignore`: the comments that pass in both forms.
  - `"stylelint-commands"`: a comment that starts with `stylelint-`, such as
    `// stylelint-disable-next-line`.
  - `"between-comments"`: a comment below another comment of its block.
  - `"inside-block"`: each comment in a block.

## How to repair a report

- "Expected empty line": add one above the comment.
- "Unexpected empty line": delete each empty line above the comment. Two `//` comments with no empty
  line between them become one.

The CSS stays the same.

[`sass/dollar-variable-empty-line-after`](dollar-variable-empty-line-after.md) reads the line
between a variable and a `//` comment too. Give the two rules the same form there, or set
`ignore: ["before-comment"]` in that rule.

## What the rule reads

- `//` lines below each other are one comment, and the rule reads the line above the first one. A
  deeper line with no `//` belongs to the comment above it.
- `///` counts as a `//` comment. A `/* */` comment passes.
- A line with spaces or tabs alone counts as an empty line.
- The first line of the file passes.
- A comment at the end of a line of code passes, and so does one inside a value or a selector list.
- A comment that is deeper than the declaration above it counts as the first line of a block.

## BAD

The examples show `"always"`.

```sass
.card
  padding: 8px
  // the grid
  display: grid
```

```sass
$gap: 8px
/// The card.
/// @group card
.card
  padding: $gap
```

## GOOD

```sass
.card
  padding: 8px // one column

  // the grid,
  // with one row
  display: grid
```

```sass
// the card
.card
  padding: 8px

  /* the grid */
  display: grid
```
