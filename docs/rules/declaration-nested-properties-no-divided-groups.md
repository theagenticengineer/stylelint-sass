# sass/declaration-nested-properties-no-divided-groups

Disallow a nested property that is written in more than one group in a block.

**Default**: `true`
**Fixable**: No

## Why?

Sass nested properties gather the declarations that share a prefix:

```sass
.card
  font:
    family: sans-serif
    size: 12px
```

Two groups of the same property in one block spread those declarations again. The reader looks
for `font` in one place and finds a part of it:

```sass
.card
  font:
    size: 12px
  top: 0
  font:
    weight: 700
```

This rule reports each group of a property that has more than one group in a block.

## Configuration

```json
{
  "sass/declaration-nested-properties-no-divided-groups": true
}
```

## What counts as one block

- A rule, an at-rule with a block, a mixin, and the content block of an include.
- A group of nested properties: two `top:` groups under one `border:` are divided.
- A nested rule is a block of its own, so a `font:` group there is no part of the outer block.

A group with an interpolated name, such as `#{$property}:`, is skipped.

## BAD

```sass
.card
  font:
    size: 12px
  top: 0
  // second font group in the same block
  font:
    weight: 700
```

```sass
.card
  margin: 0
    left: 1px
  // a group with a value and a group with children alone
  margin:
    right: 1px
```

```sass
=text
  font:
    size: 12px
  // a mixin body is one block
  font:
    weight: 700
```

## GOOD

```sass
.card
  font:
    size: 12px
    weight: 700
  top: 0
```

```sass
.card
  font:
    size: 12px
  // a nested rule is another block
  .title
    font:
      weight: 700
```
