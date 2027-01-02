# sass/load-no-private-configuration

Disallow a private variable in the configuration of a module.

**Default**: `true`
**Fixable**: No

## Why?

A name that starts with `-` or `_` is private to its file. Dart Sass 1 lets another file configure
such a variable, and gives the [`with-private`](https://sass-lang.com/d/with-private) deprecation.
Dart Sass 2 stops with an error.

Give the variable a public name in its own file, or take it out of the configuration.

## Configuration

```json
{
  "sass/load-no-private-configuration": true
}
```

## What the rule reads

- The variables of `with ( )` in `@use` and `@forward`.
- The keys of the map in `meta.load-css()` and `meta.load()`, with and without `$with:`, under an
  alias of `sass:meta` too, and with `as *`.

The report names the variable.

## Known limits

- A map that a variable holds gets no report: `meta.load-css("theme", $with: $options)`.
- A key that Sass computes gets no report: `(#{$name}: 8px)`.

## BAD

```sass
@use "theme" with ($-border-radius: 8px)
```

```sass
@forward "theme" with ($_primary: #036 !default)
```

```sass
@use "sass:meta"

.card
  +meta.load-css("theme", $with: ("-border-radius": 8px))
```

## GOOD

```sass
@use "theme" with ($border-radius: 8px)
```

```sass
@use "sass:meta"

.card
  +meta.load-css("theme", $with: ("border-radius": 8px))
```
