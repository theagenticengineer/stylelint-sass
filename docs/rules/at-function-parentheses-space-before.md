# sass/at-function-parentheses-space-before

Require or disallow a space before the parenthesis of a `@function` declaration.

**Default**: off (opt-in)
**Fixable**: No

## Why?

One form in the whole project makes functions easy to read and to search. With `"never"`, a
declaration has the form of its call, and a search for `double(` finds both.

## Configuration

```json
{
  "sass/at-function-parentheses-space-before": "never"
}
```

- `"never"` reports each space, tab and line break before the parenthesis: `@function double ($n)`.
- `"always"` asks for one space: `@function double ($n)`.

## How to repair a report

Put the parenthesis beside the name, or after one space with `"always"`. The CSS stays the same.

## What the rule reads

- Each `@function` of Sass.
- The white space beside the parenthesis counts, also after a comment: `@function double /* n */ ($n)`
  gets a report with `"never"`, and `@function double /* n */($n)` passes.
- A parenthesis on the line after a `//` comment passes, because the line break ends the comment.
- A function of CSS passes, such as `@function --double (--n)`. Sass writes it to the CSS as it is,
  and a browser reads `--double(` as one word.
- The calls of a function pass.

## BAD

The examples show `"never"`.

```sass
@function double ($n)
  @return $n * 2

.card
  width: double(10px)
```

```sass
@function double
  ($n)
  @return $n * 2

.card
  width: double(10px)
```

## GOOD

```sass
@function double($n)
  @return $n * 2

.card
  width: double(10px)
```
