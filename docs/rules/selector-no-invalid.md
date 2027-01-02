# sass/selector-no-invalid

Disallow invalid selectors.

**Default**: `true`
**Fixable**: No

## Why?

A browser drops a rule whose selector is invalid CSS. Sass stops at some of these selectors, such as
`:nth-child(2n+)`. It writes the others to the CSS as they are, such as `.card::before span`, so
the fault reaches the browser with no warning.

The core rule `selector-no-invalid` reads a selector as CSS. On a `.sass` file it reports valid
Sass: a placeholder in a selector list (`.a, %card`) and a suffix of the parent selector that
starts with a digit (`&-1`). This rule runs the core rule on the selectors as CSS, where each
Sass-only part is a CSS part of the same length:

| In the `.sass` file | What the core rule reads |
| ------------------- | ------------------------ |
| `%card`             | `.card`                  |
| `&-1`, `&__el`      | `.xx`, `.xxxx`           |
| `&`                 | `*`                      |

The report names the selector as the author wrote it, at its place in the file.

## Configuration

```json
{
  "sass/selector-no-invalid": true
}
```

`recommended` turns this rule on, and leaves the core rule off.

## `::ng-deep`, `::v-deep` and `::deep`

Angular, Vue and Blazor compile these pseudo-elements away, so a selector can go on after them:

- Beside `&`, the rule accepts them: `&::ng-deep .x`, `&:hover ::v-deep .x`, `&::deep .x`.
- With no `&` in the selector, the rule reports them, as stylelint-scss does: `::ng-deep .x`,
  `:host ::ng-deep .x`. Nest the selector and write `& ::ng-deep .x`, or use a disable comment.

## Supported Stylelint versions

Stylelint 17.10.0 added the core rule. On an older Stylelint, this rule reports nothing.

## What the rule skips

- A selector with interpolation, such as `.icon-#{$name}`. Sass builds it at compile time.
- A selector of `@keyframes`, such as `from` and `50%`.
- A comment inside or after the selector.
- A fault that Sass creates when it joins the parent selector: `& span` inside `.card::before`
  gives `.card::before span`. The rule reads each selector alone.

A selector that sass-parser refuses, such as `a:is()`, is a `CssSyntaxError` of the file.

## Disable comments

A disable comment names this rule:
`sass/selector-no-invalid`.
A comment for the core name has no effect on this rule.

## BAD

```sass
// a combinator after a pseudo-element
.card::before span
  top: 0
```

```sass
// the same fault behind a placeholder
.card, %base::before span
  top: 0
```

```sass
// a pseudo-element inside :not()
.card:not(::before)
  top: 0
```

```sass
.list
  // an+b with no b
  &-item:nth-child(2n+)
    top: 0
```

## GOOD

```sass
.card, %base
  top: 0

.card %base:hover
  top: 0
```

```sass
.grid
  &-1, &__cell
    top: 0

  @at-root .theme &
    top: 0
```
