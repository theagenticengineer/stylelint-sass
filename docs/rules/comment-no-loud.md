# sass/comment-no-loud

Disallow a comment with `/*`.

**Default**: off (opt-in)
**Fixable**: No

## Why?

Sass writes a `/* */` comment on a line of its own to the CSS, except with `style: "compressed"`. A
`//` comment stays in the source with each style. A project that turns this rule on keeps its notes
out of the CSS, and it has one way to write a comment.

## Configuration

```json
{
  "sass/comment-no-loud": true
}
```

## Options

### `ignore: ["preserved-comments"]`

Accept a comment that starts with `/*!`, such as a licence. Sass keeps it in the CSS, also with
`style: "compressed"`.

```json
{
  "sass/comment-no-loud": [true, { "ignore": ["preserved-comments"] }]
}
```

The option is for a comment that is a statement of its own. Sass drops a comment after a value or in
a list of selectors, with and without the `!`. So the rule reports `top: 0 /*! a */` with the option
too. Some headers keep their comment in the CSS, such as `@layer a /*! b */`. The rule reports it as
well: put a licence on a line of its own.

## How to repair a report

- **The comment is alone on its lines:** write `//` in place of `/*`, and delete the `*/`. A comment
  over several lines takes one `//` on each line, and each `//` has the indent of the first line.
- **The comment ends a line of code, and it has one line:** write `//` in place of `/*`, and delete
  the `*/`.
- **The comment starts after code and has several lines, or code follows it,** as in
  `max(1px, /* the gap */ 2px)`: move the comment above the statement. Write one `//` on each line,
  with the indent of the statement. Sass reads a `//` line below code as a line of its own, so its
  indent counts.
- **The comment stands in the header of `@else`, and it moves:** put it on the first line of the block,
  with the indent of the block. Sass stops at a comment between `@if` and `@else`.
- **The comment is `/* stylelint-disable-line */`, and code follows it:** write
  `// stylelint-disable-line` at the end of the same line.
- **The comment belongs in the CSS:** start it with `/*!`, and set the option.

## What the rule reads

- Each `/* */` comment: on its own line, after code, in a map, in a list of selectors and inside a
  value.
- The value of a custom property passes, because Sass writes the comment there as a part of the
  value: `--gap: 0 /* a */`. The `result` of a CSS `@function` passes too.
- The text of a string, of a `url()` and of an unquoted name or address in `@import` passes.

Known limits:

- A comment inside an interpolation of a string, such as `"#{1 /* a */}"`, gets no report.
- A comment inside a `url()` that starts with no quote, such as `url($a + /* b */ 1)`, gets no report.

## BAD

```sass
/* the card */
.card
  padding: 8px
```

```sass
.card
  /* the grid
   * has 8 columns */
  padding: 8px /* one column */
```

```sass
.card
  padding: max(1px, /* the gap */ 2px)
```

## GOOD

```sass
// the card
.card
  padding: 8px
```

```sass
.card
  // the grid
  // has 8 columns
  padding: 8px // one column
```

```sass
.card
  // the second value is the gap
  padding: max(1px, 2px)
```
