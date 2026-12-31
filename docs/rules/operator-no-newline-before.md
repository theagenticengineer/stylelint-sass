# sass/operator-no-newline-before

Disallow a line break between an operator and its left operand.

**Default**: `true`
**Fixable**: No

## Why?

A `-` at the start of a line has two meanings. With `(8px` on the line above:

- `-4px)` makes a list of two values.
- `-$gap)` makes a subtraction in Dart Sass 1, with the warning `strict-unary`. Dart Sass 2 stops
  there with an error.

An operation on one line shows which one you wrote.

## Configuration

```json
{
  "sass/operator-no-newline-before": true
}
```

## What the rule reads

- The operators `+`, `-`, `*`, `/`, `%`, `==`, `!=`, `<`, `>`, `<=` and `>=`.
- Each place where the indented syntax accepts the break. All of them stand inside brackets:
  parentheses, a call, a map, `[ ]`, `#{ }`, and the arguments of a mixin. In any other place Sass
  stops with a syntax error.
- A break before a comment: `($a // note`, with `+ 1px)` on the next line.

The report names the operator and its line.

## What the rule skips

- A list whose next value is negative: `(8px`, with `-4px)` on the next line.
- A slash that Sass writes to the CSS: `rgb(0 0 0`, with `/ 50%)` on the next line. The page of
  [`sass/operator-no-unspaced`](operator-no-unspaced.md) lists these slashes and their limits.
- `and` and `or`. A long condition can take several lines.
- The text of a custom property outside `#{ }`, which reaches the CSS as you write it.

## Known limits

- A long sum has no form on several lines that this rule and
  [`sass/operator-no-newline-after`](operator-no-newline-after.md) both accept. Give a part of it a
  name in a variable.
- An operator beside the deprecated `if()` function, such as `if($a, 1px, 2px) + $b`, gets no
  report. The form `if(sass($a): 1px; else: 2px)` has no such limit.

## BAD

```sass
.card
  width: ($sidebar
    + $gap)
```

```sass
.card
  margin: (8px
    -$gap)
```

## GOOD

```sass
.card
  width: $sidebar + $gap
```

```sass
.card
  margin: (8px
    -4px)
```
