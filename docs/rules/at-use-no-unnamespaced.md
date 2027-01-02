# sass/at-use-no-unnamespaced

Disallow `@use` with `as *` (unnamespaced).

**Default**: `true`
**Fixable**: No

## Why?

Sass's `@use` rule loads members (variables, mixins, functions) from another module into the
current file. By default, members are accessed through a namespace derived from the module's
filename:

```sass
@use "variables"

.link
  color: variables.$primary
```

The `as *` modifier removes the namespace entirely, dumping all members into the current scope:

```sass
@use "variables" as *

.link
  // No namespace — $primary comes from... somewhere
  color: $primary
```

This brings back a problem of `@import`: the reader cannot tell which file defines `$primary`. A new
name in a loaded module can also change the file that loads it:

- Two modules with `as *` define `$primary`. Sass stops at the first use: "This variable is available
  from multiple global modules".
- The file writes `$primary: red` at its root too. The write changes the variable of the module, for
  each file that loads it. Inside a rule or an `@if` the same line makes a local variable, and the
  module keeps its value. `$pi: 3` below `@use "sass:math" as *` stops Sass: "Cannot modify
  built-in variable".
- The file defines a function or a mixin with the name of a member. The file calls its own one, and
  the module goes on with the other.

`@use "sass:math" as *` brings in `ceil()`, `floor()`, `div()`, `round()` and each other function of
the module in the same way.

This rule enforces that every `@use` keeps a namespace, whether the default one or an explicit
short alias via `as <name>`. It reads `@use` alone. `@forward` passes members on to other files and
brings no name into this one, so `@forward "tokens" as token-*` is accepted.

## Configuration

```json
{
  "sass/at-use-no-unnamespaced": true
}
```

## BAD

```sass
// @use with as * dumps everything into global scope
@use "variables" as *
```

```sass
// @use built-in module with as *
@use "sass:math" as *
```

```sass
// @use with config and as *
@use "config" as * with ($primary: #036)
```

## GOOD

```sass
// @use with default namespace
@use "variables"

.link
  color: variables.$primary
```

```sass
// @use with explicit short namespace
@use "variables" as vars

.link
  color: vars.$primary
```

```sass
// @use built-in with default namespace
@use "sass:math"

.half
  width: math.div($width, 2)
```

```sass
// @use with explicit namespace for built-in
@use "sass:color" as c

.link
  &:hover
    color: c.adjust($primary, $lightness: -10%)
```

```sass
// @forward with a prefix
@forward "tokens" as token-*
```

```sass
// Multiple namespaced @use
@use "sass:math"
@use "sass:color"
@use "sass:map"
@use "variables" as vars
@use "mixins" as mx
```
