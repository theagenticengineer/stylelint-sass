# sass/percent-placeholder-pattern

`%name` defines a placeholder selector — a rule block that only exists to be `@extend`ed. It never
outputs CSS on its own:

```sass
// Define a placeholder
%visually-hidden
  position: absolute
  width: 1px
  height: 1px
  overflow: hidden

// Use it via @extend
.sr-only
  @extend %visually-hidden
```

The key benefit over extending a regular class (like `@extend .visually-hidden`) is that
`%visually-hidden` doesn't appear in the output CSS unless something extends it — no unused CSS
bloat.

This rule enforces a naming pattern for `%placeholder` selectors. Default enforces `kebab-case`.

**Default**: `/^[-_]?[a-z][a-z0-9]*(-[a-z0-9]+)*$/`
**Fixable**: No

## Why?

Placeholders are a first-class Sass concept — they define reusable style blocks that produce zero
CSS output on their own. Because they only appear in compiled CSS when extended, they are widely used
as shared abstractions (`%visually-hidden`, `%reset-list`, `%clearfix`).

In a project with dozens of placeholders, inconsistent naming makes them hard to discover and easy to
duplicate. Enforcing a naming convention (kebab-case by default) keeps the placeholder "API"
predictable so that developers can extend placeholders by convention rather than searching the
codebase.

Unlike `$variables` and mixin names, sass-parser does **not** normalize `_` to `-` in placeholder
selectors, so `%visually_hidden` and `%visually-hidden` are distinct. The default pattern uses `-`
to match the broader Sass community convention.

The rule reads each placeholder of a selector: in a list, after another selector, and inside a
pseudo-class such as `:not(%name)`. What follows the name, such as `:hover` or `.active`, is no part
of it.

The rule decodes CSS escapes before matching, as Sass does, so `%f\6Fo` is checked as `%foo`. It
skips interpolated names such as `%button-#{$size}`, which are only known once Sass runs.

## Configuration

```json
{
  "sass/percent-placeholder-pattern": ["/^[-_]?[a-z][a-z0-9]*(-[a-z0-9]+)*$/"]
}
```

`true` selects the default pattern:

```json
{
  "sass/percent-placeholder-pattern": true
}
```

## Private members

Sass reads one leading `-` or `_` as the mark of a private member: `@use` hides the member from
other files. The default pattern accepts that prefix, so `%-base` and `%_base` pass:

```sass
%-base
  top: 0

%_base
  top: 0
```

Two leading prefixes, such as `--name`, are reported.

## Options

A regex pattern (string or RegExp) that placeholder names must match.

An invalid regular expression and an empty pattern (`""`, `"/"`, `"//"`) are refused as an invalid
option.

## BAD

```sass
// camelCase
%visuallyHidden
  display: none
```

```sass
// PascalCase
%VisuallyHidden
  display: none
```

```sass
// Starts with uppercase
%Hidden
  display: none
```

```sass
// In a list, and after another selector
.a, %fooBar
  display: none

.a %fooBar
  display: none
```

## GOOD

```sass
// kebab-case
%visually-hidden
  display: none
```

```sass
// Single word
%clearfix
  overflow: hidden
```

```sass
// Before a pseudo-class or a class
%button:hover
  color: red

%button.isActive
  color: red
```

```sass
// Multiple words
%reset-list
  margin: 0
```

## Notes

Unlike `$variable` declarations, sass-parser does **not** normalize `_` to `-` in placeholder
selectors. `%visually_hidden` keeps the underscore and will fail the default kebab-case pattern.
Use `-` in placeholder names for consistency.

## Custom configuration

Allow `PascalCase` placeholders:

```json
{
  "sass/percent-placeholder-pattern": "/^[A-Z][a-zA-Z0-9]*$/"
}
```
