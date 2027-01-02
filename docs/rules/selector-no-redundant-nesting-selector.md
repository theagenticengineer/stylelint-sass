# sass/selector-no-redundant-nesting-selector

Disallow redundant nesting selectors (`&`) that don't add meaning. A lone `&` at the start of a
selector that doesn't concatenate or use pseudo-classes/elements produces the same output as omitting
it.

**Default**: `true`
**Fixable**: Yes (removes the redundant `&`), and off on `.sass`

On `.sass` the fix is off in `recommended`, which sets `disableFix: true` on this rule: the
report stays, and it carries no edit. sass-parser writes a fixed node as SCSS, and
`stylelint --fix` stops with an error on a `.sass` file
([#146](https://github.com/theagenticengineer/stylelint-sass/issues/146)). Keep
`disableFix: true` when you set the rule yourself.

## Why?

In Sass nesting, the parent selector `&` is implicitly prepended to nested selectors. Writing
`& .child` inside `.parent` compiles to `.parent .child` -- exactly the same as just writing
`.child`. The explicit `&` adds visual noise without changing the output.

The `&` is only meaningful when it concatenates directly with another token (BEM modifiers like
`&--primary`, pseudo-classes like `&:hover`, pseudo-elements like `&::before`, or compound selectors
like `&.is-active`), or when it appears in a non-first position (`.parent &`).

```sass
// Redundant -- the & adds nothing
.nav
  & li
    display: inline

// Clean -- same compiled output
.nav
  li
    display: inline
```

Removing redundant `&` selectors keeps stylesheets concise and easier to scan.

The rule checks only rules inside another style rule, through any `@media`, `@supports` or
`@include` blocks in between. Elsewhere `&` carries meaning, so the rule accepts it:

- at the root, and in root-level `@media`, `@supports` or `@include` blocks, Dart Sass 1.99 and
  later emit `&` as-is, where CSS reads it as the scoping root
- in a `@mixin`, `&` is the rule that includes the mixin, known only at the `@include`
- in `@at-root`, Sass adds no parent to the selector, so `& .child` and `.child` differ. A query that
  keeps the rules, such as `(without: media)`, changes nothing here

Sass adds the parent to a selector with no `&` alone. So a selector with a second `&` keeps the first
one: `& .item:not(&--open)` and `& + &`.

## Configuration

```json
{
  "sass/selector-no-redundant-nesting-selector": [true, { "disableFix": true }]
}
```

## BAD

```sass
// Redundant & with descendant
.parent
  & .child
    color: red
```

```sass
// Redundant & with child combinator (space after &)
.parent
  & > .child
    color: red
```

```sass
// Redundant & before element selector
.nav
  & li
    display: inline
```

## GOOD

```sass
// No & needed -- simple nesting
.parent
  .child
    color: red
```

```sass
// & for concatenation (BEM)
.btn
  &--primary
    background: blue

  &__icon
    margin-right: 8px
```

```sass
// & for pseudo-class
.link
  &:hover
    text-decoration: underline

  &:focus-visible
    outline: 2px solid blue
```

```sass
// & for pseudo-element
.icon
  &::before
    content: ""
    display: block
```

```sass
// & in compound selector
.card
  &.is-active
    border-color: blue
```

```sass
// & needed, because the selector holds a second one
.menu
  & .item:not(&--open)
    display: none
```

```sass
// & after another selector (parent reference in non-first position)
.child
  .parent &
    color: red
```

```sass
// & at root of @at-root
.component
  @at-root #{&}-wrapper
    display: block
```
