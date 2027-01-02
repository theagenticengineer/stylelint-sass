# sass/at-mixin-argumentless-call-parentheses

Require or disallow the parentheses of an `@include` with no argument.

**Default**: off (opt-in)
**Fixable**: No

## Why?

`+box` and `+box()` are the same call. One form in the whole project makes the calls easy to read and
to search. With `"never"`, the parentheses of a call show that it passes an argument.

## Configuration

```json
{
  "sass/at-mixin-argumentless-call-parentheses": "never"
}
```

- `"never"` reports the empty parentheses: `+box()`.
- `"always"` asks for them: `+box()`.

## How to repair a report

- With `"never"`, take the parentheses and the space before them away. Keep one space before `using`:
  `+box()using ($gap)` becomes `+box using ($gap)`.
- With `"always"`, put `()` after the name of the mixin: `+box using ($gap)` becomes
  `+box() using ($gap)`.

The CSS stays the same, also for a mixin with defaults or with a rest argument.

## What the rule reads

- Each `@include` and each `+`, with and without a content block, also with the namespace of a
  module, such as `+theme.box()`.
- The parentheses after `using` belong to the content block, and they pass.
- A call with a comment in its parentheses passes: `+box(/* no gap */)`.
- The declaration `=box()` and the call `@content()` pass.

## BAD

The examples show `"never"`.

```sass
=box
  padding: 1px

.card
  +box()
```

```sass
=box
  padding: 1px
  @content

.card
  @include box()
    margin: 1px
```

## GOOD

```sass
=box($gap: 1px)
  padding: $gap
  @content

.card
  +box
  +box(2px)

.note
  @include box
    margin: 1px
```
