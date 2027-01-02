# sass/no-duplicate-dollar-variables

Disallow duplicate `$variable` declarations within the same scope.

**Default**: `true`
**Fixable**: No

## Why?

Sass variables declared with `$name: value` are mutable — if you declare the same variable twice
in the same scope, the second silently overrides the first with no warning:

```sass
$spacing: 8px
$primary: blue
$spacing: 12px   // silently overrides the 8px above
```

This makes the final value of `$spacing` depend on which declaration the reader notices last, which
is error-prone in large stylesheets. In most cases the duplicate is either a mistake (copy-paste
artifact) or a sign that the variables should have different names.

Note that Sass **scoping** means a variable declared inside a rule block is a _different_ variable
from one with the same name at the root. This rule only flags duplicates within the **same** scope:

```sass
$color: red         // root scope

.component
  $color: blue      // different scope — no conflict
  color: $color
```

### `!global` declarations

A `!global` declaration in a block writes the variable of the root scope. It is the Sass way to set
a root variable from a mixin, so it passes beside the root declaration:

```sass
$theme: light

=use-dark-theme
  $theme: dark !global
```

- A second `!global` write of the same variable in the same block is a duplicate.
- A local variable beside a `!global` one is another variable, and passes.
- In `@if`, `@else`, `@each`, `@for` and `@while` at the root, Sass writes a variable that the root
  declares before, with and without `!global`. The rule reports the second write in one such block,
  also when the root declares no such variable.
  [`sass/dollar-variable-no-undeclared-global`](dollar-variable-no-undeclared-global.md) reports each
  `!global` write there.
- `!default !global` in a block passes after another write, because it keeps the value of the root
  variable. A `!global` write after it is a duplicate.
- `nestedScopes: true` reports a `!global` write of a variable that the root declares.

A mixin can set a root variable for its content and then restore it. The rule reports the second
`!global` write of this pattern, because it reads the names and leaves the order of the calls to
Sass. Turn the rule off for that line:

```sass
$theme: light

=with-theme($t)
  $old: $theme
  $theme: $t !global
  @content
  // stylelint-disable-next-line sass/no-duplicate-dollar-variables
  $theme: $old !global
```

### `!default` declarations

The `!default` flag is a deliberate Sass pattern for providing fallback values that consumers can
override. When `ignoreDefaults: true` is set, a `!default` declaration followed by a regular
declaration is not flagged.

## Configuration

```json
{
  "sass/no-duplicate-dollar-variables": true
}
```

### Options

#### `ignoreDefaults: true`

Ignore `$variable: value !default` declarations when checking for duplicates.

```json
{
  "sass/no-duplicate-dollar-variables": [true, { "ignoreDefaults": true }]
}
```

#### `ignoreInside: ["if-else"]`

Ignore duplicate declarations inside `@if` / `@else` blocks (conditional assignment pattern).

```json
{
  "sass/no-duplicate-dollar-variables": [true, { "ignoreInside": ["if-else"] }]
}
```

#### `ignoreInside: ["at-rule"]`

Ignore duplicate declarations inside any at-rule.

```json
{
  "sass/no-duplicate-dollar-variables": [true, { "ignoreInside": ["at-rule"] }]
}
```

#### `nestedScopes: true`

Compare a variable with the scopes around it too. The option is for a project that gives each name
one declaration per file. It reports:

- A variable in a nested block that repeats a name of an outer block.
- An assignment in `@if` or `@else` that changes an outer variable. `ignoreInside: ["if-else"]`
  beside this option accepts it.
- An accumulator in a loop, such as `$sum: $sum + $i` in `@each`.
- A `!global` write of a variable that the root declares, and each later `!global` write of one
  variable in the file, also when the root declares no such variable.

```json
{
  "sass/no-duplicate-dollar-variables": [true, { "nestedScopes": true }]
}
```

```sass
.card
  $gap: 8px

  .title
    $gap: 4px   // reported: overrides $gap of .card
```

## BAD

```sass
// Duplicate at root scope
$color: red
$color: blue
```

```sass
// Duplicate inside same rule block
.component
  $size: 16px
  $size: 20px
  font-size: $size
```

```sass
// Two !global writes in one block
$theme: light

=use-dark-theme
  $theme: dark !global
  $theme: black !global
```

```sass
// Duplicate across declarations in same scope
$spacing: 8px
$primary: blue
$spacing: 12px
```

## GOOD

```sass
// Unique variable names
$spacing-sm: 4px
$spacing-md: 8px
$spacing-lg: 16px
```

```sass
// Same name in different scopes
$color: red

.component
  $color: blue
  color: $color
```

```sass
// Different variables
$font-family: sans-serif
$font-size: 16px
$font-weight: 400
```

```sass
// !default re-declaration (with ignoreDefaults: true)
$primary: blue !default
$primary: red
```

```sass
// Conditional assignment (with ignoreInside: ["if-else"])
$theme: light

@if $theme == dark
  $bg: #111
@else
  $bg: #fff
```
