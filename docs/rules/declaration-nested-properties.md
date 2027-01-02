# sass/declaration-nested-properties

Require or disallow nested properties.

**Default**: off (opt-in)
**Fixable**: No

## Why?

Sass can write `font-size` and `font-weight` as `size` and `weight` under `font:`. The CSS is the
same. A search for `font-size` does not find the nested form, and a reader must join the two lines.
Other projects like the group, because it says `font` once. This rule holds a project to one form.

## Configuration

```json
{
  "sass/declaration-nested-properties": "never"
}
```

### Options

- `"never"` reports each group, such as `font:` with `size: 12px` under it.
- `"always"` reports each property with a namespace, such as `font-size`, that can stand in a
  group.
- `except: ["only-of-namespace"]`, for `"always"`: a property that is the only one of its namespace
  in the block stands outside a group. `"always"` then reports a group with one property.

```json
{
  "sass/declaration-nested-properties": ["always", { "except": ["only-of-namespace"] }]
}
```

## How to repair a report

With `"never"`, write each property with its full name, in the place of the group and in the same
order:

- `size` under `font:` becomes `font-size`. In a group of a group, join all names:
  `border-left-width`.
- A value after the colon stays as a declaration of its own, above the others: `font: 12px` with
  `weight: 700` under it becomes `font: 12px` and `font-weight: 700`.
- An `@if` or an `@each` in the group stays around its declarations.
- Write a space after each colon. Outside a group, Sass can read `font-a:hover` as a selector.

With `"always"`, put the declarations that stand next to each other in one group, in the same
order:

- `margin-top: 1px` and `margin-left: 2px` become `top: 1px` and `left: 2px` under `margin:`.
- When `margin: 0` stands right above them, put them under it. The value stays after the colon.
  Write a space between the two: Sass can read `margin:auto` with children as a selector.
- When a group of the same name stands right above or below them, put them in that group.
- A comment between them moves into the group.

With `except: ["only-of-namespace"]`:

- A message with `Unexpected` asks for the full name, as with `"never"`.
- When all properties of a namespace share a longer name, write that name at once:
  `border-top-width` and `border-top-color` become `width` and `color` under `border-top:`.

## What the rule reads

With `"never"`, these groups pass, because their lines give other CSS outside the group:

- A group that declares a variable. The variable ends with the group, and outside it can change
  another variable of the block. When the group around it gets a report, the inner group stays, with
  the joined name: `border-top:`.
- A group with an `@include` or a `@content` in it, at any depth. A mixin that writes `size: 12px`
  gives `font-size` in the group and `size` outside it.

With `"always"`, these forms pass, because one group gives other CSS or the name holds no clear
namespace:

- Declarations of one namespace with another statement between them, such as `margin-top`, `color`
  and `margin-left`. One group changes their order, and
  [`sass/declaration-nested-properties-no-divided-groups`](declaration-nested-properties-no-divided-groups.md)
  reports two groups.
- A name with an interpolation, such as `margin-#{$side}`.
- A vendor prefix, such as `-webkit-box-flex`, and a custom property, such as `--font-size`.
- A name such as `font--size`, where no letter stands after the first `-`.

Known limit: a comment alone under a property makes no group for this rule.
`sass/declaration-nested-properties-no-divided-groups` counts it, and asks for one group when
another one stands in the block. Move the comment into that group.

## BAD

The examples show `"never"`.

```sass
.card
  font:
    size: 12px
    weight: 700
```

```sass
.card
  margin: 0
    top: 8px
```

```sass
.card
  border:
    left:
      width: 1px
```

## GOOD

```sass
.card
  font-size: 12px
  font-weight: 700
```

```sass
.card
  margin: 0
  margin-top: 8px
```

```sass
.card
  border-left-width: 1px
```
