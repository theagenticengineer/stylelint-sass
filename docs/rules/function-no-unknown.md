# sass/function-no-unknown

Disallow a call of a function that neither CSS nor Sass nor the file defines.

**Default**: `true`
**Fixable**: No

## Why?

Sass writes an unknown call to the CSS as it is. So `width: clac(1px)` compiles with no error, and
the browser drops the declaration.

The core rule `function-no-unknown` knows the CSS functions alone, so it reports each `@function`
of the stylesheet. This rule asks the core rule about each name that Sass does not know, and
`recommended` turns the core rule off.

## Configuration

```json
{
  "sass/function-no-unknown": true
}
```

### `ignoreFunctions: ["/regex/", /regex/, "string"]`

A name, or a pattern, of functions that another tool or another file defines, such as `v-bind()`
of Vue. A call with a
namespace matches as it is written: `lib.gap`.

```json
{
  "sass/function-no-unknown": [true, { "ignoreFunctions": ["theme", "v-bind", "/^my-/"] }]
}
```

## What the rule reads

- Each Sass expression: a value, a variable, a map, an argument, a default, `@return`, `@if` and
  an interpolation.
- The text that Sass writes as it is: a custom property, `element()`, `-webkit-calc()`. There,
  `sass()` inside the CSS `if()` is unknown too, because the browser reads it.

## What the rule knows

- The CSS functions of the installed Stylelint, in any letter case, each vendor prefix, and each
  plain CSS function such as `--gap()`. The rule adds the functions that the list of Stylelint 17
  lacks, such as `tech()` and `inherit()`.
- The global Sass functions of Dart Sass 1, in lower case, as Sass reads them.
- Each `@function` of the file. Sass reads `_` as `-`, so `my_gap()` calls `my-gap`.
- The functions of a `sass:` module that `as *` loads.
- Each call with the namespace of a loaded module. Sass itself stops at an unknown member.

A call with a namespace that no `@use` of the file loads is reported.

Dart Sass 2 removed 16 global functions, and writes a call of one to the CSS as text, with no error
and no warning:

- 15 functions that read or change a channel of a color, such as `red()` and `darken()`.
- `feature-exists()`.

This rule stays silent on them. [`sass/no-global-function-names`](no-global-function-names.md) lists
them, reports each call and names the replacement, so one call gets one report.

## What the rule skips

- The whole file, when a name can come from another file: `@use "lib" as *`, or `@import` of a
  Sass file.
- A name with interpolation: `foo-#{$x}()`.
- `@supports`, which asks for a value that a browser may not know, and `progid:` filters.
- A Sass call in a custom property with no `#{}`.
  [`sass/function-no-missing-interpolation-in-custom-property`](function-no-missing-interpolation-in-custom-property.md)
  reports it.

Known limit: a partial that gets its functions from the file that imports it holds no sign of
them. In a project on `@import`, each call of a function of another partial is reported. Load the
functions with `@use`, list them in `ignoreFunctions`, or turn the rule off with `null`.

## Disable comments

A disable comment names this rule:
`sass/function-no-unknown`.
A comment for the core name has no effect on this rule.

## BAD

```sass
.card
  // misspelled calc()
  width: clac(100% - 1px)
```

```sass
@function gap($n)
  @return $n * 4px

.card
  margin: gpa(2)
```

```sass
// no @use loads math
.card
  width: math.div(100%, 3)
```

## GOOD

```sass
@use "sass:math"

@function gap($n)
  @return $n * 4px

.card
  margin: gap(2)
  width: math.div(100%, 3)
  height: calc(100% - 1px)
```
