# sass/function-if-no-legacy-syntax

Disallow the old syntax of `if()`, with commas between the arguments.

**Default**: `true`
**Fixable**: No

## Why?

`if($condition, $if-true, $if-false)` picks one of two values. CSS now has its own `if()`, with
conditions such as `media()` and `style()`. Dart Sass 1.95.0 reads that syntax too, and adds
`sass()` for a condition that Sass computes: `if(sass($wide): 8px; else: 4px)`.

From that version on, the old syntax gives the
[`if-function`](https://sass-lang.com/d/if-function) deprecation, in Dart Sass 1 and in Dart Sass 2.

## Before you turn it on

The new syntax needs two versions:

- **Dart Sass 1.95.0 or later,** to compile. 1.94 stops with an error there.
- **sass-parser 0.4.38 or later,** to lint. An older version can stop at the old syntax or at the new
  syntax.

While the project, or a package that loads your files, compiles with an older version, turn the rule
off:

```json
{
  "sass/function-if-no-legacy-syntax": null
}
```

## How to repair it

| Old syntax                      | New syntax                                    |
| ------------------------------- | --------------------------------------------- |
| `if($a, 1px, 2px)`              | `if(sass($a): 1px; else: 2px)`                |
| `if(not $a, 1px, 2px)`          | `if(sass(not $a): 1px; else: 2px)`            |
| `if($a, 1px, null)`             | `if(sass($a): 1px)`                           |
| `if($a, 1px, if($b, 2px, 3px))` | `if(sass($a): 1px; sass($b): 2px; else: 3px)` |

Some places need more care:

- **The math functions of CSS, such as `calc()`, `min()`, `clamp()`, `round()` and `abs()`:** Sass
  stops with an error for the new syntax inside them. Give the value to a variable first, and write
  `calc(100% - $gap)`. The functions of `sass:math`, such as `math.round()`, take the new syntax.
- **A list of arguments:** `if($values...)` has no new syntax. Write each value out.
- **A division with `/`:** in a property, Dart Sass 1 gives `3px` for `if($a, 6px/2, 1px)`, and
  `6px/2` for `if(sass($a): 6px/2; else: 1px)`. Write `math.div(6px, 2)`.
- **A value with one `=`:** the new syntax stops with an error at `a=b`. Write
  `string.unquote("a=b")`.

The rule has no autofix because of these places.

## Configuration

```json
{
  "sass/function-if-no-legacy-syntax": true
}
```

## What the rule reads

Each call of `if()` with the old syntax: in a value, a variable, an argument, a condition, a map or
`#{}`. The report marks the name of the function.

- A function `if` of the project gets the report too. Sass runs its own `if()` for the old syntax, also
  after `@function if` and after `@use "tools" as *`. Give the function another name.
- `tools.if()`, with a namespace, passes.
- `if()` with `sass()`, `media()`, `supports()`, `style()` or `else` passes, and so does the text of
  a string, a comment and a custom property.

`meta.call(meta.get-function("if"), $a, 1px, 2px)` passes: Dart Sass gives no warning there.

## Known limit

Dart Sass warns about an old call in the text of another function of a condition, and the rule gives
no report there: `if(test(if($a, 1px, 2px)): 1px; else: 2px)`.

## BAD

```sass
$wide: true

.card
  padding: if($wide, 8px, 4px)
```

```sass
$gap: null

.card
  margin: if(not $gap, 0, $gap)
```

## GOOD

```sass
$wide: true

.card
  padding: if(sass($wide): 8px; else: 4px)
```

```sass
$wide: true
$gap: if(sass($wide): 8px; else: 4px)

.card
  width: calc(100% - $gap)
```

```sass
.card
  padding: if(media(print): 0; else: 8px)
```
