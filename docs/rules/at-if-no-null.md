# sass/at-if-no-null

Disallow explicit `null` comparisons in `@if` and `@else if` conditions. A condition in Sass is false
for `null`, so `@if $x` takes the place of `@if $x != null`, and `@if not $x` takes the place of
`@if $x == null`.

**Default**: `true`
**Fixable**: No

## Why?

Two values are false in a condition of Sass: `null` and `false`. Every other value is true, also `0`,
`""` and an empty list. So the short form reads the same for each variable that never holds `false`:

| `$x`             | `@if $x != null` | `@if $x` | `@if $x == null` | `@if not $x` |
| ---------------- | ---------------- | -------- | ---------------- | ------------ |
| `null`           | false            | false    | true             | true         |
| `4px`, `0`, `""` | true             | true     | false            | false        |
| `false`          | true             | false    | false            | true         |

The last row is the exception. For a variable that can hold `false` and `null` with two meanings,
compare it with `false`: `@if $x == false`. The rule accepts that.

```sass
.card
  // The comparison adds nothing: $color is a color or null
  @if $color != null
    background: $color

  // The same condition
  @if $color
    background: $color
```

## Configuration

```json
{
  "sass/at-if-no-null": true
}
```

## What the rule reads

- The condition of each `@if` and each `@else if`. The report names the clause.
- `==` and `!=` with `null` on either side, also in parentheses, beside `and` or `or`, and in the
  arguments of a call.

A name such as `null-x` and a string such as `"== null"` give no report.

## BAD

```sass
// unnecessary != null check; use @if $x instead
.card
  @if $x != null
    color: red
```

```sass
// use @if not $x instead of comparing to null
@if $x == null
  @warn "x is not set"
```

```sass
// verbose null guard on a realistic variable
.card
  @if $color != null
    background-color: $color
  @else
    background-color: transparent
```

```sass
// verbose null guard on a map variable
@use "sass:map"

.card
  @if $map != null
    font-size: map.get($map, key)
```

```sass
// reversed operand order is equally unnecessary
.card
  @if null != $x
    display: block
```

```sass
// the same comparison after @else if
.card
  @if $x == 0
    top: 0
  @else if $x != null
    top: $x
```

## GOOD

```sass
// false when $x is null or false
.card
  @if $x
    color: red
```

```sass
// true when $x is null or false
@if not $x
  @warn "x is not set"
```

```sass
// a comparison with false is accepted
@if $x == false
  @error "x was explicitly set to false"
```

```sass
// a comparison of numbers
.card
  @if $x > 0
    margin-top: $x
```

```sass
// two conditions
.card
  @if $x and $y
    border: $x solid $y
```

```sass
// a check of the type
@use "sass:meta"

.card
  @if meta.type-of($x) == "number"
    font-size: $x * 1px
```
