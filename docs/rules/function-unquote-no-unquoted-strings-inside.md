# sass/function-unquote-no-unquoted-strings-inside

Disallow `unquote()` around an unquoted string.

**Default**: `true`
**Fixable**: No

## Why?

`unquote()` removes the quotes of a string. Sass returns a string without quotes as it is, so the
call does nothing, and a reader looks for the reason.

## Configuration

```json
{
  "sass/function-unquote-no-unquoted-strings-inside": true
}
```

## What the rule reads

The call as `unquote()`, as `string.unquote()`, under an alias of `sass:string`, and with `as *`.
The argument is an unquoted string when it is one of these:

- A word, also with `#{ }`: `unquote(a-#{$b})`. `#{ }` removes the quotes itself, so
  `unquote(#{$b})` is reported too.
- A sum that starts with one. The left string decides on the quotes: `unquote(a + $b)`.
- A call of `unquote()`.
- A variable of the file that holds such a string in each of its assignments.

The report names the function.

## What the rule skips

- A call that an `@function unquote` of the file answers, and a module of the project with the name
  `string`.
- A value that Sass knows at run time alone: a parameter, a loop variable, a variable of another
  file, a variable that takes its value from another variable, `if()`, and the result of any other
  function.
- A variable with `!default`, because a configuration can change it.

## Known limits

- The result of a CSS function, such as `var(--a)`, has no quotes, and `unquote(var(--a))` gets no
  report.
- `unquote("a" - b)` gets no report. `unquote(a / b)` gets none either: Dart Sass 1 returns the text,
  and Dart Sass 2 stops, because `a / b` is a list there.
- A file that `@import` or `as *` loads can define its own `unquote()` or assign the variable. The
  rule reads one file, and reports the call.

## BAD

```sass
@use "sass:string"

.card
  float: string.unquote(left)
```

```sass
.card
  width: unquote(#{$gap})
```

## GOOD

```sass
.card
  float: left
```

```sass
@use "sass:string"

$family: "Open Sans"

.card
  font-family: string.unquote($family)
```
