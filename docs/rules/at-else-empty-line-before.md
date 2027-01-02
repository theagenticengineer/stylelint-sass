# sass/at-else-empty-line-before

Disallow an empty line before `@else`.

**Default**: off (opt-in)
**Fixable**: No

## Why?

The clauses of an `@if` are one statement. An empty line between two of them looks like the end of
it, and a reader can miss the `@else`.

## Configuration

```json
{
  "sass/at-else-empty-line-before": "never"
}
```

- `"never"` reports each `@else` and `@else if` with an empty line above it.

## How to repair a report

Delete the empty lines above the `@else`. The CSS stays the same.

## What the rule reads

- A line with spaces or tabs alone counts as an empty line.
- An empty line inside a clause passes.
- `@elseif` passes, because Dart Sass 2 writes it to the CSS as it is. Write `@else if`.

## BAD

```sass
=size($wide)
  @if $wide
    width: 100%

  @else
    width: 50%

.card
  +size(true)
```

## GOOD

```sass
=size($wide, $flat)
  @if $wide
    width: 100%

    color: inherit
  @else if $flat
    width: 50%
  @else
    width: 25%

.card
  +size(true, false)
```
