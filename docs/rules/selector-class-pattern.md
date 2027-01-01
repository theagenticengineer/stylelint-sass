# sass/selector-class-pattern

Enforce a naming pattern for class selectors.

**Default**: off (opt-in)
**Fixable**: No

## Why?

A class name stands in the stylesheet and in the markup. One form for each name makes it easy to
guess, to read and to search. This rule also reads the class that `&-suffix` builds, which the core
rule `selector-class-pattern` skips on a `.sass` file.

## Configuration

```json
{
  "sass/selector-class-pattern": true
}
```

`true` selects `kebab-case`, with one optional leading `-`: `^-?[a-z][a-z0-9]*(-[a-z0-9]+)*$`. The
rule also takes a pattern, as a string or a `RegExp`. This one accepts the names of BEM, such as
`.card__title--large`:

```json
{
  "sass/selector-class-pattern": "^[a-z][a-z0-9]*(-[a-z0-9]+)*(__[a-z0-9]+(-[a-z0-9]+)*)?(--[a-z0-9]+(-[a-z0-9]+)*)?$"
}
```

The pattern reads the name after the dot, with its escapes resolved: `.sm\:flex` is `sm:flex`.

## Options

### `resolveNestedSelectors: true`

Check the class that a suffix of `&` builds. The report stands at the `&`, and it names the class.

```json
{
  "sass/selector-class-pattern": [true, { "resolveNestedSelectors": true }]
}
```

With this option, the rule reports `.card__title` here:

```sass
.card
  &__title
    padding: 8px
```

A suffix joins each class that ends a selector of the parent list, and each of these names gets its
own report.

## What the rule reads

- Each class of a selector, also in an argument such as `:not(.siteNav)`.
- A name with an interpolation passes, such as `.col-#{$i}`, because only Sass knows it.
- A suffix in a mixin or in the content of an `@include` passes. Another rule can stand around it.
- A class in `@extend` passes. The report stands at the rule that writes the class.

A class of another library, such as `.MuiButton-root`, can not change:

- For one rule, put `// stylelint-disable-next-line sass/selector-class-pattern` above it. The comment
  covers the first line of a list.
- For a list on several lines, put `// stylelint-disable sass/selector-class-pattern` above the rule,
  and `// stylelint-enable sass/selector-class-pattern` below it.
- For many names, take a pattern that also accepts the prefix of the library:

```json
{
  "sass/selector-class-pattern": "^(-?[a-z][a-z0-9]*(-[a-z0-9]+)*|Mui[A-Z].*)$"
}
```

## BAD

```sass
.siteNav
  padding: 8px
```

```sass
.site_nav > a:not(.isActive)
  padding: 8px
```

```sass
.card__title
  padding: 8px
```

## GOOD

```sass
.site-nav
  padding: 8px
```

```sass
.site-nav > a:not(.is-active)
  padding: 8px
```

```sass
$size: 2

.col-#{$size}
  padding: 8px
```
