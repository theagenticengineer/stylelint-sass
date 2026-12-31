# sass/property-no-unknown

Disallow unknown properties. A child of a Sass nested property is read by its full name.

**Default**: `true`
**Fixable**: No

## Why?

A misspelled property name compiles without an error, and the browser drops the declaration:

```sass
.card
  colr: red
```

Sass nested properties write one name in two parts. `size` under `font:` compiles to
`font-size`:

```sass
.card
  font:
    family: sans-serif
    size: 12px
```

The core rule `property-no-unknown` reads each part alone, so it reports `family` and `size`.
This rule runs the same core rule on a CSS view of the file, where each declaration carries its
full name. It reports at the name as written, and the message gives the full name.

## Configuration

```json
{
  "sass/property-no-unknown": true
}
```

The rule takes the secondary options of the core rule
[`property-no-unknown`](https://stylelint.io/user-guide/rules/property-no-unknown):

| Option             | Value                | Effect                                             |
| ------------------ | -------------------- | -------------------------------------------------- |
| `ignoreProperties` | strings, `"/regex/"` | Accepts these full names, such as `font-smoothing` |
| `ignoreSelectors`  | strings, `"/regex/"` | Accepts every property under these selectors       |
| `ignoreAtRules`    | strings, `"/regex/"` | Accepts every property under these at-rules        |
| `checkPrefixed`    | `true`               | Checks vendor-prefixed properties too              |

```json
{
  "sass/property-no-unknown": [true, { "ignoreSelectors": [":export"] }]
}
```

`ignoreAtRules` takes CSS at-rules and Sass at-rules, such as `mixin` and `include`.

`ignoreSelectors` reads the selector of the Sass rule around the declaration, also through `@if`
and `@each`. A mixin body has no selector, so no entry matches it.

## What the rule skips

- A name with interpolation, such as `margin-#{$side}`, and every child under such a parent.
- A custom property, such as `--my-token`.
- A Sass variable, such as `$gap`.
- A vendor-prefixed property, such as `-webkit-box-shadow`, unless `checkPrefixed` is `true`.
- A descriptor of a CSS at-rule, such as `font-display` in `@font-face`.
- A descriptor in a mixin body or in the content block of an include, such as `src`, `size` or
  `syntax`. The block can land in `@font-face`, `@page`, `@counter-style`, `@property` or
  another at-rule that takes descriptors. A name that is no property and no descriptor, such as
  `colr`, is reported there.
- The last part of a property name in the body of a mixin that the same file includes inside a
  nested property. Sass joins the names there: with `@include m` under `font:`, `family` in the
  body of `m` is `font-family`. The same holds for the content block of an include, when the
  mixin of the same file has `@content` under `font:`. The joined name is checked, so `radius`
  is reported there.
- Every declaration inside `@keyframes`, as the core rule does.

A Sass block inside a nested property keeps the name of the property: `family` under `@if`
under `font:` is checked as `font-family`. A `;` at the end of a declaration ends its value.

## Limit

The rule reads one file. A mixin body that another file includes inside a nested property is
checked by its own names, so `family` is reported there. Name such parts in `ignoreProperties`,
or include the mixin inside a nested property in the same file.

`meta.apply()` and `meta.load-css()` take a mixin or a file as a value, so the rule does not see
them as an include. With `@include meta.apply(meta.get-mixin("m"))` under `font:`, `family` in the
body of `m` is reported.

A mixin can stand both in a nested property and in a style rule. Each part that is right in one
of the two places passes in both: with `@include m` under `font:` and in `.a`, `family` in the
body of `m` passes, and `.a` gets the unknown property `family`.

## Disable comments

A disable comment names this rule: `// stylelint-disable-next-line sass/property-no-unknown`. A
comment for the core name `property-no-unknown` has no effect on this rule, and
`reportNeedlessDisables` reports it.

## BAD

```sass
.card
  // misspelled property
  colr: red
```

```sass
.card
  font:
    // compiles to the unknown property font-sise
    sise: 12px
```

```sass
.card
  margin: 0
    // compiles to the unknown property margin-lft
    lft: 1px
```

```sass
=box
  // a mixin body is checked too
  widht: 1px
```

## GOOD

```sass
.card
  color: red
  font:
    family: sans-serif
    size: 12px
  margin: 0
    left: 1px
```

```sass
.card
  // interpolated names, custom properties and vendor prefixes pass
  margin-#{$side}: 1px
  --my-token: 1px
  -webkit-box-shadow: none
```

```sass
@font-face
  font-family: "Example"
  font-display: swap
```
