# sass/load-partial-extension

Disallow or require the extension of a Sass file in a load URL.

**Default**: `"never"`
**Fixable**: No

## Why?

Sass finds `card.sass` and `card.scss` for `@use "card"`. With one spelling for each load, a search
finds every use of a file, and a file can change its syntax with no edit of the files that load it.

## Configuration

```json
{
  "sass/load-partial-extension": "never"
}
```

### `"never"`

Reports `.sass` and `.scss` at the end of a URL. `.css` stays accepted, because it tells a CSS file
from a Sass file with the same name.

### `"always"`

Reports a URL with no `.sass`, `.scss` or `.css` at its end. Any other text after a dot is a part of
the name: `@use "theme.dark"`. The rule reports a folder too, such as `@use "ui"`. Write its index
file there: `@use "ui/index.sass"`.

## What the rule reads

- `@use` and `@forward`, with or without an alias and a configuration.
- Each Sass file of an `@import`, with or without quotes.
- `meta.load-css()`, also under an alias of `sass:meta`.

## What the rule skips

- A `sass:` module, a URL of another scheme and a CSS `@import`.
- A `pkg:` URL, with both options. The `exports` of the package decide on the extension: with
  `quasar.sass` beside `quasar.css`, Sass needs `pkg:quasar/dist/quasar.sass`.
- A name with two extensions, such as `card.css.sass`, for `"never"`. The shorter URL loads another
  file.
- A URL that Sass computes, `+meta.load-css("a-#{$name}")`, and a URL with an escape.

## Known limit

The rule reads the URL alone and no file on the disk. With both `card.sass` and `card.scss` in one
folder, Sass stops at `@use "card"`, and the extension names the file. Use a disable comment there:

```sass
@use "card.sass" // stylelint-disable-line sass/load-partial-extension
```

## BAD

```sass
@use "ui/card.sass"
@forward "tokens.scss"
```

## GOOD

```sass
@use "ui/card"
@forward "tokens"
@use "vendor/reset.css"
```
