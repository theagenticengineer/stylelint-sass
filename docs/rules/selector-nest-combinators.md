# sass/selector-nest-combinators

Require or disallow a nested rule for each step of a selector.

**Default**: off (opt-in)
**Fixable**: No

## Why?

`.card .title` and a `.title` nested in `.card` give the same CSS. A project that mixes the two
forms has two places to look for one element. This rule holds a project to one form.

## Configuration

```json
{
  "sass/selector-nest-combinators": "always"
}
```

- `"always"` reports each part of a selector that can move to a nested rule: after a combinator, and
  after another part of the same element, as `:hover` in `a:hover`.
- `"never"` reports each rule inside another rule.

With `"always"`, turn off [`sass/block-no-redundant-nesting`](block-no-redundant-nesting.md), which
asks for the opposite. Nested rules also count for the core rule `max-nesting-depth`, which
`recommended` sets to 3. Raise its number, or set it to `null`.

## How to repair a report

With `"always"`, the message names the start of the nested rule:

- `.b` in `.a .b`: put `.b` in a rule inside `.a`.
- `> .b` in `.a > .b`: put `> .b` in a rule inside `.a`.
- `&:hover` in `.a:hover`: put `&:hover` in a rule inside `.a`.

Move each statement of the rule to the innermost rule. In a list such as `a:hover, a:focus`, move the
whole list: `&:hover, &:focus`.

`recommended` turns on `no-duplicate-selectors`, which reports a second outer rule with the same
selector. `.a .b` and `.a .c` give two rules `.a`:

- When one stands right below the other, join them in one `.a`.
- When another rule stands between the two, a join changes the order of the CSS. Keep both, and set
  `no-duplicate-selectors` to `null`.

With `"never"`, write the full selector in a rule of its own, below the rule around it. Keep the order
of the source:

- `.b` inside `.a` becomes `.a .b`, `&:hover` becomes `.a:hover`, and `.b &` becomes `.b .a`.
- In a mixin, an outer selector keeps its own `&`: `.b` inside `&:hover` becomes `&:hover .b`.
- A declaration of `.a` below the nested rule goes to a second `.a`, below the new rule. Set
  `no-duplicate-selectors` of `recommended` to `null` for this form.
- A rule inside a list takes one selector for each pair: `.c` inside `.a, .b` becomes `.a .c, .b .c`.
- An at-rule between the two rules moves out whole, such as `@media`, `@supports`, `@each` or `@if`
  with its `@else`. A declaration in it goes to a copy of the outer rule, inside the at-rule.
- A rule inside `@at-root .a` keeps the word: `.b` becomes `@at-root .a .b`.
- Each rule that reads a variable of the outer rule takes a copy of each statement that sets it: the
  declaration, and an `@if` that changes it later. When the file has a variable with the same name,
  give the copy another name.
- When a loop around the nested rule takes the name of a variable in the outer selector, give the
  variable of the loop another name.
- When the nested rule includes a mixin of the outer rule, or an inner rule changes a variable of
  the outer rule, keep the nested form. Turn the rule off for that line, with
  `// stylelint-disable-next-line sass/selector-nest-combinators` above it.

## What the rule reads

With `"always"`, these forms pass, because the nested form is the same selector or gives other CSS:

- A part before `&`, as in `.dark &`, and the first part after a lone `&`, as in `& .title`.
- An argument, such as `:not(.a .b)`.
- A list whose selectors start with different parts, as in `.a .b, .c .d`.
- A selector with an interpolation that stands alone, as in `#{$list} .a`. It can hold a list.

With `"never"`, these forms pass, because a full selector is the same rule or gives other CSS:

- A rule in the content of an `@include`, a rule in `@at-root`, and a keyframe.
- A rule with an interpolation that stands alone, as in `#{$list}`, and each rule inside it. Its value
  can hold a list or an `&`.
- `.dark &` in a rule of a mixin, or of the content of an `@include`. There, `&` also holds the
  selector of the caller.
- A rule that reads a variable such as `$root: &` of a rule around it, and a rule in an at-rule that
  reads `&`, such as `@if &` or `@each $s in &`. In another place, `&` holds another selector.
- Two `&`, as in `& + &`, and an `&` in an argument, as in `:not(&)`, in a list such as `.a, .b`. Sass
  takes each pair, or the whole list.

Known limits:

- An interpolation that touches a name or an `&` counts as a part of it, as in `.a-#{$i}` and
  `&#{$list}`. When its value holds a comma, such as `.a#{".b, .c"} .d`, the other form gives other
  CSS.
- With `"never"`, a file that another file loads inside a rule, with a nested `@import`, has that rule
  around it. There, the full selector of `.dark &` gives other CSS.

## BAD

The examples show `"always"`.

```sass
.card .title
  padding: 8px
```

```sass
.card > a:hover
  padding: 8px
```

```sass
a:hover, a:focus
  padding: 8px
```

## GOOD

```sass
.card
  .title
    padding: 8px
```

```sass
.card
  > a
    &:hover
      padding: 8px
```

```sass
a
  &:hover, &:focus
    padding: 8px
```

```sass
.card
  .dark &
    padding: 8px
  &:not(.wide .title)
    margin: 0
```
