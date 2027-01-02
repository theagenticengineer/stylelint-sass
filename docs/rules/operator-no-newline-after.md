# sass/operator-no-newline-after

Disallow a line break between an operator and its right operand.

**Default**: `true`
**Fixable**: No

## Why?

In the indented syntax a new line starts a new statement. After an operator the value goes on, so
the next line looks like a statement and is the rest of a sum. An operation on one line shows both
operands.

## Configuration

```json
{
  "sass/operator-no-newline-after": true
}
```

## What the rule reads

- The operators `+`, `-`, `*`, `/`, `%`, `==`, `!=`, `<`, `>`, `<=` and `>=`.
- Each Sass expression: a value, a variable, a condition, a `@return`, an argument, a default, a
  map, a list in `[ ]`, `calc()` and `#{ }`.
- A break after a comment: `$a + // note`, with the operand on the next line.

The report names the operator and its line.

## What the rule skips

- A slash that Sass writes to the CSS: `grid-area: 1 /`, with `3` on the next line. The page of
  [`sass/operator-no-unspaced`](operator-no-unspaced.md) lists these slashes and their limits.
- `and`, `or` and `not`. A long condition can take several lines.
- The text of a custom property outside `#{ }`, which reaches the CSS as you write it.

## Known limits

- A long sum has no form on several lines that this rule and
  [`sass/operator-no-newline-before`](operator-no-newline-before.md) both accept. Give a part of it
  a name in a variable.
- An operator beside the deprecated `if()` function, such as `if($a, 1px, 2px) + $b`, gets no
  report. The form `if(sass($a): 1px; else: 2px)` has no such limit.

## BAD

```sass
.card
  width: $sidebar +
    $gap
```

```sass
.card
  width: calc(100% -
    #{$gap})
```

## GOOD

```sass
.card
  width: $sidebar + $gap
```

```sass
@use "sass:math"

.card
  margin: math.max($gap + 1px,
    $gutter)
```
