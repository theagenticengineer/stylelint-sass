# sass/dollar-variable-colon-newline-after

Require a line break after the colon of a variable.

**Default**: off (opt-in)
**Fixable**: No

## Why?

A value on several lines is easy to read when it starts on a line of its own. Each of its lines then
starts below the name of the variable.

## Configuration

```json
{
  "sass/dollar-variable-colon-newline-after": "always-multi-line"
}
```

- `"always-multi-line"` asks for the line break before a value on several lines.
- `"always"` asks for it before each value.

`"always"` and [`sass/dollar-variable-colon-space-after`](dollar-variable-colon-space-after.md) ask
for two forms of a value on one line, so turn on one of them. `"always-multi-line"` agrees with each
option of that rule.

## How to repair a report

Put the whole value on the next line, deeper than the variable, with the comments before it. The CSS
stays the same.

In a `.sass` file, a line break there needs Dart Sass 1.84.0 or later, as a value on several lines
does. An older version stops with an error.

## What the rule reads

- Each variable of the file, at the root and in a block, and the variable of a module, such as
  `config.$gap: 1px`.
- A value of a `.sass` file goes on to the next line after an open bracket and after an operator. A
  list with a comma at the end of a line stops Sass. In parentheses it works.
- A value on several lines in one pair of parentheses passes, such as a map. It can have `!default`
  and `!global`. `(1px + 2px) * (3)` has two pairs.
- A line break inside a `/* */` comment makes no value on several lines.
- A value below a `//` comment passes, because it starts on a line of its own.
- The variables of `@use "config" with ($gap: 1px)`, the default of a parameter and an argument pass.

## BAD

The examples show `"always-multi-line"`.

```sass
$size: max(10px,
  2em)

.card
  width: $size
```

```sass
@use "sass:list"

$shadows: list.append(0 0 1px red,
  0 0 2px blue,
  $separator: comma)

.card
  box-shadow: $shadows
```

## GOOD

```sass
$size:
  max(10px,
    2em)

.card
  width: $size
```

```sass
@use "sass:map"

$gaps: (
  "small": 4px,
  "large": 16px,
)

.card
  padding: map.get($gaps, "small")
```
