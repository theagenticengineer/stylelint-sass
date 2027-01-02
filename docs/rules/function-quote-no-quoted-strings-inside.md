# sass/function-quote-no-quoted-strings-inside

Disallow `quote()` around a quoted string.

**Default**: `true`
**Fixable**: No

## Why?

`quote()` adds quotes to a string that has none. Sass returns a string with quotes as it is, so the
call does nothing, and a reader looks for the reason.

## Configuration

```json
{
  "sass/function-quote-no-quoted-strings-inside": true
}
```

## What the rule reads

The call as `quote()`, as `string.quote()`, under an alias of `sass:string`, and with `as *`. The
argument is a quoted string when it is one of these:

- A string in quotes, also with `#{ }` inside: `quote("a #{$b}")`.
- A sum that starts with one. The left string decides on the quotes: `quote("a" + $b)`.
- A call of `quote()`.
- A variable of the file that holds such a string in each of its assignments.

The report names the function.

## What the rule skips

- A call that an `@function quote` of the file answers, and a module of the project with the name
  `string`.
- A value that Sass knows at run time alone: a parameter, a loop variable, a variable of another
  file, a variable that takes its value from another variable, `if()`, and the result of any other
  function.
- A variable with `!default`, because a configuration can change it.

## Known limits

- `1 + "a"` has quotes too, and the rule reads the left side alone.
- A file that `@import` or `as *` loads can define its own `quote()` or assign the variable. The
  rule reads one file, and reports the call.

## BAD

```sass
@use "sass:string"

$family: string.quote("Open Sans")
```

```sass
$icon: "arrow"

.link::after
  content: quote($icon)
```

## GOOD

```sass
$family: "Open Sans"
```

```sass
@use "sass:string"

@function label($name)
  @return string.quote($name)
```

```sass
@use "sass:string"

.link::after
  content: string.quote(arrow)
```
