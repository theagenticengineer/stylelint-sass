# sass/annotation-no-unknown

Disallow an unknown annotation, such as `!importnt`, and an `!important` before the end of a value.

**Default**: `true`
**Fixable**: No

## Why?

CSS has one annotation: `!important`, at the end of a declaration. Sass stops at an unknown one in a
property, and a variable takes `!default` and `!global` too. Two mistakes reach the CSS with no error:

- An `!important` before the end: `transition: opacity 1s !important, transform 1s`.
- An unknown annotation in raw text: a custom property and the `result` of a function of CSS. Sass
  writes `--gap: 1px !importnt` as it is.

A browser drops the whole declaration. In the parentheses or the brackets of a custom property, it
keeps the text, and a property that uses the value fails.

The core rule `annotation-no-unknown` throws `Not yet implemented` on a `.sass` file. This rule reads
the source text, and `recommended` turns the core rule off.

## Configuration

```json
{
  "sass/annotation-no-unknown": true
}
```

### `ignoreAnnotations`

A list of names, without the `!`, that the rule accepts. An entry is a name, a regular expression or
a string such as `"/^my-/"`.

```json
{
  "sass/annotation-no-unknown": [true, { "ignoreAnnotations": ["my-flag", "/^ds-/"] }]
}
```

## What the rule reports

- In each declaration, an `!important` before the end of the value: `margin: 1px !important 2px`. The
  message is `Expected "!important" at the end of the value`.
- In a custom property and in a `result`:
  - Each other annotation, also in parentheses: `--gap: calc(1px !foo)`.
  - The Sass flags `!default` and `!global`. Sass writes them as text there.
  - A `!` with no name.
  - An `!important` before a `//` comment, a string or a variable. Sass writes each of them to the
    CSS as text, after the mark.

In a `.css` file and a `<style>` block of CSS, each value is raw text.

The report names `! foo` as `!foo`, and the first mark of `!foo!bar`. The core rule names `!` and
`!foo!bar`.

## What the rule skips

- A string, a comment that Sass or CSS reads as one, an escaped `\!` and the content of an unquoted
  `url()`. After a `;`, a `//` comment of a custom property is a comment of Sass.
- The content of `{ }`, and a `!` that touches a letter, a digit or a bracket before it, such as `a!b`
  and `[!b]`. The core rule skips them too.
- An annotation that an interpolation gives: `!#{$name}` and `!foo-#{$name}`.
- An `!important` before an interpolation, and before a variable in a value that Sass evaluates. Both
  can be empty: `top: 1px !important $a`.
- A variable, and an `!important` in parentheses in a value that Sass evaluates. Sass hands it on with
  the value: `$gaps: 1px !important, 2px` and `if($a, !important, null)`.
- Raw text in other places: `@supports (--a: 1 !foo)`, `@container style(--a: 1 !foo)`, an unknown
  at-rule, the header of a function of CSS, and `element()`, `expression()` and `if(style())`.

A function can return `null`, which is empty too. The rule still reports a mark before it, as in
`margin: 1px !important side-gap()`. Put the mark last: `margin: 1px side-gap() !important`.

UnoCSS reads `--at-apply: p-2 !p-4`. Accept such names with `ignoreAnnotations: ["/^p-/"]`.

## Disable comments

Sass writes a `//` comment after a custom property to the CSS as a part of the value. Put
`// stylelint-disable-next-line sass/annotation-no-unknown` on the line above.

## BAD

```sass
.card
  --gap: 1px !importnt
```

```sass
@function --gap()
  result: 1px !default
```

```sass
.card
  transition: opacity 1s !important, transform 1s
```

## GOOD

```sass
.card
  --gap: 1px !important
```

```sass
.card
  transition: opacity 1s, transform 1s !important
```

```sass
$gap: 1px !default

.card
  --gap: #{$gap}
```
