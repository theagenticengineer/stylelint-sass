# sass/dollar-variable-default

Require `!default` on a variable that gets its first value.

**Default**: off (opt-in)
**Fixable**: No

## Why?

`!default` sets a variable that has no value yet. So another file can choose the value first, with
`@use "theme" with ($gap: 2px)`. A variable with no `!default` stops that `@use` with an error. The
rule keeps each setting of a library open.

## Configuration

```json
{
  "sass/dollar-variable-default": [true, { "ignore": ["local"] }]
}
```

### Options

- `true`: a variable that gets its first value needs `!default`.

### Secondary options

- `ignore: ["local"]`: pass each variable inside a block: a rule, a mixin, a function, an `@if` or a
  loop. `with` reaches the variables of the root alone.

## How to repair a report

Write `!default` at the end of the value, before a comment: `$gap: 1px // small` becomes
`$gap: 1px !default // small`.

## What the rule reads

The rule reads each variable of the file, at the root and in a block. A variable passes where it can
have a value already, because `!default` then keeps the old value:

- The file sets it above, in the same block or in a block around it.
- Its own value reads it, as in `$map: map.merge($map, $more)`. Another file then set it.
- It is a parameter of the mixin or the function, a variable of `@each` or `@for`, or a name of
  `using`.
- It stands directly in a loop. All the turns of a loop share their variables, so the second turn
  has the value of the first one.
- It stands in a mixin or a function, and a block around that one sets the name below it. The call
  can come after both.
- A `!global` in a mixin, a function or a rule above sets it.
- An `@import` above, in each block, or `@use "theme" as *`, can bring it. `@use "sass:math" as *`
  brings `$pi`, `$e` and five more.

These pass too:

- A variable with `!default` or `!global`, in each order.
- A private variable, such as `$-gap`, `$_gap` or `$_`. Dart Sass 2 lets no other file set it.
- The variable of a module, such as `config.$gap: 1px`.

Known limits:

- The rule reads one file. A file that loads this one with `@import` can set the same variable
  first, and `!default` then keeps that value. This is so for a variable inside a mixin too.
- In a tree of `postcss-scss`, each variable passes.

## BAD

```sass
$gap: 1px

.card
  padding: $gap
```

```sass
=card
  $size: 2px
  width: $size
```

## GOOD

```sass
$gap: 1px !default

.card
  padding: $gap
```

```sass
$gap: 1px !default

@if true
  $gap: 2px

.card
  padding: $gap
```
