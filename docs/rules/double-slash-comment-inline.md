# sass/double-slash-comment-inline

Require or disallow a `//` comment on a line of code.

**Default**: off (opt-in)
**Fixable**: No

## Why?

A comment at the end of a line makes the line long, and a formatter or a small screen hides it. A
comment above the line has the full width. Some projects want the opposite: each note beside the
value that it explains. This rule holds a project to one of the two.

## Configuration

```json
{
  "sass/double-slash-comment-inline": "never"
}
```

- `"never"` reports each `//` comment that follows code on its line.
- `"always"` reports each `//` comment on a line of its own.

## Options

### `ignore: ["stylelint-commands"]`

Accept a comment that starts with `stylelint-`, such as `// stylelint-disable-line`.

```json
{
  "sass/double-slash-comment-inline": ["never", { "ignore": ["stylelint-commands"] }]
}
```

## How to repair a report

With `"never"`:

- Move the comment to the line above, with the indent of its line of code.
- A comment after `@else` goes to the first line of its block. Sass stops at a comment between `@if`
  and `@else`.
- `// stylelint-disable-line` becomes `// stylelint-disable-next-line` on the line above.

With `"always"`:

- Move the comment to the end of the line of code that it explains. Several `//` lines become one
  comment.
- `// stylelint-disable-next-line` becomes `// stylelint-disable-line` at the end of the next line.
  For a pair of `stylelint-disable` and `stylelint-enable`, set `ignore: ["stylelint-commands"]`.
- **Above a custom property, or the `result` of a CSS `@function`:** put the comment after the header
  of the block. Sass reads `//` after the value as a part of the value. A command works above the
  value alone, so set `ignore: ["stylelint-commands"]` for it.
- **Above an unquoted `@import color`:** the comment passes, because Sass reads `color // a` as the
  name of a file. Write `@import "color" // a` to have it on the line.
- **Above `@charset`:** the comment passes, because Sass stops at a comment after `@charset`.

## What the rule reads

- Each `//` of a group is a comment of its own. A deeper line with no `//` belongs to the comment
  above it.
- A comment with three slashes, such as `/// @group grid`, counts too.
- A `/* */` comment passes. A `//` after it on the same line counts as inline.
- `//` is text, and it passes, in a string, in a `url()`, in the value of a custom property and in an
  unquoted `@import https://example.com/a`.

Known limits:

- A comment inside an interpolation of a string gets no report.
- A comment inside a `url()` that starts with no quote, such as `url($a + // b`, gets no report.

## BAD

The examples show `"never"`.

```sass
.card // the card
  padding: 8px
```

```sass
.card
  padding: 8px // one column
```

```sass
$sizes: (small: 4px, // one half
  large: 8px)
```

## GOOD

```sass
// the card
.card
  padding: 8px
```

```sass
.card
  // one column
  padding: 8px
  background: url(//example.com/card.png)
```

```sass
.card
  @if true
    padding: 8px
  @else
    // one half
    padding: 4px
```
