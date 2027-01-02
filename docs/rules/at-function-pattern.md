# sass/at-function-pattern

`@function` defines a reusable computation that takes arguments and returns a value via `@return`.
Unlike mixins (which output CSS), functions produce values you can use in any expression — property
values, variable assignments, other function calls, etc.

```sass
@use "sass:math"

@function to-rem($px)
  @return math.div($px, 16) * 1rem

body
  font-size: to-rem(18)  // 1.125rem
```

This rule enforces a naming pattern for the `@function` names of Sass. Default enforces
`kebab-case`.

**Default**: `/^[-_]?[a-z][a-z0-9]*(-[a-z0-9]+)*$/`
**Fixable**: No

## Why?

Sass functions are pure computations — they take arguments, return a value, and produce no CSS output
on their own. They appear inline in property values, variable assignments, and other expressions, so
their names are highly visible:

```sass
.modal
  font-size: to-rem(18)
  padding: spacing(2)
  z-index: z-index-above($modal)
```

Inconsistent naming conventions (`toRem`, `ToRem`, `to_rem`) make functions harder to recognize in
expressions and harder to discover across a project. Enforcing a single pattern (kebab-case by
default) aligns function names with CSS's own naming style and ensures a predictable API.

Sass normalizes underscores to hyphens in identifiers, so `@function to_rem` and `@function to-rem`
refer to the same function. The default pattern uses `-` to match this normalization.

## Configuration

```json
{
  "sass/at-function-pattern": ["/^[-_]?[a-z][a-z0-9]*(-[a-z0-9]+)*$/"]
}
```

`true` selects the default pattern:

```json
{
  "sass/at-function-pattern": true
}
```

## Private members

Sass reads one leading `-` or `_` as the mark of a private member: `@use` hides the member from
other files. The default pattern accepts that prefix, so `@function -double` and
`@function _double` pass:

```sass
@function -double($n)
  @return $n * 2

@function _double($n)
  @return $n * 2
```

Two leading prefixes, such as `__double`, are reported. The parser writes each underscore as a
hyphen, so the report prints the name `--double`.

## Functions of CSS

The rule reads the functions of Sass. CSS has functions of its own, and each name starts with `--`.
Sass writes them to the CSS, so they pass with each name and each pattern:

```sass
@function --double-gap(--size)
  result: calc(var(--size) * 2)
```

## Options

A regex pattern (string or RegExp) that the names of Sass functions must match. A function of CSS,
such as `--gap`, passes with each pattern.

An invalid regular expression and an empty pattern (`""`, `"/"`, `"//"`) are refused as an invalid
option.

## BAD

```sass
// camelCase
@use "sass:math"

@function toRem($px)
  @return math.div($px, 16) * 1rem
```

```sass
// PascalCase
@use "sass:math"

@function ToRem($px)
  @return math.div($px, 16) * 1rem
```

## GOOD

```sass
// kebab-case
@use "sass:math"

@function to-rem($px)
  @return math.div($px, 16) * 1rem
```

```sass
// Single word
@function spacing($multiplier)
  @return $multiplier * 8px
```

```sass
// Multi-word with hyphens
@function z-index-above($layer)
  @return $layer + 1
```

```sass
// A function of CSS
@function --doubleGap(--size)
  result: calc(var(--size) * 2)
```

## Notes

Sass treats `_` and `-` as interchangeable in identifiers. The parser normalizes all underscores to
hyphens, so `@function to_rem` is seen as `@function to-rem`. Custom patterns should use `-`, not
`_`.

## Custom configuration

Allow `camelCase` function names:

```json
{
  "sass/at-function-pattern": "/^[a-zA-Z][a-zA-Z0-9]*$/"
}
```
