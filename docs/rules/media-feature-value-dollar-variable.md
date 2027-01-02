# sass/media-feature-value-dollar-variable

Require or disallow a Sass variable as the value of a media feature.

**Default**: off (opt-in)
**Fixable**: No

## Why?

A breakpoint such as `900px` comes back in many media queries. With a variable, the number has a
name and one place to change. Other projects want to read the number in the query itself. This rule
holds a project to one form.

## Configuration

```json
{
  "sass/media-feature-value-dollar-variable": "always"
}
```

### Options

- `"always"`: each value is one variable, such as `$wide`, `config.$wide` or `#{$wide}`.
- `"never"`: no value reads a variable, also in an operation such as `$wide + 1px`.
- `ignore: ["keywords"]`, for `"always"`: a keyword passes, such as `landscape`.

```json
{
  "sass/media-feature-value-dollar-variable": ["always", { "ignore": ["keywords"] }]
}
```

[`sass/no-dollar-variables`](no-dollar-variables.md) allows no new variable in the file. Next to
it, use `"never"`, or read the variable of a module that the rule does not check.

## How to repair a report

With `"always"`, give the value a variable with a name that the project does not use yet:

- **A plain value**, such as `900px`: declare the variable at the top of the file below its loads,
  or in the module that holds the breakpoints, as `$wide: 900px !default`.
- **A value that reads a variable or calls a function**, such as `$size + 1px` or `em(40)`: declare
  the new variable on the line above the `@media`, in the same block. In the query, write its name
  alone.
- **The same value, with a nested rule above the `@media`.** `sass/declarations-before-nesting` of
  `recommended` reports a variable there. Declare it above that nested rule, when nothing between
  the two lines changes a variable that the value reads. In another case, keep the value and put
  `// stylelint-disable-next-line sass/media-feature-value-dollar-variable` above the query.

With `"never"`, look at the values that the CSS shows:

- **One value.** Write it: `$wide` in `(min-width: $wide)` becomes `900px`. When many files need one
  breakpoint, write a mixin for it, with the query around `@content`.
- **Several values, from the parameter of a mixin.** Write one mixin for each breakpoint.
  `=from($w)` becomes `=from-small` with `600px` in its query and `=from-wide` with `900px`. Each `@include`
  takes the one with its value.
- **Several values, from a loop or an `@if`.** Write one query for each value, with a copy of the
  block under it.
- **A value that the users of a library pass**, as a parameter or as a setting with `!default`. The
  query needs the variable. Put
  `// stylelint-disable-next-line sass/media-feature-value-dollar-variable` above it.

A breakpoint with a mixin of its own:

```sass
=from-wide
  @media (min-width: 900px)
    @content

.card
  +from-wide
    padding: 8px
```

## What the rule reads

The rule reads each value of a `@media` query: the part after the colon, and each side of a range,
such as `400px` and `700px` in `(400px <= width <= 700px)`. These pass:

- A `$` in a string or in a comment. It is no variable.
- With `"never"`, the name of an argument, such as `$size` in `em($size: 40)`.
- With `"always"`, a value with a `/`, such as `(aspect-ratio: 16/9)`. In a variable, Dart Sass 1
  divides the two numbers, and the CSS changes.
- With `"always"`, a range where no side is the plain name of a feature. The rule cannot tell which
  side is the value.

Known limits:

- A query that comes whole from an interpolation, such as `@media #{$query}`, has no value to read.
- `@import`, `@container` and `@supports` have conditions too. The rule reads `@media` alone.
- Sass writes `@MEDIA` in capitals to the CSS as it stands, so the rule passes it.

## BAD

The examples show `"always"`.

```sass
.card
  @media (min-width: 900px)
    padding: 8px
```

```sass
@media (400px <= width <= 700px)
  .card
    padding: 8px
```

```sass
// with ignore: ["keywords"]
@media (orientation: landscape) and (min-width: 900px)
  .card
    padding: 8px
```

## GOOD

```sass
@use "config"

.card
  @media (min-width: config.$wide)
    padding: 8px
```

```sass
@use "config"

@media (config.$narrow <= width <= config.$wide)
  .card
    padding: 8px
```

```sass
// with ignore: ["keywords"]
@use "config"

@media (orientation: landscape) and (min-width: config.$wide)
  .card
    padding: 8px
```

```sass
=box($size)
  $wide: $size + 1px
  padding: 8px
  &:hover
    padding: 4px
  @media (min-width: $wide)
    padding: $size
```

```sass
=from($width)
  @media (min-width: $width)
    @content
```
