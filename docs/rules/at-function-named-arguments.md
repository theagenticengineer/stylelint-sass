# sass/at-function-named-arguments

Require or disallow names for the arguments of a call of a Sass function.

**Default**: off (opt-in)
**Fixable**: No

## Why?

`column(2, 12, true)` shows no reader what `true` means. `column($count: 2, $of: 12, $gap: true)`
does. A project with short parameter lists can prefer the form with no names. The rule keeps one of
the two forms.

## Configuration

```json
{
  "sass/at-function-named-arguments": ["always", { "ignoreFunctions": ["math.div", "/^map\\./"] }]
}
```

### Options

- `"always"`: each argument needs the name of its parameter.
- `"never"`: an argument has no name where its position alone gives the same call.

The rule reads the calls of the functions of the same file and of Sass. A call of a function of another
file passes.

### Secondary options

- `ignore: ["single-argument"]`: pass each call with one argument.
- `ignoreFunctions`: a list of names and patterns. The rule passes each call of these functions.
  - `"column"`: the function `column()`, with any namespace. `"div"` finds `math.div()` too.
  - `"math.div"`: the function of the module `sass:math`, also as `m.div()` after
    `@use "sass:math" as m`, and as `div()` after `as *`.
  - `"/^map\\./"`: a regular expression between slashes, with flags after the second slash. In a
    JavaScript configuration, `/^map\./` works too.

Sass reads `my_gap` and `my-gap` as one name, and so does an entry with a name. A pattern reads the
name as the file writes it, and also with `-` for each `_`: `"/^my-/"` finds `my_gap()`, and
`"/^my_/"` misses `my-gap()`. A pattern also reads the name with its Sass module: `"/^math\\./"` finds
`m.div()` after `@use "sass:math" as m`.

## How to repair a report

Repair all the reported arguments of a call in one edit, because Sass stops at a value with no name
after a named argument.

- With `"always"`, write the name of the message before the argument: `column(2)` becomes
  `column($count: 2)`.
- With `"never"`, remove the name and the colon: `column($count: 2)` becomes `column(2)`.

## What the rule reads

The rule reads a call in each place that Sass evaluates: a value, a Sass variable, the values of an
at-rule, an argument and an interpolation. It knows the parameters of these functions:

- A function that stands above the call, at the root of the same file. Its name can be a name of CSS
  too, such as `scale()`.
- The functions of the modules of Sass, such as `math.div()`. After `@use "sass:math" as *`, `round()`
  is a function of the module too.
- The global functions that both Dart Sass 1 and Dart Sass 2 run, such as `map-get()`.

With `"never"`, these names pass, because the value needs them:

- A name after a parameter that the call leaves out, such as `$method` in
  `color.mix(red, blue, $method: oklch)`.
- A name in another order than the parameters, and each name after it. Sass computes the arguments in
  the order of the call.
- A name that only a rest parameter takes, such as `$lightness` in
  `color.adjust($color, $lightness: 5%)`.
- Each name in a call with a rest argument, such as `column($count: 2, $rest...)`. Where `$rest` holds
  the name `$count` too, Sass takes that value. With no name on `2`, Sass stops.

With `"always"`, these calls pass:

- A call with a rest argument, such as `column(2, $rest...)`. With a name on `2`, the first value of
  `$rest` goes to the same parameter.
- A call with more arguments than named parameters, such as `map.get($map, "a", "b")` and
  `math.max(1px, 2px)`.

Known limits:

- A call passes when the file does not show one definition for sure: a function of another file, two
  functions with one name, a function in a block, a function below the call, and an `@import` between
  the definition and the call or below it.
- A file that loads this one with `@import` can define a function of this file again. A call in another
  function or mixin of this file then reaches the new definition, which can have other names. Such a
  file can also define a global function of Sass, such as `percentage($x)` above `@import "kid"`. Each
  call of `percentage()` in `kid` then reaches that function.
- A global function of Sass passes in a file with an `@import` or with `@use "helpers" as *`.
- A global function of Sass passes when CSS has its name too, such as `round()` and `invert()`. So do
  `if()`, and `darken()` and the other global functions that Dart Sass 2 removed.
- `color.hwb()` passes, because it has two lists of parameters.
- A custom property and the text of `@container` hold text, so a call passes there outside `#{ }`.
- In a tree of `postcss-scss`, each call passes, because that parser gives no expressions.

## BAD

With `"never"`:

```sass
@function column($count, $of: 12)
  @return calc(100% * $count / $of)

.card
  width: column($count: 2, $of: 6)
```

```sass
@use "sass:color"

.card
  color: color.adjust($color: red, $lightness: -5%)
```

## GOOD

With `"never"`:

```sass
@function column($count, $of: 12)
  @return calc(100% * $count / $of)

.card
  width: column(2, 6)
```

```sass
@use "sass:color"

.card
  color: color.adjust(red, $lightness: -5%)
```
