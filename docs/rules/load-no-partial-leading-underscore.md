# sass/load-no-partial-leading-underscore

Disallow the leading underscore of a partial in a load URL.

**Default**: `true`
**Fixable**: No

## Why?

The underscore of `_card.sass` tells Sass to write no CSS file for it. A load needs no underscore:
Sass finds `_card.sass` for `@use "card"`. With the underscore, one file has two spellings.

## Configuration

```json
{
  "sass/load-no-partial-leading-underscore": true
}
```

## What the rule reads

- `@use` and `@forward`, with or without an alias and a configuration.
- Each Sass file of an `@import`, with or without quotes.
- `meta.load-css()`, also under an alias of `sass:meta`.
- The path inside a package: `pkg:lib/ui/_card`.

The last part of the URL counts. A folder in the path keeps its name: `@use "_shared/buttons"`.

## What the rule skips

- The file `_` itself, `@use "dir/_" as a-b`, and a name that starts with two underscores.
- A `sass:` module, a URL of another scheme and a CSS `@import`.
- A URL that Sass computes, `+meta.load-css("a-#{$name}")`, and a URL with an escape.

## Known limit

The rule reads the URL alone and no file on the disk. In two rare forms, Sass needs the underscore:

- A folder `_shared/` with an index file. Sass finds no such folder for `shared`.
- A partial beside a file with the same name, such as `_main.sass` beside `main.sass`. Sass stops at
  `@use "main"`, because two files match.

Use a disable comment there, or rename the file:

```sass
@use "_shared" // stylelint-disable-line sass/load-no-partial-leading-underscore
```

A package with `exports` can give two files for one name. `pkg:vuetify/_styles` loads
`_styles.scss`, and Sass stops at `pkg:vuetify/styles`, because the `exports` name `main.sass` for
it too. Write the extension there: `@use "pkg:vuetify/styles.scss"`.

A file `__card.sass` is one more rare form: `@use "_card"` loads it, and `@use "card"` does not. Write
its full name there: `@use "__card"`.

## BAD

```sass
@use "ui/_card"
@forward "_tokens"
```

```sass
@use "sass:meta"

.dark
  +meta.load-css("themes/_dark")
```

## GOOD

```sass
@use "ui/card"
@forward "tokens"
```

```sass
@use "sass:meta"

.dark
  +meta.load-css("themes/dark")
```
