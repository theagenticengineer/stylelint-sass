# sass/declaration-block-no-duplicate-properties

Disallow a property that a declaration block holds twice.

**Default**: `[true, { "ignore": ["consecutive-duplicates-with-different-syntaxes"] }]`
**Fixable**: No

## Why?

The second declaration of a property replaces the first one. The first one is dead code, or a
value that the author meant to keep:

```sass
.card
  color: red
  top: 0
  color: blue
```

Sass nested properties hide the same mistake. `top` under `margin:` compiles to `margin-top`:

```sass
.card
  margin:
    top: 1px
  margin-top: 2px
```

The core rule `declaration-block-no-duplicate-properties` throws `Not yet implemented` on a
`.sass` file. This rule runs the core rule on a CSS view of the file. In the view, each child of
a nested property carries its full name, and `!important` comes from the source text.

The report sits on the declaration that loses: the earlier one, or the later one when the
earlier one is `!important`.

## Configuration

```json
{
  "sass/declaration-block-no-duplicate-properties": true
}
```

The secondary options are the options of the core rule.

### `ignore`

- `"consecutive-duplicates"`: accept two neighbours with one name.
- `"consecutive-duplicates-with-different-values"`: accept two neighbours with different values.
- `"consecutive-duplicates-with-different-syntaxes"`: accept two neighbours whose values have
  different syntaxes, such as a length and a keyword. `recommended` sets this value, as
  `stylelint-config-recommended` does for the core rule.
- `"consecutive-duplicates-with-same-prefixless-values"`: accept two neighbours whose values
  differ by a vendor prefix alone.

```json
{
  "sass/declaration-block-no-duplicate-properties": [
    true,
    { "ignore": ["consecutive-duplicates-with-different-values"] }
  ]
}
```

### `ignoreProperties`

A list of full property names, as strings or `/patterns/`:

```json
{
  "sass/declaration-block-no-duplicate-properties": [true, { "ignoreProperties": ["margin-top"] }]
}
```

## What counts as one block

- A rule, an at-rule with a block, a mixin, the content block of an include, and each branch of
  `@if`.
- A nested rule is a block of its own.
- A declaration with an interpolated name, such as `#{$p}: 1px`, is never a duplicate. It stands
  between its neighbours, so `ignore` reads the declarations before and after it as apart.

The rule skips a declaration with an interpolated name, a Sass variable, a custom property, and
`src`, which `@font-face` repeats.

## Disable comments

A disable comment names this rule:
`sass/declaration-block-no-duplicate-properties`.
A comment for the core name has no effect on this rule.

## BAD

```sass
.card
  color: red
  top: 0
  // the block holds color twice
  color: blue
```

```sass
.card
  margin:
    top: 1px
  // margin-top is written twice
  margin-top: 2px
```

```sass
=text
  font:
    size: 12px
  top: 0
  // font-size is written twice
  font:
    size: 14px
```

## GOOD

```sass
.card
  color: red
  // a nested rule is another block
  .title
    color: blue
```

```sass
.card
  @if $dark
    color: white
  @else
    color: black
```

```sass
.card
  // recommended accepts a fallback of another syntax
  width: 100px
  width: fit-content
```
