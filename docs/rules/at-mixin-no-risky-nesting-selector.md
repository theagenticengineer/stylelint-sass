# sass/at-mixin-no-risky-nesting-selector

Disallow `&` past the start of a selector, in a nested rule of a mixin.

**Default**: off (opt-in)
**Fixable**: No

## Why?

In a mixin, `&` holds the selector of the caller too. In `.title` of a mixin, `.dark &` puts `.dark`
in front of the caller: a caller `.card` gets `.dark .card .title`. The code reads as if `.dark`
stood beside `.title`. One selector at the top of the mixin shows the place of each name.

## Configuration

```json
{
  "sass/at-mixin-no-risky-nesting-selector": true
}
```

## How to repair a report

Write one selector, beside the outer rule of the mixin. In it, `&` is the caller:

- Write `&` and the outer selector in the place of the old `&`: `.title` and `.dark &` become
  `.dark & .title`. When the outer selector has its own `&`, as `&:hover` does, write it with no new
  `&`: `.dark &:hover`.
- For an outer list, write one selector for each item: `.a, .b` and `.dark &` become
  `.dark & .a, .dark & .b`. In an argument, keep the list in one place, and write the text beside
  `&` with each item: `.c:not(&-x)` becomes `.c:not(& .a-x, & .b-x)`.
- When the inner rule is a list too, write each other selector after the outer one: `.dark &, .icon`
  in `.title` becomes `.dark & .title, & .title .icon`. Where `@at-root` takes the inner rule out of
  `.title`, a selector with no `&` stays as it is: `@at-root .dark &, .icon` becomes
  `@at-root .dark & .title, .icon`.
- An outer selector that `@at-root` takes out of the rules, after the word or in its block, gets no
  new `&`. Write the new rule after `@at-root` too, or in the same block.
- Three levels take two turns: the first turn gives two levels, and the rule reports again.

Keep the order of the source, because the order of the CSS can decide which rule wins:

- The statements above the inner rule stay in the outer rule. The ones below it go to a second outer
  rule, below the new one.
- An at-rule between the two rules moves out whole, such as `@media`, `@each` or `@if` with its
  `@else`. In it, the new rule stands beside a copy of the outer rule, which holds the other
  statements of the at-rule.

`recommended` reports the second outer rule with `no-duplicate-selectors`, and often with
`no-descending-specificity`. Turn both rules off for this line.

A caller must stand around the new rule. At the top of a file, Sass writes the `&` of
`.dark & .title` as it is. For a mixin that you include there, write `.dark .title`.

## What the rule reads

The rule reads `@mixin` and `=`. `@media`, `@if` or `@at-root` can stand between the two rules. Each
selector of a list gets its own report.

These forms pass:

- `&` at the start alone: `&:hover`, `&-icon` and `& > .icon`.
- `.dark &` at the top of a mixin, where `&` is the caller and nothing else.
- `.dark &` in the content of an `@include`, which belongs to the caller.
- `.dark &` in `@at-root .title`, where `&` holds no caller.
- A rule with an interpolation that stands alone, as in `.a #{$list}`, or with `#{&}`, and `.dark &`
  directly inside it. Its value can hold a list or `&`, and one selector can give other CSS.
- Two `&` in one selector, as in `& + &`, directly in a list such as `.a, .b`. Sass takes each pair.
- A rule that reads a variable which the rule around it sets, or an at-rule between the two. The new
  rule stands outside the block of that variable. A statement below the rule that reads one counts
  too, and so does an earlier branch of the same `@if`.
- A rule in a loop, when a statement above it can read a variable that the loop set in the turn
  before, as with `$size: 1px !default`. Two blocks make a new variable in each turn.
- A rule inside `.a-#{$i}`, when that outer rule sets `$i`, also as the variable of a loop. A copy
  of the selector can then get another name.
- A rule in a block of `@at-root` that holds another statement.

Known limits:

- An interpolation that touches a name counts as a part of the name, as in `.a-#{$i}`. When its
  value holds a comma, one selector gives other CSS.
- When `@media` stands between the two rules, and another `@media` stands around it, in the mixin or
  at the caller, Sass can write the statements in another order. The same goes for an `@at-root`
  with a query that leaves an at-rule around it, such as `@at-root (without: supports)` in
  `@supports`.
- Sass reads `&` in `:not()`, `:is()`, `:where()`, `:has()`, `:host()` and the like, and writes it
  as text in another argument, such as `::part(&)`. The rule reports that `&` too.

## BAD

```sass
=dark-title
  .title
    .dark &
      opacity: 1
```

```sass
=dark-title
  .title
    opacity: 0.8
    &:not(.dark &)
      opacity: 0.5
```

## GOOD

```sass
=dark-title
  .dark & .title
    opacity: 1
```

```sass
=dark-title
  .title
    opacity: 0.8
  & .title:not(.dark & .title)
    opacity: 0.5
```

```sass
=dark-title
  .dark &
    opacity: 1
  .title
    &:hover
      opacity: 0.8
```

```sass
=dark-titles
  @each $theme in dark, dim
    .#{$theme} & .title
      opacity: 1
    .title
      .icon-#{$theme}
        opacity: 0.8
```
