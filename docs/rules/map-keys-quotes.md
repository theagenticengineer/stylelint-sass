# sass/map-keys-quotes

Require quotes around the keys of a map.

**Default**: off (opt-in)
**Fixable**: No

## Why?

A key with no quotes can be more than text. Sass reads `red` as a color, so
`map.get((red: 1), "red")` finds nothing. Quotes make each key a string.

## Configuration

```json
{
  "sass/map-keys-quotes": "always"
}
```

### Options

`"always"` asks for quotes around each key that is text.

## How to repair a report

Put the key in quotes: `a: 1` becomes `"a": 1`, and `col-#{$i}: 1` becomes `"col-#{$i}": 1`. Then
look at each place that reads the map, in other files too:

- **The name of a color**: put it in quotes, with the spelling of the key, in each place that looks
  the key up, sets it or compares it. `map.get($m, red)` and `map.get($m, #f00)` become
  `map.get($m, "red")`. A variable that holds the name needs the quotes too. Each other name works
  with and with no quotes.
- **A key that goes to the CSS as a value**: write it in `#{ }`, because the CSS gets the quotes
  too. After `@each $name, $value in $m`, `transition-property: $name` becomes
  `transition-property: #{$name}`.
- **A key with a text after it**: `$name + "-in"` and `$name + -in` become `#{$name}-in`. After the
  name of a color, leave `$name + "-in"` as it is: Sass puts that text in quotes with each form of
  the key.
- **A color that a function reads**, such as `color.mix($name, white)`: the key has to stay a color.
  Turn the rule off for the line.

A key in `#{ }`, such as `.#{$name}`, stays as it is.

## What the rule reads

The rule reads each map: in a variable, in another map, in the arguments of a function or an
`@include`, in `@return` and in `@use … with ( )`. Each key gets its own report.

These keys pass, because quotes make another key of them:

- A number, `null`, `true` and `false`.
- A variable, an operation and the call of a function.
- A list, such as `a b` or `(a, b)`.
- A name with an escape, such as `a\.b`, and a text such as `url(a.png)`.
- A color such as `#fff`. The name of a color passes too, in a map with such a color, a variable or
  a call among its keys.

Known limit: one loop can write two kinds of keys to the CSS, such as names with no quotes beside
names in quotes, or beside numbers or colors with a text after them. No one form then gives the same
CSS for both kinds. Write the keys in one form first.

## BAD

```sass
$fonts: (Helvetica: 14px, Arial: 25px)
```

```sass
$themes: (red: #c00, blue: #00c)
```

## GOOD

```sass
$fonts: ("Helvetica": 14px, "Arial": 25px)
```

```sass
$weights: (400: "normal", 700: "bold")
```

```sass
$names: (#fff: "white", red: "red")
```
