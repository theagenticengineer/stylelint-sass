# sass/function-call-no-string-name

Disallow the name of a function in `meta.call()`.

**Default**: `true`
**Fixable**: No

## Why?

`meta.call()` runs a function that a variable holds. Dart Sass 1 takes the name of the function too,
and gives the `call-string` deprecation. Dart Sass 2 stops with an error.

`meta.get-function()` turns a name into a function. For a function of CSS, add `$css: true`:
`meta.get-function("lab", $css: true)`.

## Configuration

```json
{
  "sass/function-call-no-string-name": true
}
```

## What the rule reads

The first argument of `meta.call()`, also as `$function:`, under an alias of `sass:meta`, with `as *`,
and in the global `call()`. The report names the argument. It is a string when it is one of these:

- A name with or without quotes, also with `#{ }`.
- A sum with a string: `"theme-" + $name`. The same holds for `-` and `/`.
- A string before `or`, or after `and`: `"double" or $function`.
- A variable of the file that holds such a string in each of its assignments.

[`sass/no-global-function-names`](no-global-function-names.md) reports the global `call()` too, for
its module.

## Known limits

- The value of a parameter, a loop variable, a variable of another file, or a variable that takes its
  value from another variable gets no report.
- The result of a function gets no report: `meta.call(string.unquote("double"), 4px)`. The same holds
  for `if()` and for a list of arguments with `...`.

## BAD

```sass
@use "sass:meta"

@function double($n)
  @return $n * 2

.card
  padding: meta.call("double", 4px)
```

```sass
@use "sass:meta"

$name: "double"

.card
  padding: meta.call($name, 4px)
```

## GOOD

```sass
@use "sass:meta"

@function double($n)
  @return $n * 2

.card
  padding: meta.call(meta.get-function("double"), 4px)
```

```sass
.card
  padding: double(4px)
```
