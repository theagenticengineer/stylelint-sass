# sass/keyframe-declaration-no-important

Disallow `!important` in a keyframe.

**Default**: `true`
**Fixable**: No

## Why?

A browser drops a declaration with `!important` inside `@keyframes`. So the animation runs without it.
Sass writes the declaration to the CSS with no error and no warning.

The core rule `keyframe-declaration-no-important` throws `Not yet implemented` on a `.sass` file. This
rule reads the mark from the source text, and `recommended` turns the core rule off.

## Configuration

```json
{
  "sass/keyframe-declaration-no-important": true
}
```

## What the rule reports

- `!important` in each declaration inside `@keyframes`, also with a vendor prefix such as
  `@-webkit-keyframes`: a property, a custom property and a child of a nested property.
- A declaration in a branch, in a loop and in the content block of an include inside `@keyframes`.
- A Sass variable inside `@keyframes`, such as `$top: 1px !important`. The mark travels with the value.

[`sass/declaration-no-important`](declaration-no-important.md) reports the mark in each declaration
of the file. With both rules on, a keyframe gets two reports.

## What the rule skips

- `!important` outside `@keyframes`, also in a variable that a keyframe uses.
- The body of a mixin that `@keyframes` includes. The rule reads the text inside `@keyframes`.
- The content block of a mixin that writes `@keyframes` itself, such as `+keyframes(fade)`.
- A mark in an argument, in parentheses, in a map or in an interpolation: `+fade(0 !important)`,
  `opacity: (0 !important)` and `opacity: 0 #{"!important"}`.
- An at-rule with an interpolated name, such as `@#{"keyframes"}`.
- A branch of the CSS `if()` function: `if(sass(true): 0 !important)`.

## Disable comments

A disable comment names this rule: `sass/keyframe-declaration-no-important`. A comment for the core
name has no effect on this rule.

## BAD

```sass
@keyframes fade
  from
    opacity: 0 !important
```

```sass
@keyframes slide
  to
    margin:
      top: 1px !important
```

## GOOD

```sass
@keyframes fade
  from
    opacity: 0
```

```sass
.card
  opacity: 0 !important
```
