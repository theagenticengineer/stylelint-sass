# sass/at-else-if-parentheses-space-before

Require or disallow a space before the parenthesis of `@else if`.

**Default**: off (opt-in)
**Fixable**: No

## Why?

`@else if($wide)` looks like the call of a function. With one space, `if` reads as a word, as in
`@if ($wide)`. A project can prefer the form with no space, and the rule keeps one of the two.

## Configuration

```json
{
  "sass/at-else-if-parentheses-space-before": "always"
}
```

- `"always"` asks for one space: `@else if ($wide)`.
- `"never"` reports each space, tab and line break before the parenthesis: `@else if ($wide)`.

## How to repair a report

Put one space before the parenthesis, or no space with `"never"`. The CSS stays the same.

With `sass/at-rule-conditional-no-parentheses` on, take parentheses that the condition works without
away: `@else if $wide` passes both rules.

## What the rule reads

- The parenthesis after the `if` of `@else if`, also where it holds a part of the condition.
- A condition that starts with other text passes: `@else if $wide or ($a and $b)`.
- The white space beside the parenthesis counts, also after a comment.
- A parenthesis on the line after a `//` comment passes, because the line break ends the comment.
- `@if` and `@while` pass.
- `@elseif` passes, because Dart Sass 2 writes it to the CSS as it is.

## BAD

The examples show `"always"`.

```sass
=size($wide, $flat, $small)
  @if $flat and $small
    width: 10px
  @else if($wide or $flat) and $small
    width: 20px

.card
  +size(true, false, true)
```

## GOOD

```sass
=size($wide, $flat, $small)
  @if $flat and $small
    width: 10px
  @else if ($wide or $flat) and $small
    width: 20px
  @else if $wide
    width: 30px

.card
  +size(true, false, true)
```
