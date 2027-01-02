# sass/double-slash-comment-whitespace-inside

Require or disallow a space after the `//` of a comment.

**Default**: off (opt-in)
**Fixable**: No

## Why?

A space after `//` sets the text apart from the mark. One form in the whole project makes comments
easy to read and to search.

The core rule `comment-whitespace-inside` stops with an error at a `//` comment of a `.sass` file, so
`recommended` turns it off. This rule reads each `//` line.

## Configuration

```json
{
  "sass/double-slash-comment-whitespace-inside": "always"
}
```

- `"always"` reports a comment with no space after its slashes, such as `//the grid`.
- `"never"` reports a comment with a space or a tab there, such as `// the grid`.

## What the rule reads

- Each `//` line of a group, and each `//` after code.
- Any number of slashes starts a comment, so `/// the grid` has its space, and `///the grid` lacks it.
- A comment with no text, such as `//` and `///`, passes.
- A divider such as `//-----` has no space, and `"always"` reports it. Write `// -----`.
- A deeper line with no `//` belongs to the comment above it, and it passes.
- A `/* */` comment passes. So does `//` in a string, in a `url()`, in the value of a custom property
  and in an unquoted `@import https://example.com/a`.

A disable comment works with and without the space: `//stylelint-disable-line` and
`// stylelint-disable-line`.

Known limits:

- A comment inside an interpolation of a string gets no report.
- A comment inside a `url()` that starts with no quote, such as `url($a + //b`, gets no report.

## BAD

The examples show `"always"`.

```sass
//the card
.card
  padding: 8px
```

```sass
// the card
//has two columns
.card
  padding: 8px //one column
```

```sass
///the card
.card
  padding: 8px
```

## GOOD

```sass
// the card
//
// has two columns
.card
  padding: 8px // one column
```

```sass
/// the card
.card
  background: url(//example.com/card.png)
```
