# sass/block-no-redundant-nesting

Disallow a rule whose one statement is another rule.

**Default**: off (opt-in)
**Fixable**: No

## Why?

A rule that holds one other rule adds a level of indent and no CSS of its own. One selector says the
same in one line less, and the code below it moves to the left.

## Configuration

```json
{
  "sass/block-no-redundant-nesting": true
}
```

This rule asks for the opposite of
[`sass/selector-nest-combinators`](selector-nest-combinators.md) with `"always"`. Turn on one of the
two.

## How to repair a report

The report stands at the inner rule. Write the two selectors as one:

- Without `&`, write the inner selector after the outer one: `.card` and `> .title` become
  `.card > .title`.
- With `&`, write the outer selector in the place of each `&`: `.card` and `&:hover` become
  `.card:hover`.

A `//` comment beside the outer selector, or between the two, moves above the new rule.

## What the rule reads

These forms pass:

- A rule with a second statement, such as a declaration, a variable or a `/* */` comment.
- A list in one of the two rules.
- `@media`, `@at-root` or another at-rule between the two.
- An inner `&` past the start of its selector, when the outer selector starts with a sign, as in
  `> a`.
- A selector with an interpolation that stands alone, as in `#{$list} .a`. It can hold a list.
- An inner `&` past the start of its selector, as in `.dark &`, when a third rule or a mixin stands
  around the two. There, `&` also holds the selector of the third rule, and one selector gives other
  CSS.

Known limits:

- An interpolation that touches a name counts as a part of the name, as in `.a-#{$i}`. When its value
  holds a comma, such as `.a#{".b, .c"}`, one selector gives other CSS.
- A file that another file loads inside a rule, with a nested `@import`, has that rule around it.
  There, one selector for `.card` and `.dark &` gives other CSS.

## BAD

```sass
.card
  .title
    padding: 8px
```

```sass
.card
  &:hover
    > a
      padding: 8px
```

```sass
.card
  .dark &
    padding: 8px
```

## GOOD

```sass
.card .title
  padding: 8px
```

```sass
.card:hover > a
  padding: 8px
```

```sass
.dark .card
  padding: 8px
```

```sass
.card
  margin: 0
  .title
    padding: 8px
```
