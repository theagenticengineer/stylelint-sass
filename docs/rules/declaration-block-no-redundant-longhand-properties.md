# sass/declaration-block-no-redundant-longhand-properties

Disallow longhand properties that one shorthand property can replace.

**Default**: off (opt-in)
**Fixable**: No

## Why?

Four `margin-*` declarations say what one `margin` declaration says:

```sass
.card
  margin-top: 1px
  margin-right: 2px
  margin-bottom: 3px
  margin-left: 4px
```

```sass
.card
  margin: 1px 2px 3px 4px
```

The core rule `declaration-block-no-redundant-longhand-properties` throws `Not yet implemented`
on a full set in a `.sass` file. This rule runs the core rule on a CSS view of the file. In the
view, each child of a nested property carries its full name, and `!important` comes from the
source text.

The report sits on the last longhand property of the set.

## Configuration

```json
{
  "sass/declaration-block-no-redundant-longhand-properties": true
}
```

The secondary options are the options of the core rule.

### `ignoreShorthands`

A list of shorthand properties, as strings or `/patterns/`. Their sets pass:

```json
{
  "sass/declaration-block-no-redundant-longhand-properties": [
    true,
    { "ignoreShorthands": ["/^grid/", "font"] }
  ]
}
```

### `ignoreLonghands`

A list of longhand properties that stay out of each set:

```json
{
  "sass/declaration-block-no-redundant-longhand-properties": [
    true,
    { "ignoreLonghands": ["text-decoration-thickness"] }
  ]
}
```

## What the rule reads

- A full set in one block: a rule, an at-rule with a block, a mixin, a content block, or a
  branch of `@if`. A nested rule is a block of its own.
- A nested property that holds the full set, such as `margin:` with `top`, `right`, `bottom` and
  `left`. A set can mix children of a nested property with full names.
- Sass values: a set of variables is a full set.
- A longhand property after its shorthand property, with the same value.

A set passes when one of its declarations alone is `!important`, when one name is interpolated,
or when one value is a keyword of the whole property, such as `inherit`.

## Disable comments

A disable comment names this rule:
`sass/declaration-block-no-redundant-longhand-properties`.
A comment for the core name has no effect on this rule.

## BAD

```sass
.card
  margin-top: 1px
  margin-right: 2px
  margin-bottom: 3px
  // margin can replace the four sides
  margin-left: 4px
```

```sass
.card
  padding:
    top: $a
    right: $b
    bottom: $c
    // padding: $a $b $c $d says the same
    left: $d
```

```sass
.card
  margin: 1px
  // margin already sets this value
  margin-top: 1px
```

## GOOD

```sass
.card
  margin: 1px 2px 3px 4px
```

```sass
.card
  // three sides are no full set
  margin-top: 1px
  margin-right: 2px
  margin-bottom: 3px
```
