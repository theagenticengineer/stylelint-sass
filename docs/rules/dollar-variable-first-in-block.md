# sass/dollar-variable-first-in-block

Require the variables of a block above its other statements.

**Default**: off (opt-in)
**Fixable**: No

## Why?

With the variables at the top, a reader sees the values of a block in one place. A variable between
two declarations is easy to miss.

## Configuration

```json
{
  "sass/dollar-variable-first-in-block": [true, { "ignore": ["comments", "imports"] }]
}
```

### Options

- `true`: the variables stand at the top of the root and of each block.

### Secondary options

- `ignore`: the statements that can stand above and between the variables.
  - `"comments"`: `//` and `/* */`.
  - `"imports"`: `@use`, `@forward` and `@import`.
- `except`: the blocks that the rule leaves out.
  - `"root"`: the root of the file.
  - `"mixin"`, `"function"`: the body of a mixin or of a function.
  - `"if-else"`: the blocks of `@if` and `@else`.
  - `"loops"`: the blocks of `@each`, `@for` and `@while`.
  - `"at-rule"`: the blocks of each at-rule, the ones of this list too.

## How to repair a report

Move the variable above the first statement of the block that is no variable. With `ignore`, the
statements of the option can stay above it, and a comment that describes the variable moves with it.
Where a block has more than one report, move the variables from the top down, each one below the one
before. A variable can read the one above it.

## What the rule reads

The rule reads the root and each block, also the one of an `@include` and of a nested property. It
reports a variable only where the move keeps the CSS. So a variable passes below one of these:

- A statement that reads the variable or sets it. That can be a declaration, a selector, an
  interpolation, a nested block, a CSS `@function --f()`, or the body of a mixin or a function that
  the statement calls.
- A statement that sets a variable which its value reads, such as a loop or a mixin with `!global`.
- The function or the `@use` that its value needs.
- An `@import`, `@use "theme" as *`, and `@content`.
- `meta.apply()`, `meta.call()` and the functions that take a member or a module by its name, such
  as `mixin-exists()`.
- A statement that uses another file, where the value of the variable uses one too. A function or a
  mixin can change a variable of its module, as in `$id: ids.next()`. Two values that only read,
  such as `config.$gap`, can change places.
- A call of a member that the file does not show and that has no namespace, where the variable is
  one of the root or its value reads a variable. Below `@import` or `as *`, this is each function
  with no namespace, because another file can define `percentage()` again.
- An `@if` with a `@return` or an `@error` inside, where Sass can stop at the variable: an
  operation, a call, an interpolation, a variable that the file does not set above, or `!global`.
- A name with an escape, such as `$\61`.

A variable that passes stays in its place, so each variable that reads it stays too.

Known limits:

- A nested block with a variable of the same name counts as a block that sets it.
- sass-parser gives no node for `@charset` and for a `//` comment after a statement, so a variable
  below `@charset` passes.
- The variable of a module, such as `config.$gap: 1px`, counts as another statement.
- A variable under a `stylelint-disable` comment counts as one that moves too. A variable below it
  that reads it has to stay below it.
- In a tree of `postcss-scss`, each variable passes.

## BAD

```sass
.card
  color: inherit
  $gap: 1px
  padding: $gap
```

```sass
.card
  color: inherit

$gap: 1px

.box
  padding: $gap
```

## GOOD

```sass
.card
  $gap: 1px
  color: inherit
  padding: $gap
```

```sass
$gap: 1px

.card
  padding: $gap
  $gap: 2px
  margin: $gap
```
