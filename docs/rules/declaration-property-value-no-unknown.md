# sass/declaration-property-value-no-unknown

Disallow unknown values for properties. A value with a Sass expression stays silent.

**Default**: `true`
**Fixable**: No

## Why?

A misspelled value compiles without an error, and the browser drops the declaration:

```sass
.card
  display: blok
```

The core rule `declaration-property-value-no-unknown` finds such a value in CSS. On `.sass` it
reports valid code too:

- A nested property parent, such as `font:`, has an empty value.
- sass-parser turns a named color into hex before the rule reads it.
- A Sass expression, such as `1px + 2px` or `math.div(100%, 3)`, is no CSS value.

This rule runs the same core rule on a CSS view of the file. Each declaration of the view carries
its full name and its value as written. The rule reports at the value, and names the full
property.

## Configuration

```json
{
  "sass/declaration-property-value-no-unknown": true
}
```

The rule takes the secondary option `ignoreProperties` of the core rule
[`declaration-property-value-no-unknown`](https://stylelint.io/user-guide/rules/declaration-property-value-no-unknown):

| Option             | Value                                | Effect                             |
| ------------------ | ------------------------------------ | ---------------------------------- |
| `ignoreProperties` | `{ "property": "value or /regex/" }` | Accepts these values of a property |

```json
{
  "sass/declaration-property-value-no-unknown": [
    true,
    { "ignoreProperties": { "font-size": "/^huge/" } }
  ]
}
```

### Extending the CSS grammar

`languageOptions.syntax` of the Stylelint configuration extends or replaces the grammar of a
property or of a type, for this rule and for every other rule:

```json
{
  "languageOptions": {
    "syntax": {
      "properties": { "size": "<length-percentage>{1,2}" },
      "types": { "my-size": "small | large" }
    }
  }
}
```

The options `propertiesSyntax` and `typesSyntax` of older Stylelint versions are invalid options
of this rule. Stylelint 18 removed them from the core rule.

## What the rule skips

A value that Sass evaluates:

- A variable or interpolation: `$gap`, `calc(100% - #{$gap})`.
- A function that CSS lacks: `math.div(100%, 3)`, `map-get($map, key)`, `double($gap)`.
  - [`sass/function-no-unknown`](function-no-unknown.md) reports a misspelled name, such as
    `clac(1px)`.
  - [`sass/no-global-function-names`](no-global-function-names.md) reports a global Sass function,
    also `darken(red, 10%)`, which Dart Sass 2 writes to the CSS as text.
- A Sass call of a CSS filter name on a color: `invert(red)`, `grayscale(#369)`.
- An operator outside a CSS math function: `1px + 2px`, `10px * 2`.
- Parentheses outside a function: `(1px + 2px)`.
- A subtraction with no spaces: `10px-2px`, `20-5`, `calc(10px)-2px`. An identifier such as
  `red-blue` is one word, and it is checked.
- A slash with a math function on one side: `min(10px, 5px)/2`. Dart Sass 1 divides there, and Dart
  Sass 2 writes `5px / 2`. [`sass/no-slash-division`](no-slash-division.md) reports it. A slash
  between two plain values is the CSS slash, and it is checked: `font: 12px/1.5 serif`.
- A sign before a space, a function or another sign: `- 2px`, `+calc(2px)`, `-+2px`. A sign
  that touches a number is part of the number, and it is checked: `-2px`.

A value with one such part is skipped whole: in `1px soild $color`, `soild` passes.

### Legacy color calls

Sass evaluates a color call with commas: `rgba(red, 0.5)`, `hsl(120, 50%, 50%)`,
`rgb(10%, 20, 30)`. It writes a valid color, or it stops with an error: Dart Sass 2 stops at
`hsl(120, 50, 50)`, and Dart Sass 1 adds the `%`. So the rule reads a color in place of the
call, and checks each other part of the value:

- `border: 1px solid rgba(red, 0.5)` passes.
- `border: 1px soild rgba(red, 0.5)` is reported at `soild`.
- `width: rgba(red, 0.5)` is reported at the call, because `width` takes no color.
- `RGBA(#fff, 0.5)` is reported, because Sass knows the lower-case names alone.
- `rgba(var(--rgb), 0.5)` stays as written in the CSS, so the core rule reads the whole value as
  it does in a CSS file.

### Other skipped declarations

The rule also skips a custom property with no registered syntax, a declaration with an
interpolated name, a Sass variable, and every declaration inside `@keyframes`, as the core rule
does.

### Functions of the stylesheet

A function can carry the name of a CSS function, such as `color()` or `scale()`:

- A call of a function that the file declares with `@function` is a Sass call. Sass reads `_`
  as `-` in a name, and so does the rule.
- In a file with `@use ... as *` or `@import`, a function can come from the loaded file. There,
  the rule stays silent on each rejected value that holds a function call.
- Known limit: a partial that gets its functions from the file that imports it has neither
  mark. Give such a call a namespace, or name the property in `ignoreProperties`.

### Mixins that land in `@font-face` or `@page`

In a mixin body and in the content block of an include, a value that fits the descriptor of that
name passes: `font-weight: 100 900` is a range in `@font-face`.

The body of a mixin that the same file includes inside a nested property is read with the
joined name: with `@include m` under `tab:`, `size: 4` in the body of `m` is `tab-size: 4`, and
it passes. The same holds for the content block of an include, when the mixin of the same file
has `@content` under `tab:`.

A short name that is a property too, such as `width` or `top`, is checked as that property. Its
value also passes when it fits a joined name: `width: thin` fits `border-width`.

Known limit: the rule reads one file. In a mixin body that another file includes inside a nested
property, `size: 4` is reported. Name the property in `ignoreProperties` there.

## What the rule reports that may surprise

- A nested property parent with a partial shorthand: `font: 12px` with `family: serif` under it
  compiles to `font: 12px` and `font-family: serif`, and `font: 12px` is no valid CSS.
- A `;` at the end of a declaration ends the value: `display: blok;` is reported for `blok`.
- A value on several lines is one value, inside brackets and after an operator at the end of a
  line. A report sits on the part that the core rule rejects,
  on the line of that part. `stylelint-disable-next-line` above the declaration covers its
  first line.

## Disable comments

A disable comment names this rule: `sass/declaration-property-value-no-unknown`. A comment for
the core name `declaration-property-value-no-unknown` has no effect on this rule.

## BAD

```sass
.card
  // misspelled keyword
  display: blok
```

```sass
.card
  font:
    // font-size takes no unit named pxx
    size: 12pxx
```

```sass
.card
  // margin takes lengths, and 1 has no unit
  margin: 0 auto 1
    // margin-left takes no color
    left: red
```

## GOOD

```sass
.card
  display: block
  font:
    family: sans-serif
    size: 12px
```

```sass
@use "sass:color"
@use "sass:math"

.card
  // Sass evaluates each of these values
  width: $gap * 2
  height: math.div(100%, 3)
  color: color.adjust(red, $lightness: -10%)
  border: 1px solid rgba($color, 0.5)
```
