# sass/function-disallowed-list

Specify a list of disallowed Sass functions.

**Default**: off (opt-in)
**Fixable**: No

## Why?

A project can retire a function, such as a helper that has a new name, or `math.random()` in a build
that must give the same CSS each time. The list shows each call that is left.

The core rule `function-disallowed-list` reads declarations. This rule also reads the at-rules, such
as `@if`, `@return` and the arguments of an `@include`.

## Configuration

```json
{
  "sass/function-disallowed-list": ["old-rem", "math.random", "/^legacy-/"]
}
```

### Options

A name, a pattern, or a list of them:

- `"old-rem"`: the function `old-rem()`, with any namespace: `old-rem()` and `tools.old-rem()`.
- `"math.random"`: the function of the module `sass:math`, also as `m.random()` after
  `@use "sass:math" as m`, and as `random()` after `as *`. For a module of your own, the text before
  the dot is the namespace in the file.
- `"/^legacy-/"`: a regular expression between slashes, with flags after the second slash. In a
  JavaScript configuration, `/^legacy-/` works too.

Sass reads `old_rem` and `old-rem` as one name, and so does an entry with a name. A pattern reads the
name as the file writes it, and also with `-` for each `_`: `"/^my-/"` finds `my_gap()`, and
`"/^my_/"` misses `my-gap()`. A pattern also reads the name with its Sass module: `"/^math\\./"` finds
`m.random()` after `@use "sass:math" as m`.

## How to repair a report

Call the function that replaces the disallowed one.

## What the rule reads

The rule reads a call in a value, in a Sass variable, in the values of an at-rule and in an
interpolation, also in a `/* */` comment. It also reads a call in a custom property, which Sass
writes to the CSS as text.

These names pass:

- The name after `@function`, `@mixin`, `@include`, `=` and `+`. The arguments count.
- A name in a string or in a comment, outside `#{ }`.
- A function of CSS, such as `rgb()`, `-webkit-calc()` or `--my-function()`. List it in the core rule
  `function-disallowed-list`.

A name that CSS has too counts as a Sass function where Sass runs it in each case:

- The file defines the function.
- The call has a namespace, such as `color.scale()`, or `as *` loads its module. After
  `@use "sass:math" as *`, Sass runs `round()`, `max()` and `sin()` of the module.
- The global `random()` has no argument, or one argument with no `...` after it.

Each other global call of `abs()`, `alpha()`, `grayscale()`, `hsl()`, `hsla()`, `hwb()`, `if()`,
`invert()`, `max()`, `min()`, `opacity()`, `rgb()`, `rgba()`, `round()` and `saturate()` stays with
the core rule, because its arguments decide whether Sass or the browser runs it.

Known limits:

- A name that CSS has too, such as `scale()`, passes when another file defines it and the call has no
  namespace.
- The global name of a built-in function is a name of its own: list `"percentage"` beside
  `"math.percentage"`.
- The name in `meta.get-function("old-rem")` is a string, so it passes.
- The text of an at-rule that Sass writes as it is, such as `@container (width > old-rem(2))`, passes.

## BAD

With `["old-rem", "math.random"]`:

```sass
.card
  width: old-rem(16px)
```

```sass
@use "sass:math" as m

@if m.random() > 0.5
  .card
    color: red
```

## GOOD

With `["old-rem", "math.random"]`:

```sass
@use "sass:math"

.card
  width: math.div(16px, 16px) * 1rem
```
