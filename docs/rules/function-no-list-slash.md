# sass/function-no-list-slash

Disallow `list.slash()`, which Dart Sass 2 deprecates.

**Default**: off (opt-in)
**Fixable**: No

## Why?

`list.slash()` makes a list with a slash between the elements, for a property such as `grid-area` or
`font`. Dart Sass 1 has no shorter form for variables, because `$row / $column` is a division there.

In Dart Sass 2 the slash is a separator, so `$row / $column` makes the same list. The function gives
the `list-slash` deprecation there, and Dart Sass 3 removes it. With `$row: 4`:

| Sass                  | Dart Sass 1         | Dart Sass 2             |
| --------------------- | ------------------- | ----------------------- |
| `list.slash($row, 2)` | `4 / 2`             | `4 / 2`, with a warning |
| `$row / 2`            | `2`, with a warning | `4 / 2`                 |

## When to turn it on

Turn the rule on when the project compiles with Dart Sass 2 alone. While the project, or a package that
loads your files, still compiles with Dart Sass 1, leave the rule off.

[`sass/no-slash-division`](no-slash-division.md), which `recommended` turns on, reports
`$row / $column`, because Dart Sass 1 divides there. Choose one of these:

- Write `#{$row} / #{$column}` in a declaration. It passes both rules, and each version writes the
  slash to the CSS. A string loses its quotes. The result is text in Dart Sass 1, and a list in Dart
  Sass 2.
- Write `list.join((), ($row, $column), $separator: slash)` for a list. Both versions make the list
  of `list.slash($row, $column)` with no warning, and it passes both rules. It takes three values
  too: `list.join((), ($a, $b, $c), $separator: slash)`.
- Turn `sass/no-slash-division` off, and write `$row / $column`. Turn each division that the rule
  reports into a `math.div()` or a `calc()` first. After that, no rule reports a new division with `/`,
  and Dart Sass 2 can write wrong CSS for it with no error: `7px / 2` for `$gap / 2`.

`list.append($row, $column, $separator: slash)` fits a single value in `$row` alone. With the list
`span 3` in `$row`, it gives `span / 3 / 2`.

Two calls need more care:

- `list.slash($ratio...)` becomes `list.join((), $ratio, $separator: slash)`.
- A call inside a list that Sass reads again needs parentheses in Dart Sass 2:
  `700 list.slash($size, 2) serif` becomes `700 ($size / 2) serif`. Without them the CSS is the same,
  and the second element of the list is `2 serif`.

## Configuration

```json
{
  "sass/function-no-list-slash": true
}
```

## What the rule reads

Each call of `list.slash()`, under an alias of `sass:list` and with `as *`: in a value, a variable,
an argument, a map or `#{}`. The report names the function.

A function `slash()` of the file or of another module passes, and so does a call in a string, in a
comment and in the text of a custom property.

## Known limits

Dart Sass 2 warns about these calls too, and the rule gives no report on them:

- A call through a module of the project that forwards `sass:list`: `tools.slash(1, 2)`.
- A call through `meta.call(meta.get-function("slash", $module: "list"), 1, 2)`.

## BAD

```sass
@use "sass:list"

.card
  grid-area: list.slash(1, 3)
```

```sass
@use "sass:list"

$row: span 3
$column: 2

.card
  grid-area: list.slash($row, $column)
```

## GOOD

```sass
.card
  grid-area: 1 / 3
```

```sass
$row: span 3
$column: 2

.card
  grid-area: #{$row} / #{$column}
```

```sass
@use "sass:list"

$row: span 3
$column: 2
$area: list.join((), ($row, $column), $separator: slash)

.card
  grid-area: $area
```
