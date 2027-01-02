# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Added

- `sass/property-no-unknown` reports an unknown property, such as `colr`. It reads a child of a
  Sass nested property by its full name, so `size` under `font:` passes and `sise` is reported
  as `font-sise`. In a mixin body and in the content block of an include, a descriptor such as
  `src` passes too, because the block can land in `@font-face`. `recommended` turns it on
  ([#181]).
- `sass/declaration-property-value-no-unknown` reports an unknown value, such as
  `display: blok`. A value with a Sass expression stays silent: a variable, interpolation, a
  Sass function, an operator outside `calc()`. `recommended` turns it on ([#183]).
- `sass/declaration-nested-properties-no-divided-groups` reports a nested property that is
  written in more than one group in a block, such as two `font:` groups. `recommended` turns it
  on ([#183]).
- `sass/declaration-block-no-duplicate-properties` reports a property that a block holds twice.
  It reads a child of a Sass nested property by its full name, so `top` under `margin:` and
  `margin-top` are one property. `recommended` turns it on, and accepts a fallback value of
  another syntax ([#187]).
- `sass/declaration-no-important` reports `!important`, with and without a space before it,
  also on a declaration with an interpolated name and on a Sass variable. It is opt-in
  ([#187]).
- `sass/declaration-block-no-redundant-longhand-properties` reports longhand properties that one
  shorthand property can replace, such as the four `margin-*` sides. It is opt-in ([#187]).
- `sass/function-no-missing-interpolation-in-custom-property` reports a Sass function call outside
  `#{}` in a custom property, such as `--size: math.div(16px, 2)`, which reaches the CSS as text.
  `recommended` turns it on ([#193]).
- `sass/dollar-variable-no-missing-interpolation` reports a Sass variable outside `#{}` where
  the CSS needs its text: in a custom property, after `@keyframes`, and a quoted string in a
  property such as `animation-name`. `recommended` turns it on ([#193]).
- `sass/dollar-variable-no-missing-interpolation` and
  `sass/function-no-missing-interpolation-in-custom-property` read a function of CSS too. They report
  `$gap` and `math.div(4px, 2)` in its `result` and in the default of a parameter, which reach the
  CSS as text ([#219]).
- `sass/function-no-unknown` reports a call of a function that neither CSS nor Sass nor the file
  defines, such as `clac(1px)`. It takes the place of the core rule, which stays off.
  `recommended` turns it on. In a project on `@import`, a partial that calls a function of another
  partial gets a report: load the function with `@use`, or name it in `ignoreFunctions` ([#195]).
- `sass/load-no-partial-leading-underscore` reports the underscore of a partial in a load URL, such
  as `@use "ui/_card"`. `sass/load-partial-extension` reports `.sass` and `.scss` there, or
  requires an extension with `"always"`. Both read `@use`, `@forward`, `@import` and
  `meta.load-css()`. `recommended` turns both on ([#197]).
- `sass/operator-no-newline-after` and `sass/operator-no-newline-before` report a line break beside
  an operator, such as `$a +` with its right operand on the next line. A slash that Sass writes to
  the CSS stays accepted. No form of a long sum on several lines passes both rules: give a part of
  it a name in a variable. `recommended` turns both on ([#203]).
- `sass/function-quote-no-quoted-strings-inside` reports `quote()` around a string in quotes, and
  `sass/function-unquote-no-unquoted-strings-inside` reports `unquote()` around a string without
  quotes. Sass returns both strings as they are. Both read `string.quote()`, an alias, and a
  variable of the file. `recommended` turns both on ([#204]).
- `sass/no-slash-division` reports `/` as a division that Sass 1 runs, such as `$gap / 2` and
  `$half: 1px / 2`. Dart Sass 2 writes the slash to the CSS, as `7px / 2`, with no error and no
  warning. `math.div()` or `calc()` divides, and `#{$a}/#{$b}` separates two values. The slash of
  `font: 12px/1.5`, `calc()` and `rgb(0 0 0 / 50%)` stays accepted. `recommended` turns it on
  ([#160]).
- `sass/function-color-channel` reports the functions of `sass:color` that read one channel, such as
  `color.red()`, `color.hue()` and `color.alpha()`. Dart Sass 2 stops with an error at eight of the
  ten, and warns on the other two, `color.alpha()` and `color.opacity()`. The message names the call
  of `color.channel()` that replaces each one. For a filter such as `color.opacity(50%)`, it names the
  CSS filter `opacity()` ([#230]). `recommended` turns it on ([#161]).
- Four rules report forms that Dart Sass 1 warns about, and that stop Dart Sass 2. `recommended` turns
  them on ([#162]):
  - `sass/dollar-variable-no-undeclared-global` reports `!global` on a variable that the root of the
    file does not declare first.
  - `sass/dollar-variable-no-duplicate-flags` reports a second `!default` or `!global` on one
    variable.
  - `sass/load-no-private-configuration` reports a private variable in `with ( )`, in
    `meta.load-css()` and in `meta.load()`, such as `@use "theme" with ($-gap: 8px)`.
  - `sass/function-call-no-string-name` reports the name of a function in `meta.call()`, such as
    `meta.call("double", 4px)`.
- `sass/selector-no-bogus-combinators` reports a combinator with no selector on one of its sides, such
  as `> .title` at the root, `.card >` around a declaration and `.card:not(> .title)`. Dart Sass 2
  stops there. `recommended` turns it on ([#216]).
- `sass/function-meta-no-escaped-string-name` reports a string that needs an escape as a name in a
  function of `sass:meta`, such as `meta.get-function("a\\:b")`, or as a key of `$with` in
  `meta.load-css()`. Dart Sass 1.109 and 2 warn there, and Dart Sass 3 reads the string in another way.
  The message names the repair, such as `a\:b` without quotes. `recommended` turns it on ([#211]).
- `sass/function-no-list-slash` reports `list.slash()`, which Dart Sass 2 deprecates:
  `$row / $column` makes the same list there. It is opt-in, because Dart Sass 1 divides at that slash.
  Turn it on in a project that compiles with Dart Sass 2 alone ([#213]).
- `sass/function-if-no-legacy-syntax` reports the old syntax of `if()`, such as `if($a, 1px, 2px)`.
  Dart Sass 1.95.0 and later warn there. Write `if(sass($a): 1px; else: 2px)`, which needs Dart Sass
  1.95.0. `recommended` turns it on: set the rule to `null` for an older version ([#229]).
- `sass/function-color-no-css-filter` reports `color.grayscale()` and `color.invert()` with a number,
  such as `color.grayscale(50%)`. Dart Sass deprecates them there. Write the CSS filter
  `grayscale(50%)`. `recommended` turns it on ([#230]).
- `sass/keyframe-declaration-no-important` reports `!important` inside `@keyframes`, where a browser
  drops the declaration. `recommended` turns it on ([#238]).
- `sass/annotation-no-unknown` reports an unknown annotation, such as `!importnt`, in a custom property
  and in the `result` of a function of CSS, which Sass writes as text. It also reports an `!important`
  before the end of a value, as in `margin: 1px !important 2px`. `recommended` turns it on ([#238]).
- `sass/no-unused-private-members` reports a private variable, function, mixin or placeholder that its
  own file never uses, such as `$-gap` or `=_reset`. `recommended` turns it on. In a project on
  `@import`, a partial that shares a private member with another file gets a report: set the rule
  to `null` there ([#262]).
- Three opt-in rules for comments. They read each `//` line of a group, and a comment after code, which
  has no node in the tree of sass-parser ([#266]):
  - `sass/comment-no-loud` reports a `/* */` comment. `ignore: ["preserved-comments"]` accepts a
    licence with `/*!`.
  - `sass/double-slash-comment-inline` requires or disallows a `//` comment on a line of code.
  - `sass/double-slash-comment-whitespace-inside` requires or disallows a space after `//`.
- Three opt-in rules for selectors ([#268]):
  - `sass/selector-class-pattern` checks the name of each class. `resolveNestedSelectors: true` also
    checks the class that `&-suffix` builds.
  - `sass/selector-nest-combinators` requires or disallows a nested rule for each step of a selector.
  - `sass/block-no-redundant-nesting` reports a rule whose one statement is another rule.
- Three opt-in rules for at-rules ([#270]):
  - `sass/at-root-no-redundant` reports an `@at-root` that changes nothing.
  - `sass/at-mixin-no-risky-nesting-selector` reports `.dark &` in a nested rule of a mixin.
  - `sass/at-each-key-value-single-line` asks for `@each $key, $value in $map` where a loop over the
    keys reads each value.
- Three opt-in rules for functions and maps ([#273]):
  - `sass/function-calculation-no-interpolation` reports `calc(#{$gap} + 1px)`, which Sass computes
    with no `#{ }`.
  - `sass/function-disallowed-list` reports each call of a Sass function that the project lists.
  - `sass/map-keys-quotes` asks for quotes around each key of a map that is text.
- Two opt-in rules for named arguments ([#275]):
  - `sass/at-mixin-named-arguments` asks for `+size($width: 1px)` with `"always"`, and for
    `+size(1px)` with `"never"`.
  - `sass/at-function-named-arguments` asks for the same in a call of a Sass function.
- Three opt-in rules for the policy of variables ([#277]):
  - `sass/dollar-variable-default` asks for `!default` on a variable that gets its first value.
  - `sass/dollar-variable-first-in-block` asks for the variables of a block above its other
    statements, where the move keeps the CSS.
  - `sass/dollar-variable-no-namespaced-assignment` reports `config.$gap: 3px`.
- Three opt-in rules that ban or require a feature of Sass ([#281]):
  - `sass/no-dollar-variables` reports each declaration of a variable. `ignoreInside` and
    `ignoreInsideAtRules` accept the variables of some blocks.
  - `sass/media-feature-value-dollar-variable` requires or disallows a variable as the value of a
    media feature, also in a range such as `(400px <= width <= 700px)`.
  - `sass/declaration-nested-properties` requires or disallows nested properties, such as `size` under
    `font:`.
- Three opt-in rules for the colon of a variable ([#282]):
  - `sass/dollar-variable-colon-space-after` asks for `$gap: 1px` with `"always"`, and for
    `$gap:1px` with `"never"`.
  - `sass/dollar-variable-colon-space-before` reports `$gap : 1px` with `"never"`, and asks for it
    with `"always"`.
  - `sass/dollar-variable-colon-newline-after` asks for a line break before a value on several
    lines, and accepts a map beside its colon.
- Five opt-in rules for parentheses ([#283]):
  - `sass/at-mixin-parentheses-space-before` reports `=size ($width)` with `"never"`, and asks for
    the space with `"always"`.
  - `sass/at-function-parentheses-space-before` does the same for `@function double ($n)`.
  - `sass/at-else-if-parentheses-space-before` asks for `@else if ($wide)` with `"always"`, and for
    `@else if($wide)` with `"never"`.
  - `sass/at-mixin-argumentless-call-parentheses` reports `+box()` with `"never"`, and asks for it
    with `"always"`.
  - `sass/at-rule-conditional-no-parentheses` reports `@if ($wide == true)`, and accepts the
    parentheses that a condition needs.
- Four opt-in rules for empty lines ([#285]):
  - `sass/at-else-empty-line-before` reports an empty line above `@else`.
  - `sass/dollar-variable-empty-line-before` and `sass/dollar-variable-empty-line-after` ask for an
    empty line above and below a variable, or for none. `except` and `ignore` name other places, such
    as the first line of a block.
  - `sass/double-slash-comment-empty-line-before` does the same above a `//` comment, and reads the
    `//` lines below each other as one comment.

### Changed

- `recommended` accepts private members. The patterns of `sass/dollar-variable-pattern`,
  `sass/at-mixin-pattern`, `sass/percent-placeholder-pattern` and `sass/at-function-pattern` take
  one leading `-` or `_`, which Sass reads as the mark of a private module member: `$-gap`,
  `%_base`, `=-box`, `@function _double` ([#179]).
- The four pattern rules take the option `true`, which selects that default pattern. An empty
  string is an invalid option ([#179]).
- `recommended` turns on the core rule `comment-no-empty`, which reports an empty `//` comment
  and an empty `/* */` comment ([#179]).
- `stylelint --fix` now stops with a clear error on a `.sass` file, and the `.sass` file stays
  as it is. Before, every `.sass` file of the run was rewritten as SCSS, because sass-parser
  writes every node as SCSS. In a run that mixes `.css` and `.sass` files, the `.css` files are
  fixed, then the run stops with no report ([#146]).
- `recommended` sets `disableFix: true` on its fixable rules: `length-zero-no-unit`,
  `shorthand-property-no-redundant-values`, `selector-no-deprecated`,
  `sass/operator-no-unspaced` and `sass/selector-no-redundant-nesting-selector`. Every report
  stays, and no report carries an edit, because the edit of a `.sass` node is SCSS ([#146]).
- `sass/at-if-no-null` reads `@else if` too, and names the clause ([#200]).
- `sass/dimension-no-non-numeric-values` reads each Sass expression: `@include`, `@if`, `@each` and
  the defaults of a mixin. It knows each CSS unit, such as `fr` and `dvh`. The report names the
  dimension, so in a value on several lines it moves to the line of the dimension, and a value with
  two dimensions gets two reports ([#200]).
- `sass/operator-no-unspaced` reads the arguments of each function, such as `calc(100%/3)` and
  `f($n+1)`, the operators inside `#{}`, in `@media`, in `@supports` and in each Sass at-rule. Code
  that passed can get new reports. The report names the operator, so in a value on several lines it
  moves to the line of the operator ([#200]).
- `sass/percent-placeholder-pattern` reads each placeholder of a selector, such as `.a, %fooBar` and
  `.a %fooBar`. The report covers the placeholder alone. A custom pattern gets the bare name, so a
  pattern that accepts `foo:hover` needs `foo` alone now. The rule reads the tree of sass-parser.
  With another parser, such as postcss-scss, it gives no report now ([#184]).
- `sass/no-duplicate-dollar-variables` and `sass/no-duplicate-mixins` take the option
  `nestedScopes: true`, which compares a name with the scopes around it too. For variables it also
  reports an accumulator in a loop, an assignment in `@if` that changes an outer variable, and a
  second `!global` write in the file, also when the root declares no such variable ([#184]).
- `sass/no-duplicate-load-rules` reads each URL of an `@import` list, and a URL in `url()` with no
  quotes. A second `url(a.css)` gets a new report, also after `"a.css"`. The report covers the URL
  and its queries. With a parser other than sass-parser, a second `@use` or `@forward` of one file
  gives no report now ([#184]).
- The four pattern rules refuse an invalid regular expression and the empty patterns `"/"` and
  `"//"`, which turned a rule off with no message ([#184]).
- `sass/no-global-function-names` names replacements that Dart Sass 2 runs with no warning:
  - `red()`, `green()`, `blue()`, `hue()`, `saturation()` and `lightness()` give way to
    `color.channel()`, with the channel and the color space.
  - `darken()`, `lighten()`, `desaturate()`, `opacify()`, `fade-in()`, `transparentize()` and
    `fade-out()` give way to `color.scale()` or `color.adjust()`.
  - `feature-exists()` has no replacement, and `meta.feature-exists()` gets a report too ([#161]).
- `sass/operator-no-unspaced` reports a slash beside `min()` and `max()` when Sass divides there,
  such as `max($gap, 3px)/2`. It accepts a slash that Sass writes to the CSS inside an
  interpolation or a CSS function of `calc()`, such as `calc(#{1px/2})`. It also accepts a slash
  beside a variable of the file that holds text, a list or a calculation that Sass keeps, such as
  `font: $size/1.5` with `$size: clamp(1rem, 2vw, 3rem)` ([#160]).
- `sass/no-global-function-names` reports more calls: `keywords()`, `get-mixin()`, `get-module()`,
  `load()`, `module-functions()`, `module-mixins()`, `module-variables()`, a name with `_` such as
  `map_get()`, and `saturate()`, `invert()`, `grayscale()`, `alpha()` and `opacity()` on a color.
  The CSS functions of the same names stay accepted. It also reads `#{}` in a selector and in a
  property name. The report names the function, so in a value on several lines it moves to the line
  of the call ([#161]).
- `sass/no-global-function-names` reads `color.hwb()` as a color, so `opacity(color.hwb(1 2% 3%))`
  gets a report, and `invert()` and `grayscale()` of such a color too. Sass runs its own function
  there, and warns ([#212]).
- `sass/no-global-function-names` reports `round()`, `max()`, `min()` and `abs()` where Sass runs its
  own function and warns, such as `round(26.4px)` and `max(-$gap, 1px)`. The functions of CSS stay
  accepted, such as `max($gap, 1px)` and `round(up, $gap, 5px)`. The new option
  `checkUnknownUnits: true` also reports `round($gap)` when the file does not show whether `$gap` has
  a unit ([#162]).

### Fixed

- A core rule such as `color-no-invalid-hex` names the right line and column in a value and in the
  parameters of an at-rule: on several lines, after a comment, two spaces, a tab or a color name.
  `stylelint-disable-line` works on the line of the fault. The reports are the same as before, so a
  disable comment that stands on the old line moves to the line of the report ([#198]).
- `sass/no-unused-private-members` accepts a placeholder with a comment between `&` and a suffix, as
  in `&/* title */-title`, when an `@extend` needs the joined name ([#289]).
- The page of `sass/no-dollar-variables` names the whole outer selector for `$root: &`, the
  conditions of `@while` to `@for`, and `%` and `pi` in a calculation ([#289]).
- `sass/no-color-literals`, which `recommended` turns on, reports a color in the arguments of a
  function: `linear-gradient(red, #336699)`, `color.adjust(#336699, $lightness: 10%)` and
  `var(--line, #ccc)`. So a project can get new reports, and `allowInFunctions: true` accepts these
  colors. `rgba($primary, 0.5)` gets no report any more, because its color comes from a variable.
  The first value decides, so `rgb(0 0 0 / var(--alpha))` keeps its report ([#288]).
- `sass/no-color-literals` names the color alone, in place of the whole declaration ([#198]).
- A rule of the plugin with many reports in one large file is faster: each report finds its place
  with no second read of the file ([#271]).
- `sass/selector-no-invalid` accepts a rule of a `.css` or `.scss` file with a line break after its
  brace, nested rules included. Before, it could report the selector together with the brace, as in
  `Invalid selector ".card {"`. It also reads a selector on two lines, such as `.card` above
  `.title::before span`, and reports a mistake there ([#216]).
- In a `.css` or `.scss` file with a byte order mark that PostCSS or postcss-scss reads, each rule
  of the plugin reads the text at its place, and the report names the right line ([#216]).
- `sass/operator-no-unspaced` accepts a slash that Sass writes to the CSS, such as `12px/1.5` in
  `font`, `1/3` in `grid-area`, `#{$a}/#{$b}`, and `$font: 14px/1.5 Arial, serif` ([#200]).
- `sass/dimension-no-non-numeric-values` accepts a string in quotes, `"#{$n}px"`, a longer name,
  `slide-#{$n}s`, the text of `url()`, the value of a custom property, and a sum of texts such as
  `"fade-" + "in"` ([#200]).
- `sass/no-global-function-names` accepts a function of the file with the name of a global one, a
  function that `@use "sass:math" as *` loads, and a name in a string, a comment or the text of a
  custom property ([#161]).
- `sass/at-function-pattern` accepts a function of CSS, such as `@function --gap()`, with each
  pattern. Its name starts with two hyphens, and Sass writes it to the CSS ([#215]).
- `sass/selector-no-adjacent-compounds` reads the selector alone in a `.css` or `.scss` file. It
  accepts a value such as `[full]minmax(0, 1fr)`, gives one report for a nested rule, and reads a
  selector on two lines. It also reads the lines after a comment in a selector list, reports `*a`,
  and accepts a string inside an interpolation of an attribute value ([#221]).
- The README shows the setup beside another config, such as `stylelint-config-standard`: one override
  for `.sass` files. That config stopped the run on a `.sass` file with a declaration, a variable or
  a `//` comment. `recommended` now turns off `annotation-no-unknown`,
  `keyframe-declaration-no-important` and `comment-whitespace-inside`, which throw on valid Sass
  ([#237]).
- The README shows the setup beside `stylelint-config-standard-scss` and
  `stylelint-config-recommended-scss`: one override for `.scss` files and one for `.sass` files. Both
  configs turn on rules of stylelint-scss that stop the run on valid `.sass` ([#240]).
- The rules read the `<style>` blocks of a `.vue` or `.html` file by the text of the block, through
  postcss-html. A valid block gets no false report, and a mistake gets the report of a file of its
  own. `/syntax` reads `<style lang="sass">` with its disable comments. The README shows the setup,
  with postcss-scss for `<style lang="scss">` ([#222]).
- `recommended` turns off nineteen core rules that `stylelint-config-standard` turns on and that
  report valid Sass, such as `value-no-invalid`, `value-keyword-case` and `rule-empty-line-before`.
  It turns on `nesting-selector-no-missing-scoping-root` outside a mixin, and
  `font-family-no-missing-generic-family-keyword` outside `!important`. `at-rule-no-unknown` accepts
  `@content` with arguments ([#244]).
- `length-zero-no-unit` in `recommended` leaves `0px` alone in a custom property, in a Sass at-rule
  such as `@include` or `@return`, and in the arguments of a function. It still reads those of the CSS
  functions that take a length, such as `translate()`. A `calc()` that reads the value needs the unit
  ([#247]).
- A report on the first line of a `.sass` file with a byte order mark has the column that an editor
  shows. It stood one column too far to the right ([#223]).
- `sass/dollar-variable-no-missing-interpolation` reads each at-rule that Sass writes to the CSS as
  text, such as `@layer`, `@container`, `@property` and an unknown at-rule. It reports `$small` in
  `@container (width > $small)`, and in the parts of an `@import` that Sass writes as text, such as
  `layer()` ([#225]). The message names a variable without the interpolation that touches it, and the
  rule reads a very long word in less than a second ([#233]).
- `sass/function-no-missing-interpolation-in-custom-property` reads the same at-rules. It reports
  `math.div(9px, 2)` in `@container (width > math.div(9px, 2))`, which reaches the CSS as text
  ([#235]).
- `sass/dollar-variable-no-missing-interpolation` reads the header alone in SCSS. It accepts a value
  inside `@keyframes`, `@counter-style` and `@supports` on one line, and reports the name after a
  line break, as in `@keyframes` above `$name` ([#221]).
- `sass/at-if-no-null` marks the whole condition in SCSS that sass-parser reads, and leaves the
  block out of the range. It finds the clause after an empty one on the same line ([#221]).
- `sass/at-if-no-null` accepts a name such as `null-x` and a string such as `"== null"` ([#200]).
- `sass/selector-no-redundant-nesting-selector` accepts `&` beside a second `&`, such as
  `& .b:not(&--c)`, and `&` in `@at-root`. Sass needs both ([#200]).
- `/syntax` reads `<style lang="sass">` when postcss-html holds another copy of PostCSS than Stylelint,
  as in a project that lists an older `postcss`. The run stopped there with
  `Cannot read properties of undefined`. With two copies, a file with no Sass block can still get a
  false report of two core rules, which the README names ([#246]).
- A core rule that reports a part of a selector names the right place on `.sass` when the selector
  has a line break, a comment or spaces. In `.x   .d` it names `.d` at 1:6, where it named 1:4. So a
  disable comment on the line of the class works ([#254]).
  - Each message shows the source text of the selector, as in SCSS. A list on several lines gives a
    message on several lines. A `//` comment and a disable comment are runs of spaces there.
  - The patterns of `selector-nested-pattern` and `selector-disallowed-list` read this text too. A
    pattern for a list on several lines has to take the line break, such as `[\s\S]*` in place of
    `.*`, or set `splitList: true`.
- `sass/dollar-variable-no-missing-interpolation` and
  `sass/function-no-missing-interpolation-in-custom-property` find each custom property of `@supports`
  and of `@import … supports()`. They report `gap(2)` in `(--#{$name}: gap(2))`, `(--é: gap(2))`,
  `(--a\:b: gap(2))` and `(--b: (c: gap(2)))`. They accept a map in the value of another property,
  such as `(top: map-get((--b: gap(2)), --b))` ([#252]).
- An editor that asks for edits, such as the Stylelint extension of VS Code, gets each report on
  `.sass` and on a file with a `<style lang="sass">` block, and no edit. An edit put SCSS into the
  file, such as the braces of `a::before {}`, and the fix of a rule such as `import-notation`
  stopped the run. Each `sass/*` rule now turns the edits off for its file, so the config needs no
  `computeEditInfo: false` ([#242]).
- `/syntax` reads a selector with a line break anywhere inside its parentheses, as Dart Sass does since
  1.84.0. A line break before the `)` of `:is(.a, .b)` gave the file one `CssSyntaxError` and no other
  report ([#251]).
- `/syntax` reads that line break also in a list of selectors where a comment starts a later line,
  such as `.a,` and `/* b */ :is(.c` on two lines ([#263]).
- A percentage selector, such as `0%`, `50%, to` or `#{$step}%`, no longer stops the parser.
  sass-parser rejects it in `@keyframes`, in a mixin and in the content block of a mixin, so such a
  file got one `CssSyntaxError` and no other report. A percentage inside a style rule stays a syntax
  error, as in Sass ([#175]).
- A keyframe selector with an interpolated number and a negative exponent, such as `#{$p}e-1%`,
  no longer stops the parser ([#175]).
- `stylelint-disable-line` works at the end of a line, after a declaration, a variable or an
  at-rule, with `//` and with `/* */`. sass-parser has no node for such a comment, so Stylelint
  never read it. `/syntax` now passes the comment to Stylelint, and the tree that the rules read
  stays the same. A `stylelint-disable-line` comment inside a `stylelint-disable` range of the same
  rule now gives the error "has already been disabled", as in a CSS file ([#190]).
- `stylelint-disable-next-line`, `stylelint-disable` and `stylelint-enable` work after code on a
  line too: after a declaration, a selector, an `@include`, and inside a value on several lines
  ([#209]). Search your `.sass` files for such comments, because each one had no effect until now:
  - `stylelint-disable` after code turns the rule off up to the next `stylelint-enable`, or to the
    end of the file. For one line, write `stylelint-disable-line`.
  - A `stylelint-enable` with no `stylelint-disable` before it, or a second `stylelint-disable` for
    one rule, is an error of Stylelint. The file then gets this error in place of its other reports.
  - Stylelint can report the comment as needless.
- A disable comment works on each line of a group of `//` lines, such as a note on the first line
  and `stylelint-disable-next-line` on the second. Until now only a command on the first line had an
  effect, and a second line in the group broke its list of rules. The effects above hold here too
  ([#209]).
- A `/* */` disable comment works when its rules or its description go on in the next lines
  ([#209]).
- `recommended` no longer reports a valid selector with a placeholder, such as `.a, %card` and
  `.a %card`, or with a numeric suffix of the parent selector, such as `&-1`. The new rule
  `sass/selector-no-invalid` takes the place of the core rule `selector-no-invalid` there. It
  runs the core rule of Stylelint 17.10 or later on the selectors as CSS, and keeps each report
  on invalid CSS, also behind a placeholder: `%card::before span`. New reports: a wrong order of
  pseudo-elements beside `&`, such as `&::before span` and `&-b::before::after`, which the core
  rule leaves alone. `&::ng-deep .x`, `&::v-deep .x` and `&::deep .x` stay accepted ([#188]).
- `recommended` no longer turns on `value-no-invalid` on stylelint 18. The rule reports every
  `$variable` inside a plain function call, such as `double($gap)` or `rgba($c, 0.5)`, and in
  space-separated lists such as `1px solid $c` ([#166]).
- `sass/percent-placeholder-pattern` accepts what follows a name, such as `%a:hover` ([#184]).
- `sass/no-duplicate-dollar-variables` accepts a local variable beside a `!global` one of the same
  name ([#184]).
- `sass/no-duplicate-load-rules` accepts one CSS file for two media, such as `"a.css" screen` and
  `"a.css" print`, a load with a query after a plain one, such as `"a.css"` and `"a.css" print`, and
  a CSS file beside a Sass file of the same name ([#184]).
- The four pattern rules and the options that take a regular expression give the same answer for
  each name when the expression has the flag `g` ([#184]).
- `sass/mixins-before-declarations` and `sass/extends-before-declarations` accept a variable above
  an include or an `@extend`, such as `$gap: 1px` and `config.$gap: 1px`. A variable writes no CSS,
  and an include can need its value ([#279]).

## [0.2.0] - 2026-11-15

Aligns the plugin with stylelint 17.8 through 18.0, sass-parser 0.5 and Dart Sass 1.108.

### Added

- `sass/selector-no-adjacent-compounds`: disallow compound selectors written without whitespace,
  such as `[class]a`, which Dart Sass 1.100 deprecates and Dart Sass 2.3 rejects. It is in
  `recommended` ([#125]).
- `recommended` turns on `selector-no-deprecated` ([#99]), `selector-no-invalid` on
  stylelint 17.10 and later ([#102]) and `value-no-invalid` on stylelint 18 ([#108]). Core
  rules newer than stylelint 17.8 join only when the installed stylelint ships them.
- README: supported versions, the recommended contents, a `stylelint.config.ts` example
  ([#119]), how core rules behave on `.sass` and the known limitations.
- Tests that pin each new stylelint rule through the `.sass` syntax, kept out of `recommended`
  with the reasons: `relative-selector-nesting-notation` ([#100]), `property-layout-mappings`
  ([#101]), `unit-layout-mappings` ([#103]), `value-keyword-layout-mappings` ([#104]),
  `selector-no-unmatchable` ([#105]), `color-named` and `color-no-hex` with `ignoreFunctions`
  ([#106]), `at-charset-rule-no-invalid` ([#107]),
  `declaration-property-custom-property-allowed-list` ([#109]),
  `value-type-custom-property-required-list` ([#110]) and
  `declaration-property-value-no-unknown` ([#117]).
- Tests for the stylelint 18 changes: full-path locators ([#113]), no global `node_modules`
  ([#114]), rules and options of `recommended` on both majors ([#116], [#118]), guards against
  `context.fix` and value imports of postcss ([#115], [#122]). The stylelint 18 CLI and
  `globbyOptions` changes need no plugin change ([#120]).
- Tests for sass-parser 0.5 and Dart Sass: CSS escapes in names ([#123]), selector rule
  positions ([#124]), first-class modules ([#126]) and a map of every Dart Sass 2 fatal
  deprecation to what reports it ([#128]).

### Changed

- The `stylelint` peer range is `>=17.8.0 <19` ([#112]).
- The Node.js floor is `>=20.19.0`, the floor of stylelint 17.8. Stylelint 18 needs Node.js
  22.22.2 or later ([#111]).
- CI runs `check (20)` on stylelint 17.8.0 with sass-parser 0.4.42, `check (22)` on stylelint
  18.0.0 with sass-parser 0.5.6, and `compat` jobs on the other corners ([#112], [#123]).
- `recommended` turns `function-no-unknown` off, which reports user-defined Sass functions
  ([#121]).
- `sass/selector-no-redundant-nesting-selector` checks only rules inside another style rule. A
  root-level `&` (the scoping root since Dart Sass 1.99) and `&` in a `@mixin` stay ([#127]).
- `sass/percent-placeholder-pattern` matches the name after decoding CSS escapes, and skips
  interpolated names ([#123]).
- The rule tests lint through the plugin's `/syntax` entry, as consumers do.

### Fixed

- A Sass syntax error is reported as a `CssSyntaxError` problem in its file. It used to abort the
  whole run ([#137]).
- `.sass` linting works when sass-parser and stylelint share one postcss copy, the usual npm
  layout. 0.1.1 failed every parse there ([#139]).
- `recommended` accepts `@return`, which it reported as an unknown at-rule ([#158]).

### Removed

- Support for stylelint 16 and 17.0 to 17.7 ([#112]).
- Support for Node.js below 20.19 ([#111]).

## [0.1.1] - 2026-11-15

### Fixed

- Linting nested `.sass` no longer crashes with a `TypeError` in sass-parser's stringifier when
  sass-parser and Stylelint resolve different postcss copies. sass-parser pins postcss exactly,
  so pnpm installs two copies, and Stylelint's postcss rebuilt sass-parser's nodes onto its plain
  prototypes. The `/syntax` entry now marks sass-parser's nodes as native to Stylelint's postcss,
  so they keep their sass-parser prototype.
- The README install steps put the `_authToken` line in a user-level npmrc, because pnpm expands
  environment variables in registry credentials only from there.

### Changed

- The `sass-parser` peer range is `>=0.4 <0.6`, the versions the pack test covers.
- The pack test installs stylelint and sass-parser in the throwaway consumer from the registry,
  for sass-parser 0.4 and 0.5, and runs the consumer's own stylelint CLI.

## [0.1.0] - 2026-11-15

Initial release of `@theagenticengineer/stylelint-sass` — a Stylelint plugin for linting `.sass`
(indented syntax) files, built on
[sass-parser](https://www.npmjs.com/package/sass-parser).

### Added

- Published to GitHub Packages as `@theagenticengineer/stylelint-sass`, released by a `v*` tag
- A `@theagenticengineer/stylelint-sass/syntax` entry for Stylelint's `customSyntax`

#### 23 lint rules across 7 categories

**Disallow** — ban deprecated or unwanted statements:

- `sass/no-debug` — disallow `@debug` statements
- `sass/no-warn` — disallow `@warn` statements
- `sass/no-import` — disallow `@import` (use `@use`/`@forward` instead)

**Naming** — enforce consistent naming patterns:

- `sass/dollar-variable-pattern` — `$variable` names must match a pattern (default: kebab-case)
- `sass/percent-placeholder-pattern` — `%placeholder` names must match a pattern
- `sass/at-mixin-pattern` — `@mixin` names must match a pattern
- `sass/at-function-pattern` — `@function` names must match a pattern

**@extend** — validate `@extend` usage:

- `sass/at-extend-no-missing-placeholder` — `@extend` must target a `%placeholder`

**Ordering** — enforce declaration order within blocks:

- `sass/extends-before-declarations` — `@extend` must come before declarations
- `sass/mixins-before-declarations` — `@include` must come before declarations
- `sass/declarations-before-nesting` — declarations must come before nested rules

**Modern Sass** — encourage the modern module system:

- `sass/no-global-function-names` — disallow deprecated global functions
  (e.g., `darken()` → `color.adjust()`)
- `sass/at-use-no-redundant-alias` — disallow redundant aliases in `@use`
- `sass/at-if-no-null` — disallow explicit `!= null` checks (use truthiness)
- `sass/at-use-no-unnamespaced` — disallow `@use ... as *`

**Duplicates** — detect duplicate definitions:

- `sass/no-duplicate-mixins` — disallow duplicate `@mixin` definitions within scope
- `sass/no-duplicate-dollar-variables` — disallow duplicate `$variable` definitions
  within scope
- `sass/no-duplicate-load-rules` — disallow duplicate `@use` or `@forward` statements

**Best Practices** — catch common mistakes:

- `sass/no-color-literals` — disallow color literals outside of variable declarations
- `sass/operator-no-unspaced` — require spaces around operators in expressions
- `sass/dimension-no-non-numeric-values` — disallow non-numeric values in dimension
  expressions
- `sass/selector-no-union-class-name` — disallow union class name selectors
  (e.g., `&-suffix`)
- `sass/selector-no-redundant-nesting-selector` — disallow redundant nesting selectors
  (`&`)

#### Recommended config

A `@theagenticengineer/stylelint-sass/recommended` config that enables:

- 8 core Stylelint rules pre-configured for Sass (`at-rule-no-unknown` with
  Sass at-rules whitelisted, `color-no-invalid-hex`, `block-no-empty`,
  `max-nesting-depth`, and more)
- All 23 plugin rules at their recommended defaults

#### Dev infrastructure

- CI pipeline (GitHub Actions) — typecheck, lint, format, test on Node 20/22
- Upstream release monitoring (`stylelint-scss` release tracker)
- Dev Container for instant contributor onboarding
- Comprehensive SDLC documentation

[0.2.0]: https://github.com/theagenticengineer/stylelint-sass/releases/tag/v0.2.0
[0.1.1]: https://github.com/theagenticengineer/stylelint-sass/releases/tag/v0.1.1
[0.1.0]: https://github.com/theagenticengineer/stylelint-sass/releases/tag/v0.1.0
[#99]: https://github.com/theagenticengineer/stylelint-sass/issues/99
[#100]: https://github.com/theagenticengineer/stylelint-sass/issues/100
[#101]: https://github.com/theagenticengineer/stylelint-sass/issues/101
[#102]: https://github.com/theagenticengineer/stylelint-sass/issues/102
[#103]: https://github.com/theagenticengineer/stylelint-sass/issues/103
[#104]: https://github.com/theagenticengineer/stylelint-sass/issues/104
[#105]: https://github.com/theagenticengineer/stylelint-sass/issues/105
[#106]: https://github.com/theagenticengineer/stylelint-sass/issues/106
[#107]: https://github.com/theagenticengineer/stylelint-sass/issues/107
[#108]: https://github.com/theagenticengineer/stylelint-sass/issues/108
[#109]: https://github.com/theagenticengineer/stylelint-sass/issues/109
[#110]: https://github.com/theagenticengineer/stylelint-sass/issues/110
[#111]: https://github.com/theagenticengineer/stylelint-sass/issues/111
[#112]: https://github.com/theagenticengineer/stylelint-sass/issues/112
[#113]: https://github.com/theagenticengineer/stylelint-sass/issues/113
[#114]: https://github.com/theagenticengineer/stylelint-sass/issues/114
[#115]: https://github.com/theagenticengineer/stylelint-sass/issues/115
[#116]: https://github.com/theagenticengineer/stylelint-sass/issues/116
[#117]: https://github.com/theagenticengineer/stylelint-sass/issues/117
[#118]: https://github.com/theagenticengineer/stylelint-sass/issues/118
[#119]: https://github.com/theagenticengineer/stylelint-sass/issues/119
[#120]: https://github.com/theagenticengineer/stylelint-sass/issues/120
[#121]: https://github.com/theagenticengineer/stylelint-sass/issues/121
[#122]: https://github.com/theagenticengineer/stylelint-sass/issues/122
[#123]: https://github.com/theagenticengineer/stylelint-sass/issues/123
[#124]: https://github.com/theagenticengineer/stylelint-sass/issues/124
[#125]: https://github.com/theagenticengineer/stylelint-sass/issues/125
[#126]: https://github.com/theagenticengineer/stylelint-sass/issues/126
[#127]: https://github.com/theagenticengineer/stylelint-sass/issues/127
[#128]: https://github.com/theagenticengineer/stylelint-sass/issues/128
[#137]: https://github.com/theagenticengineer/stylelint-sass/issues/137
[#139]: https://github.com/theagenticengineer/stylelint-sass/issues/139
[#146]: https://github.com/theagenticengineer/stylelint-sass/issues/146
[#158]: https://github.com/theagenticengineer/stylelint-sass/issues/158
[#160]: https://github.com/theagenticengineer/stylelint-sass/issues/160
[#161]: https://github.com/theagenticengineer/stylelint-sass/issues/161
[#162]: https://github.com/theagenticengineer/stylelint-sass/issues/162
[#166]: https://github.com/theagenticengineer/stylelint-sass/issues/166
[#175]: https://github.com/theagenticengineer/stylelint-sass/issues/175
[#179]: https://github.com/theagenticengineer/stylelint-sass/issues/179
[#181]: https://github.com/theagenticengineer/stylelint-sass/issues/181
[#183]: https://github.com/theagenticengineer/stylelint-sass/issues/183
[#184]: https://github.com/theagenticengineer/stylelint-sass/issues/184
[#187]: https://github.com/theagenticengineer/stylelint-sass/issues/187
[#188]: https://github.com/theagenticengineer/stylelint-sass/issues/188
[#190]: https://github.com/theagenticengineer/stylelint-sass/issues/190
[#193]: https://github.com/theagenticengineer/stylelint-sass/issues/193
[#195]: https://github.com/theagenticengineer/stylelint-sass/issues/195
[#197]: https://github.com/theagenticengineer/stylelint-sass/issues/197
[#198]: https://github.com/theagenticengineer/stylelint-sass/issues/198
[#200]: https://github.com/theagenticengineer/stylelint-sass/issues/200
[#203]: https://github.com/theagenticengineer/stylelint-sass/issues/203
[#204]: https://github.com/theagenticengineer/stylelint-sass/issues/204
[#209]: https://github.com/theagenticengineer/stylelint-sass/issues/209
[#211]: https://github.com/theagenticengineer/stylelint-sass/issues/211
[#212]: https://github.com/theagenticengineer/stylelint-sass/issues/212
[#213]: https://github.com/theagenticengineer/stylelint-sass/issues/213
[#215]: https://github.com/theagenticengineer/stylelint-sass/issues/215
[#216]: https://github.com/theagenticengineer/stylelint-sass/issues/216
[#219]: https://github.com/theagenticengineer/stylelint-sass/issues/219
[#221]: https://github.com/theagenticengineer/stylelint-sass/issues/221
[#222]: https://github.com/theagenticengineer/stylelint-sass/issues/222
[#223]: https://github.com/theagenticengineer/stylelint-sass/issues/223
[#225]: https://github.com/theagenticengineer/stylelint-sass/issues/225
[#229]: https://github.com/theagenticengineer/stylelint-sass/issues/229
[#230]: https://github.com/theagenticengineer/stylelint-sass/issues/230
[#233]: https://github.com/theagenticengineer/stylelint-sass/issues/233
[#235]: https://github.com/theagenticengineer/stylelint-sass/issues/235
[#237]: https://github.com/theagenticengineer/stylelint-sass/issues/237
[#238]: https://github.com/theagenticengineer/stylelint-sass/issues/238
[#240]: https://github.com/theagenticengineer/stylelint-sass/issues/240
[#242]: https://github.com/theagenticengineer/stylelint-sass/issues/242
[#244]: https://github.com/theagenticengineer/stylelint-sass/issues/244
[#246]: https://github.com/theagenticengineer/stylelint-sass/issues/246
[#247]: https://github.com/theagenticengineer/stylelint-sass/issues/247
[#251]: https://github.com/theagenticengineer/stylelint-sass/issues/251
[#252]: https://github.com/theagenticengineer/stylelint-sass/issues/252
[#254]: https://github.com/theagenticengineer/stylelint-sass/issues/254
[#262]: https://github.com/theagenticengineer/stylelint-sass/issues/262
[#263]: https://github.com/theagenticengineer/stylelint-sass/issues/263
[#266]: https://github.com/theagenticengineer/stylelint-sass/issues/266
[#268]: https://github.com/theagenticengineer/stylelint-sass/issues/268
[#270]: https://github.com/theagenticengineer/stylelint-sass/issues/270
[#271]: https://github.com/theagenticengineer/stylelint-sass/issues/271
[#273]: https://github.com/theagenticengineer/stylelint-sass/issues/273
[#275]: https://github.com/theagenticengineer/stylelint-sass/issues/275
[#277]: https://github.com/theagenticengineer/stylelint-sass/issues/277
[#279]: https://github.com/theagenticengineer/stylelint-sass/issues/279
[#281]: https://github.com/theagenticengineer/stylelint-sass/issues/281
[#282]: https://github.com/theagenticengineer/stylelint-sass/issues/282
[#283]: https://github.com/theagenticengineer/stylelint-sass/issues/283
[#285]: https://github.com/theagenticengineer/stylelint-sass/issues/285
[#288]: https://github.com/theagenticengineer/stylelint-sass/issues/288
[#289]: https://github.com/theagenticengineer/stylelint-sass/issues/289
