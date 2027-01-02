# sass/no-color-literals

Disallow color literals (hex, named colors, rgb/hsl) used directly in property declarations. Colors
should be stored in variables.

**Default**: `true`
**Fixable**: No

## Why?

Hard-coded color values scattered across stylesheets make themes difficult to maintain. When a brand
color changes, you must hunt through every file for every occurrence of `#336699` or `red`. If
colors are stored in variables (or a design-token map), a single change propagates everywhere:

```sass
// Hard-coded — change requires find-and-replace across the whole project
.header
  background: #336699

// Variable — one change updates every usage
$primary: #336699
.header
  background: $primary
```

This rule flags color literals in property declarations so they are caught during linting. Variable
assignments are allowed by default (`allowInVariables: true`), since that is where design tokens are
defined.

The report names the color alone, also in a value on several lines.

### Colors in a function

The rule reads the arguments of each function too:

- A hex color, `rgb()`, `rgba()`, `hsl()` and `hsla()` get a report in each function.
- A name such as `red` can also be a key, as in `map.get($palette, red)`. It gets a report only
  where it is a color for sure: in a gradient, `color-mix()`, `light-dark()`, `drop-shadow()`,
  `cross-fade()`, the functions of `sass:color`, and their global names, such as `darken()`.
- `if()` and `var()` return an argument, so the place of the call decides about a name. `red` gets a
  report in `color: if($dark, red, $a)`, and passes in `map.get($palette, if($dark, red, blue))`.
- The first value of `rgb()`, `rgba()`, `hsl()` and `hsla()` decides, or the value after `from`. The
  call passes when that value holds a variable, a function or an interpolation, or is an allowed
  color: `rgba($primary, 0.5)`, `rgb($r 0 0)`, `rgb(from var(--a) r g b)`. The other values decide
  nothing, so `rgb(0 0 0 / var(--alpha))` and `rgb(0, $g, $b)` get a report.
- The arguments of a function in a `mask` property pass, because a mask draws no color.
- A map, an operation such as `#036 + 1`, a value in parentheses, an interpolation and the new form
  `if(sass($dark): red; else: blue)` pass.
- The value of a custom property, such as `--line: #ccc`, passes. Sass reads it as text.

## Configuration

```json
{
  "sass/no-color-literals": true
}
```

With options:

```json
{
  "sass/no-color-literals": [
    true,
    {
      "allowInVariables": true,
      "allowInFunctions": false,
      "allowedColors": ["transparent", "currentColor", "inherit"]
    }
  ]
}
```

### Options

- **`allowInVariables`** (`boolean`, default: `true`) --
  Allow color literals in `$variable` assignments.
- **`allowInFunctions`** (`boolean`, default: `false`) --
  Allow color literals as function arguments. It allows `rgb()`, `rgba()`, `hsl()` and `hsla()` in
  a value too.
- **`allowedColors`** (`string[]`,
  default: `["transparent", "currentColor", "inherit"]`) --
  Colors exempt from the rule.

## BAD

```sass
// hex color in property declaration
.header
  background: #336699
```

```sass
// named color in property
.error
  color: red
```

```sass
// short hex color
.link
  color: #036
```

```sass
// rgb() function
.overlay
  background: rgb(0, 0, 0)
```

```sass
// hsl() function
.accent
  color: hsl(210, 100%, 50%)
```

```sass
// rgba() function
.modal-backdrop
  background: rgba(0, 0, 0, 0.5)
```

```sass
// a literal color with an alpha value from elsewhere
.shade
  background: rgb(0 0 0 / var(--alpha))
```

```sass
// color in shorthand property
.card
  border: 1px solid #ccc
```

```sass
// colors in the arguments of a function
@use "sass:color"

.banner
  background: linear-gradient(to right, red, #336699)
  color: color.adjust(#036, $lightness: 10%)
```

## GOOD

```sass
// variable reference instead of literal
$primary: #036

.link
  color: $primary
```

```sass
// color literals in variable assignments (allowInVariables: true)
$error-color: red
$primary: #336699
$overlay-bg: rgba(0, 0, 0, 0.5)
```

```sass
// allowed colors (transparent, currentColor, inherit)
.hidden
  color: transparent

.icon
  fill: currentColor

.reset
  color: inherit
```

```sass
// namespaced function with variables
@use "sass:color"
$primary: #036

.adjusted
  color: color.adjust($primary, $lightness: -10%)
```

```sass
// the color comes from a variable
$primary: #036

.overlay
  background: linear-gradient(rgba($primary, 0.5), $primary)
```

```sass
// design token map — colors in variable assignment
@use "sass:map"

$colors: (primary: #036, error: red, success: green)

.link
  color: map.get($colors, error)
```
