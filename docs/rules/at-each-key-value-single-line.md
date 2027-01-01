# sass/at-each-key-value-single-line

Require `@each $key, $value in $map` where a loop over the keys reads each value.

**Default**: off (opt-in)
**Fixable**: No

## Why?

`@each` gives the key and the value of a map in one line. A loop over `map.keys()` with a
`map.get()` in it says the same in two steps, and names the map twice.

## Configuration

```json
{
  "sass/at-each-key-value-single-line": true
}
```

## How to repair a report

1. Choose the variable that holds `map.get($map, $key)`, and that the loop sets in one place.
2. Write it in the header, with the map alone: `@each $key, $value in $map`.
3. Remove the declaration of the variable.
4. Remove `@use "sass:map"` when nothing else in the file reads the module.

The key stays, so each other use of `$key` works as before.

## What the rule reads

The rule reads `map.keys()` and `map.get()`, with an alias, with `as *`, and by the old names
`map-keys()` and `map-get()`. It also reads named arguments, and a value in a nested rule, an `@if`
or a second loop. The report stands at the header, one for each loop.

These forms pass, because `@each $key, $value` gives other CSS or has no variable to replace:

- `map.get()` in a declaration of CSS, with no variable for the value.
- Another map or another key in `map.get()`, and a path of keys: `map.get($map, $key, "size")`.
- A variable that stands around the loop too. The loop changes it, and the header makes a new one.
- A variable that the loop sets in two places.
- A variable with the name of the key, or of a variable in the map.
- A map or a key that the loop changes, and a map that the file sets with `!global`.
- `$value: map.get($map, $key) !default` as a statement of the loop itself. The loop has one scope
  for all its turns, so Sass keeps the first value.
- A map from a function that is not of `sass:map`. It can give another map each time.
- A function of your own with the name `map-keys` or `map-get`.

Known limits:

- The rule needs the expressions of sass-parser. It gives no report with `postcss-scss`.
- A variable of another file, which `@import` or `@use "…" as *` brings in, can have the name of the
  value. The loop then changes that variable, and the header makes a new one.
- A statement above the declaration can read the value of the turn before. With the value in the
  header, it reads the value of its own turn.

## BAD

```sass
@use "sass:map"

$sizes: ("small": 8px, "large": 16px)

@each $name in map.keys($sizes)
  .gap-#{$name}
    $size: map.get($sizes, $name)
    gap: $size
```

```sass
@use "sass:map"

$sizes: ("small": 8px, "large": 16px)

@each $name in map.keys($sizes)
  $size: map.get($sizes, $name)
  @if $size > 8px
    .gap-#{$name}
      gap: $size
```

## GOOD

```sass
$sizes: ("small": 8px, "large": 16px)

@each $name, $size in $sizes
  .gap-#{$name}
    gap: $size
```

```sass
@use "sass:map"

$sizes: ("small": 8px, "large": 16px)

@each $name in map.keys($sizes)
  .gap-#{$name}
    gap: map.get($sizes, $name)
```
