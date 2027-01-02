# sass/at-root-no-redundant

Disallow an `@at-root` that changes nothing.

**Default**: off (opt-in)
**Fixable**: No

## Why?

`@at-root` takes its content out of the rules around it. At the top of a file it has no rule to
leave, and a selector with `&` already says where the parent goes. The CSS is the same without it,
and the code says less.

## Configuration

```json
{
  "sass/at-root-no-redundant": true
}
```

## How to repair a report

- `@at-root` with a selector: remove the word and keep the selector. `@at-root .dark &` becomes
  `.dark &`.
- `@at-root` with a block, or with a query such as `(without: media)`: remove the line, and move its
  block one step to the left.

The CSS stays the same. `sass/declarations-before-nesting` of `recommended` can then report a
declaration below the rule, because it reads no rule in `@at-root`.

## What the rule reads

The rule reports an `@at-root` in these places:

- Where no style rule stands around it: at the top of the file, or in `@media`, `@if` or a loop
  there.
- In `@keyframes`, which Sass takes out of each style rule.
- In a style rule, when each selector of `@at-root` has `&`, as `.dark &` and `&-title` do.
- With a query that takes away nothing that stands around it, such as `(without: media)` in a file
  with no `@media`.

These forms pass:

- `@at-root .title` in a rule, in a mixin and in the content of an `@include`. The rule around it
  would stand in front of `.title`.
- A list with one selector that has no `&`.
- `#{&}`, which writes the parent as text: `@at-root a#{&}`.
- `& #{$list}`. An interpolation that stands alone can hold a second selector.
- A query in a mixin, or in the content of an `@include`, that can take an at-rule away. The caller
  can stand in that at-rule.
- A query that only Sass can read, with a string or a variable in it.
- A block that sets a variable, or holds a mixin, a function or an `@import`. `@at-root` keeps these
  to itself.
- In a style rule, a block that leaves that rule and holds an at-rule, a declaration or a `/* */`
  comment beside its rules.

Known limits:

- A file that another file loads inside a rule, with a nested `@import`, has that rule around it.
  Its `@at-root` at the top gets a report, and there it changes the CSS.
- An interpolation that touches a name counts as a part of the name, as in `&-#{$i}`. When its value
  holds a comma, the CSS can change without `@at-root`.
- Sass writes `&` in an argument such as `::part(&)` as text, and the rule reads it as the parent.
  Without `@at-root`, the rule around it then stands in front of `::part(&)`.
- In a style rule, an `@at-root` inside another `@at-root` passes when its selector has no `&`.

## BAD

```sass
@at-root .card
  padding: 8px
```

```sass
.card
  @at-root .dark &
    opacity: 1
```

```sass
.card
  @at-root
    &-title
      opacity: 0.8
```

```sass
.card
  @at-root (without: media)
    .title
      opacity: 0.8
```

## GOOD

```sass
.card
  padding: 8px
```

```sass
.card
  .dark &
    opacity: 1
```

```sass
.card
  @at-root .card-title
    opacity: 0.8
```

```sass
.card
  @media print
    opacity: 0.5
    @at-root (without: media)
      .title
        opacity: 0.8
```
