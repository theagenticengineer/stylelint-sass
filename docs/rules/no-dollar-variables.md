# sass/no-dollar-variables

Disallow the declaration of a Sass variable.

**Default**: off (opt-in)
**Fixable**: No

## Why?

Some projects keep each shared value in one place: a function, a custom property of CSS or a file
of design tokens. There, `$gap: 8px` opens a second place, and two files can hold two values of one
name. This rule holds a project to its one place.

## Configuration

```json
{
  "sass/no-dollar-variables": true
}
```

### Options

- `true`: no file declares a variable.
- `ignoreInside: ["at-rule"]`: a variable inside an at-rule passes, such as in a mixin, a function
  or an `@if`.
- `ignoreInside: ["if-else"]`: a variable inside an `@if` or an `@else` passes.
- `ignoreInsideAtRules: ["function", "/^mix/"]`: a variable passes inside each at-rule whose name
  is in the list or matches a pattern. Write the name with no `@`. The short form `=` has the name
  `mixin`, and `+` has the name `include`.

```json
{
  "sass/no-dollar-variables": [true, { "ignoreInsideAtRules": ["function"] }]
}
```

A rule can ask for the opposite. With this rule, set
[`sass/media-feature-value-dollar-variable`](media-feature-value-dollar-variable.md) to `"never"`.

## How to repair a report

Choose by the use of the variable. The first two forms give the same CSS when one line sets the
variable, and when its value is the same there and in each place that reads it. The value is another
one when it calls `random()`, or when a variable in it changes between the two lines.

- **One place reads it.** Write the value in that place, in parentheses: `$w: 10px + 2px` with
  `$w * 2` becomes `(10px + 2px) * 2`. Without them, Sass computes another value. A list with commas
  and a negative number need them too. Keep a space before them.
  - One number, one word, one string or one call can stand without parentheses, when no operator
    and no `/` stands next to it.
  - In a calculation, such as `calc()`, `min()` or `round()`, only an operation on numbers gets
    parentheses. A word and a `var()` stand there without them. `-$gap`, `10px % 3` and `url()` can
    stop Sass there, so let a function return them.
  - `pi`, `e`, `infinity`, `-infinity` and `nan` are numbers when they stand in a calculation, and
    text when a variable holds them. `calc($w * 1px)` with `$w: pi` is `calc(pi * 1px)` in the CSS,
    and `calc(pi * 1px)` is `3.1415926536px` there. Let a function return them too.
- **Many places read it.** Let a function return it: `$brand: #036` becomes `@function brand()`
  with `@return #036`, and each `$brand` becomes `brand()`. In another file, `config.$brand`
  becomes `config.brand()`.
  - Write the function at the root, above the first call. Sass writes a call above it to the CSS as
    text.
  - Choose a name that no function of CSS, of Sass or of the file has.
  - Keep a space before the call. After a `-`, put it in parentheses, as in `-(gap())`.
- **The value depends on a parameter or on a variable of its block.** Give the function that
  parameter: `$half: $size * 0.5` becomes `half($size)`.
- **Several lines set it**, as in an `@if`. Write a function with the `@if` in it, and one `@return`
  for each value.
- **It holds `&`**, such as `$root: &`. In a nested rule and in a function, `&` is another selector.
  - Write the whole outer selector by name: in `.card`, `#{$root}__title` becomes `.card__title`. In
    `.card` inside `.list`, it becomes `.list .card__title`. A function of `sass:selector` takes it
    as a string, `".list .card"`.
  - In a file that an `@import` inside a rule loads, the selector of that rule is a part of the
    outer selector too.
  - In a mixin, the outer selector is another one for each `@include`. Give the mixin a parameter
    for it, `=box($root)`, and write `+box(".card")`.
- **It counts the steps of a `@while`**, one by one. `@while $i <= 3` becomes
  `@for $i from 1 through 3`, and `to 3` takes the place of `through 3` for `$i < 3`. A `@for`
  counts down when its end is below its start. Put an `@if` around it where the `@while` can have
  no step. The two loops are equal when all of these are true:
  - The line that sets the start of `$i` stands directly above the loop, in the same block. Above
    an outer loop, or outside a mixin, it runs once, and a `@for` starts again each time.
  - `$i` starts at a whole number, and the end is a whole number that the body does not change.
  - The last line of the body is the only one that changes `$i`.
  - Only the lines of the loop read `$i`. A mixin outside the loop that reads it stops Sass.

  Keep the variable in each other case, and turn the rule off for its lines.

- **The body of a function needs it.** Keep it, with `ignoreInsideAtRules: ["function"]`.

These forms need a decision of the project:

- A variable with `!default` is a setting of a module. Each `@use "config" with ($gap: 3px)` stops
  Sass when the variable goes away.
- A custom property, such as `--gap: 8px` with `var(--gap)`, gives other CSS. The browser reads the
  value, and Sass can no longer compute with it.

## What the rule reads

The rule reads each declaration, at the root and in each block, with and without `!default` or
`!global`. These pass:

- A parameter, such as `$size` in `=box($size)`, and a named argument.
- The variable of a loop, such as `$i` in `@each $i in a, b`.
- The setting of a module in `@use "config" with ($gap: 3px)`.
- `config.$gap: 3px`. It declares nothing new, and
  [`sass/dollar-variable-no-namespaced-assignment`](dollar-variable-no-namespaced-assignment.md)
  reports it.

## BAD

```sass
$brand: #036

.card
  color: $brand
```

```sass
=box($size)
  $half: $size * 0.5
  padding: $half
```

```sass
// with ignoreInsideAtRules: ["function"]
@function double($size)
  $result: $size * 2
  @return $result

=box($size)
  $gap: double($size)
  padding: $gap
```

## GOOD

```sass
@function brand()
  @return #036

.card
  color: brand()
```

```sass
@function half($size)
  @return $size * 0.5

=box($size)
  padding: half($size)
```

```sass
// with ignoreInsideAtRules: ["function"]
@function double($size)
  $result: $size * 2
  @return $result

=box($size)
  padding: double($size)
```

```sass
@use "config" with ($gap: 3px)

.card
  padding: config.$gap
```
