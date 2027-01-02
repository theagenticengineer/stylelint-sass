# sass/function-meta-no-escaped-string-name

Disallow a string that needs an escape as a name in a function of `sass:meta`.

**Default**: `true`
**Fixable**: No

## Why?

A name such as `sm:gap` needs an escape in Sass: `@function sm\:gap()`. The functions of `sass:meta`
that look for a member take its name in quotes too, and there the backslash is a part of the text:
`meta.get-function("sm\\:gap")`.

Dart Sass 3 reads such a string in another way: `"sm:gap"` finds the function, and `"sm\\:gap"` finds
none. For the empty string `""` it stops with an error. Dart Sass 1.109 and 2 give the
[`meta-escape`](https://sass-lang.com/d/meta-escape) deprecation.

Today the string `"sm:gap"` finds no function, so `meta.function-exists("sm:gap")` is always `false`.

## How to repair it

A name with escapes and without quotes keeps its meaning in each version. The message names the repair.
The suggestion of Dart Sass is wrong for a string with a hexadecimal escape such as `"\\32 x"`: it
finds no member.

| String                   | Repair                    | Reason                                 |
| ------------------------ | ------------------------- | -------------------------------------- |
| `"sm:gap"`, `"sm\\:gap"` | `sm\:gap`                 | An escape stands before the character. |
| `"2x"`, `"\\32 x"`       | `\32 x`                   | A name cannot start with a digit.      |
| `"a b"`                  | `a\ b`                    | The space is a part of the name.       |
| `"\\-a"`, `\-a`          | `"-a"`                    | The name needs no escape.              |
| `"$gap"`                 | `"gap"`                   | The name of a variable leaves `$` out. |
| `"theme.gap"`            | `"gap", $module: "theme"` | The namespace has its own argument.    |
| `""`, `"-"`, `\-`        | another name              | Dart Sass warns about each form.       |

`meta.variable-exists()` has no argument for a namespace. Use `meta.global-variable-exists()` for a
variable of a module.

## Configuration

```json
{
  "sass/function-meta-no-escaped-string-name": true
}
```

## What the rule reads

The name and the namespace in the call of these functions, also as `$name:` and `$module:`, under an
alias of `sass:meta`, with `as *`, and in a global call such as `mixin-exists()`:

- `meta.function-exists()`, `meta.mixin-exists()`, `meta.variable-exists()` and
  `meta.global-variable-exists()`
- `meta.get-function()`, `meta.get-mixin()` and `meta.get-module()`
- `meta.module-functions()`, `meta.module-mixins()` and `meta.module-variables()`

It also reads the keys of the map `$with` in `meta.load-css()` and `meta.load()`.

The report names a string in quotes that is no plain name:

- It holds a character that a name cannot hold alone: `"sm:gap"`, `"a b"`, `"$gap"`, `"theme.gap"`.
- It starts with a digit, or with a hyphen and a digit: `"2x"`.
- It is empty, or it is one hyphen.

It also names a name without quotes that starts with an escaped hyphen: `\-a`.

A plain name in quotes passes: `"gap"`, `"_gap"`, `"--gap"`.

[`sass/no-global-function-names`](no-global-function-names.md) reports the global functions too, for
their module.

## Known limits

Dart Sass warns about these forms too, and the rule gives no report on them:

- A variable that holds the string: `meta.function-exists($name)`.
- A string that an operator joins: `"sm" + ":gap"`.
- A string or a name with an interpolation: `"sm:#{$name}"`.
- The result of a function, such as `string.unquote("a\\3a b")`.
- A list or a map of arguments with `...`. Dart Sass warns about each key in quotes of such a map, in
  the call of any function or mixin: `gap(("sm\\:size": 2px)...)`.
- A map for `$with` in a variable.

## BAD

```sass
@use "sass:meta"

@function sm\:gap()
  @return 4px

.card
  padding: meta.call(meta.get-function("sm\\:gap"))
```

```sass
@use "sass:meta"

.card
  @if meta.mixin-exists("2x")
    order: 1
  @else
    order: 2
```

## GOOD

```sass
@use "sass:meta"

@function sm\:gap()
  @return 4px

.card
  padding: meta.call(meta.get-function(sm\:gap))
```

```sass
@use "sass:meta"

.card
  @if meta.mixin-exists("retina")
    order: 1
  @else
    order: 2
```
