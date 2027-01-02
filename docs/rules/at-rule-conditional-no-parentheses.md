# sass/at-rule-conditional-no-parentheses

Disallow the parentheses that the condition of `@if`, `@else if` and `@while` works without.

**Default**: off (opt-in)
**Fixable**: No

## Why?

Sass asks for no parentheses around a condition. A pair that changes nothing hides the pair that
does, as in `($wide or $flat) and $small`.

## Configuration

```json
{
  "sass/at-rule-conditional-no-parentheses": true
}
```

## How to repair a report

Take the two parentheses away. Where a parenthesis touches a word, put a space in its place:

- `@if($wide)` becomes `@if $wide`.
- `($a == 1)and($b == 2)` becomes `$a == 1 and $b == 2`.

The CSS stays the same.

[`sass/no-dollar-variables`](no-dollar-variables.md) puts the value of a variable in parentheses, in
the place that reads it. In a condition, this rule then reports the pair where the condition works
without it: `@if ($gap > 1px)` becomes `@if $gap > 1px`. In `(1px + 2px) * 2 == $gap` the pair stays.

## What the rule reads

The rule reads `@if`, `@else if` and `@while`. It reports these pairs, and each one gets its report:

- A pair around the whole condition: `@if ($wide == true)`.
- A pair around an operand of `and` or `or`: `$wide and ($gap > 1px)`.

These pairs pass:

- `or` inside `and`, because the pair changes the condition: `($wide or $flat) and $small`.
- `and` inside `or`, because the pair shows the group: `($wide and $flat) or $small`.
- A part of a comparison or of a calculation: `(1 + 1) * 2 == $gap`.
- The pair after `not`: `not ($gap == 1px)`.
- A list, a map and the empty list: `(1, 2)`, `(a: 1)` and `()`.
- A pair with a slash, because Dart Sass 1 divides in it: `(10px/2)`.
- A pair after `@elseif`, because Dart Sass 2 writes `@elseif` to the CSS as it is.
- A pair on several lines. In a `.sass` file it holds the lines together.

In a tree of `postcss-scss`, each condition passes, because that parser gives its text alone.

## BAD

```sass
=size($wide)
  @if ($wide == true)
    width: 100%

.card
  +size(true)
```

```sass
=size($wide, $gap)
  @if ($wide == true) and ($gap > 1px)
    width: 100%
  @else if($gap == 1px)
    width: 50%

.card
  +size(true, 2px)
```

```sass
$step: 1

@while ($step < 3)
  .gap-#{$step}
    padding: $step * 1px
  $step: $step + 1
```

## GOOD

```sass
=size($wide, $flat, $gap)
  @if $wide == true and $gap > 1px
    width: 100%
  @else if ($wide or $flat) and $gap > 0
    width: 50%
  @else if not ($gap == 0)
    width: 25%

.card
  +size(true, false, 2px)
```

```sass
=size($wide, $gap)
  @if ($wide and $gap > 1px and
    $gap < 9px)
    width: 100%

.card
  +size(true, 2px)
```
