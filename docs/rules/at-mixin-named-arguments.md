# sass/at-mixin-named-arguments

Require or disallow names for the arguments of an `@include`.

**Default**: off (opt-in)
**Fixable**: No

## Why?

`+button(true, false, 4px)` shows no reader what `true` means. `+button($wide: true, $flat: false,
$gap: 4px)` does. A project with short parameter lists can prefer the form with no names. The rule
keeps one of the two forms.

## Configuration

```json
{
  "sass/at-mixin-named-arguments": ["always", { "ignore": ["single-argument"] }]
}
```

### Options

- `"always"`: each argument needs the name of its parameter.
- `"never"`: an argument has no name where its position alone gives the same call.

The rule reads the calls of the mixins of the same file and of Sass. A call of a mixin of another file
passes.

### Secondary options

- `ignore: ["single-argument"]`: pass each call with one argument.
- `ignoreMixins`: a list of names and patterns. The rule passes each call of these mixins.
  - `"size"`: the mixin `size`, with any namespace.
  - `"meta.load-css"`: the mixin of the module `sass:meta`, also after `@use "sass:meta" as m`
    or `as *`.
  - `"/^legacy-/"`: a regular expression between slashes, with flags after the second slash. In a
    JavaScript configuration, `/^legacy-/` works too.

Sass reads `my_size` and `my-size` as one name, and so does an entry with a name. A pattern reads the
name as the file writes it, and also with `-` for each `_`: `"/^my-/"` finds `+my_size`, and
`"/^my_/"` misses `+my-size`. A pattern also reads the name with its Sass module: `"/^meta\\./"` finds
`+m.load-css("a")` after `@use "sass:meta" as m`.

## How to repair a report

Repair all the reported arguments of a call in one edit, because Sass stops at a value with no name
after a named argument.

- With `"always"`, write the name of the message before the argument: `+size(1px)` becomes
  `+size($width: 1px)`.
- With `"never"`, remove the name and the colon: `+size($width: 1px)` becomes `+size(1px)`.

## What the rule reads

The rule reads `@include` and `+`, with and without a content block. It knows the parameters of these
mixins:

- A mixin that stands above the call, at the root of the same file.
- `meta.load-css()` and `meta.apply()` of Sass.

With `"never"`, these names pass, because the value needs them:

- A name after a parameter that the call leaves out: `$color` in `+box($color: red)` for
  `=box($gap: 0, $color: blue)`.
- A name in another order than the parameters, and each name after it. Sass computes the arguments in
  the order of the call.
- A name that only a rest parameter takes, such as `$a` in `+meta.apply($mixin, $a: 1)`.
- Each name in a call with a rest argument, such as `+size($width: 10px, $rest...)`. Where `$rest` holds
  the name `$width` too, Sass takes that value. With no name on `10px`, Sass stops.

With `"always"`, these calls pass:

- A call with a rest argument, such as `+size(1px, $rest...)`. With a name on `1px`, the first value
  of `$rest` goes to the same parameter.
- A call with more arguments than named parameters, such as `+list(1px, 2px, 3px)` for
  `=list($first, $rest...)`.

Known limits:

- A call passes when the file does not show one definition for sure: a mixin of another file, two
  mixins with one name, a mixin in a block, a mixin below the call, and an `@import` between the
  definition and the call or below it.
- A file that loads this one with `@import` can define a mixin of this file again. A call in another
  mixin of this file then reaches the new definition, which can have other names.
- The arguments of `@content(1px)` pass, because they go to the `using` of each caller.
- In a tree of `postcss-scss`, each call passes, because that parser gives no arguments.

## BAD

With `"always"`:

```sass
=size($width, $height: auto)
  width: $width
  height: $height

.card
  +size(10px, 20px)
```

```sass
=size($width, $height: auto)
  width: $width
  height: $height

.card
  @include size(10px, $height: 20px)
```

## GOOD

With `"always"`:

```sass
=size($width, $height: auto)
  width: $width
  height: $height

.card
  +size($width: 10px, $height: 20px)
```
