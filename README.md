# stylelint-sass

A [Stylelint](https://stylelint.io/) plugin for linting `.sass` (indented syntax) files. Built on
[sass-parser](https://www.npmjs.com/package/sass-parser) (official, PostCSS-compatible, maintained
by the Sass team).

## Why SASS? Why not Tailwind?

Tailwind solves real problems for human teams: naming fatigue, dead CSS accumulation,
inconsistency across developers, and onboarding friction. But in an **agentic development**
workflow — where AI agents write and maintain the majority of code — the calculus changes:

<!-- markdownlint-disable MD013 -->

| Tailwind advantage          | For human teams | For AI agents                                              |
| --------------------------- | --------------- | ---------------------------------------------------------- |
| Eliminates naming fatigue   | High value      | **Irrelevant** — naming has zero cognitive cost for agents |
| Enforces consistency        | High value      | **Redundant** — agents follow design tokens precisely      |
| Low onboarding friction     | High value      | **Irrelevant** — agents don't need onboarding              |
| Colocation (style + markup) | Medium value    | **Marginal** — agents read multiple files without cost     |
| Prevents dead CSS           | High value      | **Replaceable** — PurgeCSS solves this at build time       |

<!-- markdownlint-enable MD013 -->

With Tailwind's advantages neutralized, SASS offers clear benefits: clean semantic HTML, full
separation of concerns, zero framework lock-in, nesting/mixins/partials for DRY stylesheets,
and equivalent bundle performance via PurgeCSS. Dead CSS prevention is handled by PurgeCSS
(build), Stylelint (lint), and Knip (project audit).

The missing piece was a **modern Stylelint plugin for `.sass` indented syntax** — the existing
`stylelint-scss` targets SCSS only, and the original `sass-lint` is unmaintained. This project
fills that gap, built on the official `sass-parser` maintained by the Sass team.

## Installation

The package is published to GitHub Packages, which requires a token even to install. Two npmrc
files hold the setup:

- the project `.npmrc` maps the `@theagenticengineer` scope to GitHub's registry
- a user-level npmrc holds the token, because pnpm expands environment variables in registry
  credentials only from a user-level npmrc

Project `.npmrc`, committed with the project:

```ini
@theagenticengineer:registry=https://npm.pkg.github.com
```

On a developer machine, add the token line to `~/.npmrc` and export `NODE_AUTH_TOKEN`, a classic
personal access token with `read:packages`:

```ini
//npm.pkg.github.com/:_authToken=${NODE_AUTH_TOKEN}
```

In GitHub Actions, `actions/setup-node` writes that user-level npmrc. The package grants the
consuming repository read access in its package settings (**Manage Actions access**):

```yaml
permissions:
  contents: read
  packages: read

steps:
  - uses: actions/setup-node@v4
    with:
      node-version: 22
      registry-url: https://npm.pkg.github.com
      scope: '@theagenticengineer'
  - run: pnpm install --frozen-lockfile
    env:
      NODE_AUTH_TOKEN: ${{ secrets.GITHUB_TOKEN }}
```

Then install:

```bash
pnpm add -D stylelint sass-parser @theagenticengineer/stylelint-sass
```

Install all three as local devDependencies of the project. Stylelint resolves `extends`,
`plugins` and `customSyntax` from the project's `node_modules`, and Stylelint 18 no longer looks in
the global `node_modules`.

### Supported versions

<!-- markdownlint-disable MD013 -->

| Package     | Range          | Tested in CI      |
| ----------- | -------------- | ----------------- |
| stylelint   | `>=17.8.0 <19` | 17.8.0 and 18.0.0 |
| sass-parser | `>=0.4 <0.6`   | 0.4.42 and 0.5.6  |
| Node.js     | `>=20.19.0`    | 20, 22 and 24     |

<!-- markdownlint-enable MD013 -->

- Stylelint 17.8 runs on Node.js 20.19 and later.
- Stylelint 18 runs on Node.js `^22.22.2 || ^24.15.0 || >=26.0.0`.
- The plugin works when sass-parser and Stylelint resolve different postcss copies, which is the
  usual pnpm layout, so a `postcss` override is optional.

## Usage

```js
// stylelint.config.js
export default {
  customSyntax: '@theagenticengineer/stylelint-sass/syntax',
  extends: ['@theagenticengineer/stylelint-sass/recommended'],
};
```

A TypeScript config works too. Stylelint 18 loads it with Node.js type stripping, so it imports
types with `import type` and uses erasable syntax only:

```ts
// stylelint.config.ts
import type { Config } from 'stylelint';

const config: Config = {
  customSyntax: '@theagenticengineer/stylelint-sass/syntax',
  extends: ['@theagenticengineer/stylelint-sass/recommended'],
};

export default config;
```

```bash
npx stylelint "src/**/*.sass"
```

### Beside another config

A project that extends another config, such as `stylelint-config-standard`, gives its `.sass` files
an override of their own:

```js
// stylelint.config.js
export default {
  extends: ['stylelint-config-standard'],
  overrides: [
    {
      files: ['**/*.sass'],
      customSyntax: '@theagenticengineer/stylelint-sass/syntax',
      extends: ['@theagenticengineer/stylelint-sass/recommended'],
      rules: {
        // Your own rules for .sass files, for example:
        'declaration-no-important': null,
        'sass/declaration-no-important': true,
      },
    },
  ],
};
```

- The override comes after the other config, so `recommended` turns off the core rules that
  [Recommended config](#recommended-config) lists. The `.css` files keep each rule of the other
  config.
- `rules` of the override holds your own choices for `.sass` files. The `rules` at the root of the
  config reach the `.sass` files too, and win over `recommended`.
  - A `sass/*` rule belongs in the override. At the root, it gives `Unknown rule` on each `.css` file.
  - A core rule that `recommended` turns off needs `null` in the override when the root turns it on.
    With `'declaration-no-important': true` at the root and no `null`, the run stops on `.sass`.

### Beside a config for SCSS

`stylelint-config-standard-scss` and `stylelint-config-recommended-scss` turn on rules of
stylelint-scss. These rules read the text of SCSS, and some of them stop the run on a valid `.sass`
file. A project with `.scss` and `.sass` files gives each type an override:

```js
// stylelint.config.js
export default {
  extends: ['stylelint-config-standard'],
  overrides: [
    {
      files: ['**/*.scss'],
      extends: ['stylelint-config-standard-scss'],
      rules: {
        // Your own rules for .scss files, for example:
        'scss/dollar-variable-pattern': null,
      },
    },
    {
      files: ['**/*.sass'],
      customSyntax: '@theagenticengineer/stylelint-sass/syntax',
      extends: ['@theagenticengineer/stylelint-sass/recommended'],
      rules: {
        // Your own rules for .sass files, for example:
        'declaration-no-important': null,
        'sass/declaration-no-important': true,
      },
    },
  ],
};
```

- The root holds the CSS config that the SCSS config extends. Install both, because a package manager
  such as pnpm hides the packages that another package brings along:

  | `.scss` override                    | Root                           |
  | ----------------------------------- | ------------------------------ |
  | `stylelint-config-standard-scss`    | `stylelint-config-standard`    |
  | `stylelint-config-recommended-scss` | `stylelint-config-recommended` |

  ```bash
  npm install --save-dev stylelint-config-standard stylelint-config-standard-scss
  ```

  These versions ask for Stylelint 18. With Stylelint 17, install `stylelint-config-standard@40` and
  `stylelint-config-standard-scss@17`.

- A project with no `.css` files can write `rules: {}` at the root, in place of `extends`. The
  `.sass` files then lose the core rules of that CSS config, and keep those of `recommended`.
- Your own `scss/*` rules go in `rules` of the `.scss` override. At the root, each one gives
  `Unknown rule` on each `.sass` and `.css` file, also with `null`.
- The `sass/*` rules take the place of the `scss/*` rules on `.sass`.
  [docs/parity.md](docs/parity.md) names the counterpart of each rule, and the rules that have none
  yet.

### Vue and HTML files

[postcss-html](https://github.com/ota-meshi/postcss-html) reads the `<style>` blocks of a `.vue` or
`.html` file. It reads `<style lang="scss">` with postcss-scss, and skips that block without a
message when postcss-scss is missing:

```bash
npm install --save-dev postcss@latest postcss-html postcss-scss
```

Add one more override to your config. It is the same in each setup above:

```js
// stylelint.config.js
import sass from '@theagenticengineer/stylelint-sass/syntax';
import postcssHtml from 'postcss-html';

export default {
  // ... your config
  overrides: [
    // ... your other overrides
    {
      files: ['**/*.vue', '**/*.html'],
      customSyntax: postcssHtml({ sass }),
      extends: ['@theagenticengineer/stylelint-sass/recommended'],
    },
  ],
};
```

- postcss-html 2 needs Node.js 22.12 or later. On Node.js 20, install `postcss-html@1`. Use version
  1.8 or later: with an older one, many reports name a wrong place.
- The override reaches each `<style>` block of the file. A CSS or SCSS block also loses the core rules
  that `recommended` turns off.
- The `null` lines in `rules` of your `.sass` override belong in this override too.
- Keep the SCSS configs out of this override. They stop the run on a file with a `<style lang="sass">`
  block.

## Rules

<!-- markdownlint-disable MD013 -->

| Rule                                                                                                                              | Default      | Category       |
| --------------------------------------------------------------------------------------------------------------------------------- | ------------ | -------------- |
| [`sass/no-debug`](docs/rules/no-debug.md)                                                                                         | `true`       | Disallow       |
| [`sass/no-warn`](docs/rules/no-warn.md)                                                                                           | `true`       | Disallow       |
| [`sass/no-import`](docs/rules/no-import.md)                                                                                       | `true`       | Disallow       |
| [`sass/dollar-variable-pattern`](docs/rules/dollar-variable-pattern.md)                                                           | `kebab-case` | Naming         |
| [`sass/percent-placeholder-pattern`](docs/rules/percent-placeholder-pattern.md)                                                   | `kebab-case` | Naming         |
| [`sass/at-mixin-pattern`](docs/rules/at-mixin-pattern.md)                                                                         | `kebab-case` | Naming         |
| [`sass/at-function-pattern`](docs/rules/at-function-pattern.md)                                                                   | `kebab-case` | Naming         |
| [`sass/at-extend-no-missing-placeholder`](docs/rules/at-extend-no-missing-placeholder.md)                                         | `true`       | @extend        |
| [`sass/extends-before-declarations`](docs/rules/extends-before-declarations.md)                                                   | `true`       | Ordering       |
| [`sass/mixins-before-declarations`](docs/rules/mixins-before-declarations.md)                                                     | `true`       | Ordering       |
| [`sass/declarations-before-nesting`](docs/rules/declarations-before-nesting.md)                                                   | `true`       | Ordering       |
| [`sass/no-global-function-names`](docs/rules/no-global-function-names.md)                                                         | `true`       | Modern Sass    |
| [`sass/no-slash-division`](docs/rules/no-slash-division.md)                                                                       | `true`       | Modern Sass    |
| [`sass/at-use-no-redundant-alias`](docs/rules/at-use-no-redundant-alias.md)                                                       | `true`       | Modern Sass    |
| [`sass/at-if-no-null`](docs/rules/at-if-no-null.md)                                                                               | `true`       | Modern Sass    |
| [`sass/at-use-no-unnamespaced`](docs/rules/at-use-no-unnamespaced.md)                                                             | `true`       | Modern Sass    |
| [`sass/no-duplicate-mixins`](docs/rules/no-duplicate-mixins.md)                                                                   | `true`       | Duplicates     |
| [`sass/no-duplicate-dollar-variables`](docs/rules/no-duplicate-dollar-variables.md)                                               | `true`       | Duplicates     |
| [`sass/no-duplicate-load-rules`](docs/rules/no-duplicate-load-rules.md)                                                           | `true`       | Duplicates     |
| [`sass/no-color-literals`](docs/rules/no-color-literals.md)                                                                       | `true`       | Best Practices |
| [`sass/operator-no-unspaced`](docs/rules/operator-no-unspaced.md)                                                                 | `true`       | Best Practices |
| [`sass/dimension-no-non-numeric-values`](docs/rules/dimension-no-non-numeric-values.md)                                           | `true`       | Best Practices |
| [`sass/selector-no-union-class-name`](docs/rules/selector-no-union-class-name.md)                                                 | `true`       | Best Practices |
| [`sass/selector-no-redundant-nesting-selector`](docs/rules/selector-no-redundant-nesting-selector.md)                             | `true`       | Best Practices |
| [`sass/selector-no-adjacent-compounds`](docs/rules/selector-no-adjacent-compounds.md)                                             | `true`       | Modern Sass    |
| [`sass/property-no-unknown`](docs/rules/property-no-unknown.md)                                                                   | `true`       | CSS view       |
| [`sass/declaration-property-value-no-unknown`](docs/rules/declaration-property-value-no-unknown.md)                               | `true`       | CSS view       |
| [`sass/declaration-nested-properties-no-divided-groups`](docs/rules/declaration-nested-properties-no-divided-groups.md)           | `true`       | Best Practices |
| [`sass/declaration-block-no-duplicate-properties`](docs/rules/declaration-block-no-duplicate-properties.md)                       | `true`       | CSS view       |
| [`sass/declaration-no-important`](docs/rules/declaration-no-important.md)                                                         | off          | CSS view       |
| [`sass/keyframe-declaration-no-important`](docs/rules/keyframe-declaration-no-important.md)                                       | `true`       | CSS view       |
| [`sass/annotation-no-unknown`](docs/rules/annotation-no-unknown.md)                                                               | `true`       | CSS view       |
| [`sass/declaration-block-no-redundant-longhand-properties`](docs/rules/declaration-block-no-redundant-longhand-properties.md)     | off          | CSS view       |
| [`sass/selector-no-invalid`](docs/rules/selector-no-invalid.md)                                                                   | `true`       | Selector view  |
| [`sass/dollar-variable-no-missing-interpolation`](docs/rules/dollar-variable-no-missing-interpolation.md)                         | `true`       | Interpolation  |
| [`sass/function-no-missing-interpolation-in-custom-property`](docs/rules/function-no-missing-interpolation-in-custom-property.md) | `true`       | Interpolation  |
| [`sass/function-no-unknown`](docs/rules/function-no-unknown.md)                                                                   | `true`       | Best Practices |
| [`sass/load-no-partial-leading-underscore`](docs/rules/load-no-partial-leading-underscore.md)                                     | `true`       | Module System  |
| [`sass/load-partial-extension`](docs/rules/load-partial-extension.md)                                                             | `"never"`    | Module System  |
| [`sass/operator-no-newline-after`](docs/rules/operator-no-newline-after.md)                                                       | `true`       | Best Practices |
| [`sass/operator-no-newline-before`](docs/rules/operator-no-newline-before.md)                                                     | `true`       | Best Practices |
| [`sass/function-quote-no-quoted-strings-inside`](docs/rules/function-quote-no-quoted-strings-inside.md)                           | `true`       | Best Practices |
| [`sass/function-unquote-no-unquoted-strings-inside`](docs/rules/function-unquote-no-unquoted-strings-inside.md)                   | `true`       | Best Practices |
| [`sass/function-color-channel`](docs/rules/function-color-channel.md)                                                             | `true`       | Modern Sass    |
| [`sass/dollar-variable-no-undeclared-global`](docs/rules/dollar-variable-no-undeclared-global.md)                                 | `true`       | Modern Sass    |
| [`sass/dollar-variable-no-duplicate-flags`](docs/rules/dollar-variable-no-duplicate-flags.md)                                     | `true`       | Modern Sass    |
| [`sass/load-no-private-configuration`](docs/rules/load-no-private-configuration.md)                                               | `true`       | Module System  |
| [`sass/function-call-no-string-name`](docs/rules/function-call-no-string-name.md)                                                 | `true`       | Modern Sass    |
| [`sass/selector-no-bogus-combinators`](docs/rules/selector-no-bogus-combinators.md)                                               | `true`       | Modern Sass    |
| [`sass/function-meta-no-escaped-string-name`](docs/rules/function-meta-no-escaped-string-name.md)                                 | `true`       | Modern Sass    |
| [`sass/function-no-list-slash`](docs/rules/function-no-list-slash.md)                                                             | off          | Modern Sass    |
| [`sass/function-if-no-legacy-syntax`](docs/rules/function-if-no-legacy-syntax.md)                                                 | `true`       | Modern Sass    |
| [`sass/function-color-no-css-filter`](docs/rules/function-color-no-css-filter.md)                                                 | `true`       | Modern Sass    |
| [`sass/no-unused-private-members`](docs/rules/no-unused-private-members.md)                                                       | `true`       | Module System  |
| [`sass/comment-no-loud`](docs/rules/comment-no-loud.md)                                                                           | off          | Best Practices |
| [`sass/double-slash-comment-inline`](docs/rules/double-slash-comment-inline.md)                                                   | off          | Best Practices |
| [`sass/double-slash-comment-whitespace-inside`](docs/rules/double-slash-comment-whitespace-inside.md)                             | off          | Best Practices |
| [`sass/selector-class-pattern`](docs/rules/selector-class-pattern.md)                                                             | off          | Naming         |
| [`sass/selector-nest-combinators`](docs/rules/selector-nest-combinators.md)                                                       | off          | Best Practices |
| [`sass/block-no-redundant-nesting`](docs/rules/block-no-redundant-nesting.md)                                                     | off          | Best Practices |
| [`sass/at-root-no-redundant`](docs/rules/at-root-no-redundant.md)                                                                 | off          | Best Practices |
| [`sass/at-mixin-no-risky-nesting-selector`](docs/rules/at-mixin-no-risky-nesting-selector.md)                                     | off          | Best Practices |
| [`sass/at-each-key-value-single-line`](docs/rules/at-each-key-value-single-line.md)                                               | off          | Best Practices |
| [`sass/function-calculation-no-interpolation`](docs/rules/function-calculation-no-interpolation.md)                               | off          | Best Practices |
| [`sass/function-disallowed-list`](docs/rules/function-disallowed-list.md)                                                         | off          | Best Practices |
| [`sass/map-keys-quotes`](docs/rules/map-keys-quotes.md)                                                                           | off          | Best Practices |
| [`sass/at-mixin-named-arguments`](docs/rules/at-mixin-named-arguments.md)                                                         | off          | Best Practices |
| [`sass/at-function-named-arguments`](docs/rules/at-function-named-arguments.md)                                                   | off          | Best Practices |
| [`sass/dollar-variable-default`](docs/rules/dollar-variable-default.md)                                                           | off          | Best Practices |
| [`sass/dollar-variable-first-in-block`](docs/rules/dollar-variable-first-in-block.md)                                             | off          | Best Practices |
| [`sass/dollar-variable-no-namespaced-assignment`](docs/rules/dollar-variable-no-namespaced-assignment.md)                         | off          | Best Practices |
| [`sass/no-dollar-variables`](docs/rules/no-dollar-variables.md)                                                                   | off          | Best Practices |
| [`sass/media-feature-value-dollar-variable`](docs/rules/media-feature-value-dollar-variable.md)                                   | off          | Best Practices |
| [`sass/declaration-nested-properties`](docs/rules/declaration-nested-properties.md)                                               | off          | Best Practices |
| [`sass/dollar-variable-colon-space-after`](docs/rules/dollar-variable-colon-space-after.md)                                       | off          | Best Practices |
| [`sass/dollar-variable-colon-space-before`](docs/rules/dollar-variable-colon-space-before.md)                                     | off          | Best Practices |
| [`sass/dollar-variable-colon-newline-after`](docs/rules/dollar-variable-colon-newline-after.md)                                   | off          | Best Practices |
| [`sass/at-mixin-parentheses-space-before`](docs/rules/at-mixin-parentheses-space-before.md)                                       | off          | Best Practices |
| [`sass/at-function-parentheses-space-before`](docs/rules/at-function-parentheses-space-before.md)                                 | off          | Best Practices |
| [`sass/at-else-if-parentheses-space-before`](docs/rules/at-else-if-parentheses-space-before.md)                                   | off          | Best Practices |
| [`sass/at-mixin-argumentless-call-parentheses`](docs/rules/at-mixin-argumentless-call-parentheses.md)                             | off          | Best Practices |
| [`sass/at-rule-conditional-no-parentheses`](docs/rules/at-rule-conditional-no-parentheses.md)                                     | off          | Best Practices |
| [`sass/at-else-empty-line-before`](docs/rules/at-else-empty-line-before.md)                                                       | off          | Best Practices |
| [`sass/dollar-variable-empty-line-before`](docs/rules/dollar-variable-empty-line-before.md)                                       | off          | Best Practices |
| [`sass/dollar-variable-empty-line-after`](docs/rules/dollar-variable-empty-line-after.md)                                         | off          | Best Practices |
| [`sass/double-slash-comment-empty-line-before`](docs/rules/double-slash-comment-empty-line-before.md)                             | off          | Best Practices |

<!-- markdownlint-enable MD013 -->

[docs/parity.md](docs/parity.md) compares these rules with every rule of
[stylelint-scss](https://github.com/stylelint-scss/stylelint-scss): covered, answered by a core
rule, partial, missing or excluded. `pnpm check` proves each answer.

## Recommended config

`@theagenticengineer/stylelint-sass/recommended` turns on every `sass/*` rule of the table that
has a default, at that default, and these core Stylelint rules:

- `at-rule-no-unknown`, with the Sass at-rules in `ignoreAtRules`
- `block-no-empty`
- `color-no-invalid-hex`
- `comment-no-empty`
- `font-family-no-missing-generic-family-keyword`, which skips a value with `!important`
- `length-zero-no-unit`, which skips a custom property, a Sass at-rule such as `@include`, and the
  arguments of a function. It reads those of the CSS functions that take a length, such as
  `translate()`. A `calc()` that reads the value needs the unit: Dart Sass stops on
  `calc(100% - $gap)` when `$gap` is `0`
- `max-nesting-depth: 3`
- `no-descending-specificity`
- `no-duplicate-selectors`
- `nesting-selector-no-missing-scoping-root`, which skips a mixin and the block of an `@include`
- `selector-no-deprecated`
- `shorthand-property-no-redundant-values`

It turns off each core rule that a `sass/*` rule takes the place of, because the core rule
reports valid Sass or throws on a `.sass` file. So a config that turns one of them on comes before
`recommended`, as in [Beside another config](#beside-another-config):

- `function-no-unknown`, which reports each `@function` of the stylesheet
- `property-no-unknown`
- `declaration-property-value-no-unknown`
- `declaration-block-no-duplicate-properties`
- `declaration-no-important`
- `annotation-no-unknown`
- `keyframe-declaration-no-important`
- `declaration-block-no-redundant-longhand-properties`
- `selector-no-invalid`, on Stylelint 17.10 or later, the first version that ships it

`sass/selector-no-invalid` runs that core rule. On an older Stylelint it reports nothing.

It also turns off `comment-whitespace-inside`, which `stylelint-config-standard` turns on. The rule
stops the run with an error on a valid `.sass` file.

It turns off nineteen more core rules of `stylelint-config-standard`, because each one reports valid
Sass:

- `at-rule-prelude-no-invalid`, `at-rule-descriptor-value-no-unknown`, `media-query-no-invalid` and
  `value-no-invalid`, which read Sass text as CSS
- `color-hex-length` and `font-family-name-quotes`, which read a value that sass-parser rewrites
- `value-keyword-case`, which reports a name in a variable or a nested property, such as
  `$font-stack: Helvetica, Arial, sans-serif`
- `rule-empty-line-before`, `at-rule-empty-line-before`, `comment-empty-line-before`,
  `declaration-empty-line-before` and `custom-property-empty-line-before`, which ask for an empty
  line that is there, because sass-parser gives them no text before a node
- `function-name-case`, which reports a Sass function such as `doubleGap()`
- `import-notation`, which asks for `url()` and so makes a CSS import of a Sass import
- `container-name-pattern` and `layer-name-pattern`, which report an interpolation in a name
- `no-invalid-position-at-import-rule`, which reports a CSS `@import` that Sass moves to the top
- `no-invalid-position-declaration`, which reports each part of a nested property
- `selector-no-unmatchable`, which reads `&` as CSS does

With these settings, a mistake in one of these places gets no report:

- a media query, such as `(min-width 100px)`
- the name of an at-rule, such as `@layer 1a` or `@property foo`
- the value of a descriptor, such as `font-display: swapp` in `@font-face`
- a declaration directly in `@layer` or `@container`, outside a rule
- a selector below a pseudo-element, such as `.b` in `&::before`
- a font family without its quotes, and `font-family: Arial !important` without a generic family
- the style of the text: empty lines, a long color such as `#ffffff`, and the case of `CALC()` or
  `BLOCK`

For the empty lines around a variable, above a `//` comment and above `@else`, turn on the four
opt-in rules of this plugin with `empty-line` in their names.

To check the case of keywords in declarations, turn `value-keyword-case` on in `rules` of your
`.sass` override. This option skips variables, and `family` and `name` in a nested property:

```js
'value-keyword-case': [
  'lower',
  { ignoreProperties: ['/^(?:[^.]+\\.)?\\$/', 'family', 'name'], disableFix: true },
],
```

A name in the argument of a function still gets a report, such as `Foo` in `map-get($m, Foo)`.

`sass/declaration-block-no-duplicate-properties` runs with
`ignore: ["consecutive-duplicates-with-different-syntaxes"]`, as `stylelint-config-recommended`
sets its core rule: `width: 100px` before `width: fit-content` is a fallback, and it passes.

A rule with the default `off` is opt-in. Turn it on in `rules`, or in `rules` of the `.sass` override
[beside another config](#beside-another-config):

- `sass/declaration-no-important`
- `sass/declaration-block-no-redundant-longhand-properties`
- `sass/function-no-list-slash`, for a project that compiles with Dart Sass 2 alone
- `sass/comment-no-loud`
- `sass/double-slash-comment-inline`
- `sass/double-slash-comment-whitespace-inside`
- `sass/selector-class-pattern`
- `sass/selector-nest-combinators`, or its opposite `sass/block-no-redundant-nesting`
- `sass/at-root-no-redundant`
- `sass/at-mixin-no-risky-nesting-selector`
- `sass/at-each-key-value-single-line`
- `sass/function-calculation-no-interpolation`
- `sass/function-disallowed-list`
- `sass/map-keys-quotes`
- `sass/at-mixin-named-arguments`
- `sass/at-function-named-arguments`
- `sass/dollar-variable-default`
- `sass/dollar-variable-first-in-block`
- `sass/dollar-variable-no-namespaced-assignment`
- `sass/no-dollar-variables`
- `sass/media-feature-value-dollar-variable`
- `sass/declaration-nested-properties`
- `sass/dollar-variable-colon-space-after`
- `sass/dollar-variable-colon-space-before`
- `sass/dollar-variable-colon-newline-after`
- `sass/at-mixin-parentheses-space-before`
- `sass/at-function-parentheses-space-before`
- `sass/at-else-if-parentheses-space-before`
- `sass/at-mixin-argumentless-call-parentheses`
- `sass/at-rule-conditional-no-parentheses`
- `sass/at-else-empty-line-before`
- `sass/dollar-variable-empty-line-before`
- `sass/dollar-variable-empty-line-after`
- `sass/double-slash-comment-empty-line-before`

The four naming patterns are `kebab-case` with one optional leading `-` or `_`. Sass reads that
prefix as the mark of a private module member, so `$-gap`, `%_base` and `=-box` pass.
`sass/no-unused-private-members` reports a private member that its own file never uses. Files that load
each other with `@import` share their private members, so set the rule to `null` in such a project.

## Core rules on `.sass`

Core Stylelint rules read the AST that sass-parser builds, and sass-parser rewrites some source
text:

- Colors in declaration values become hex: `color: red` reaches the rules as `#ff0000`. So
  `color-named` never reports, and `color-no-hex` reports named colors as hex, with or without
  its `ignoreFunctions` option. `sass/no-color-literals` reads the source text, so it is the
  color rule for `.sass`.
- Sass nested properties (`font:` with `family` and `size` children) leave the parent
  declaration with an empty value, which `declaration-property-value-no-unknown` reports. The
  core rule also reads a color as hex, and a Sass expression as a broken value.
  `sass/declaration-property-value-no-unknown` runs the core rule on the CSS view, and leaves a
  value with a Sass expression alone. `recommended` turns it on, and turns the core rule off.
- `property-no-unknown` reads each part of a Sass nested property alone, so it reports `family`
  and `size` under `font:`. `sass/property-no-unknown` runs the same core rule on a CSS view of
  the file, where each declaration carries its full name (`font-family`), its source text and its
  `!important`. `recommended` turns it on, and turns the core rule off.
- `declaration-block-no-duplicate-properties` and `declaration-no-important` read
  `Declaration.important`, which sass-parser has yet to build, so each one throws
  `Not yet implemented` on a `.sass` file. `declaration-block-no-redundant-longhand-properties`
  throws on a full set of longhand properties, and reads each part of a nested property alone.
  `sass/declaration-block-no-duplicate-properties` and
  `sass/declaration-block-no-redundant-longhand-properties` run their core rules on the CSS
  view, and `sass/declaration-no-important` reads `!important` from the source text.
  `recommended` turns the first one on, and turns the three core rules off.
- `annotation-no-unknown` and `keyframe-declaration-no-important` read `Declaration.important` too,
  and throw `Not yet implemented`. `sass/annotation-no-unknown` and
  `sass/keyframe-declaration-no-important` read the source text. `recommended` turns both on, and turns
  the two core rules off. Sass itself stops at an unknown annotation, such as `!importnt`, except in
  raw text such as a custom property.
- `comment-whitespace-inside` throws `Invalid comment` on a `//` comment. `recommended` turns it off,
  so no rule checks the spaces inside `/* */` on `.sass`.
- `selector-no-invalid` reads a selector as CSS, so it reports a placeholder in a selector list
  (`.a, %card`) and a numeric suffix of the parent selector (`&-1`). `sass/selector-no-invalid`
  runs the core rule on the selectors as CSS, where `%card` is `.card`. `recommended` turns it
  on, and turns the core rule off.
- `function-no-unknown` reports user-defined Sass functions, such as `double()` from
  `@function double`, because CSS does not define them; it skips namespaced calls such as
  `math.div()`. `recommended` turns it off.
- `value-no-invalid` cannot parse a `$variable` inside a plain function call or a space-separated
  list: it reports `double($gap)`, `rgba($c, 0.5)` and `1px solid $c`. It also reports each value
  with `!important`. `recommended` turns it off.
- `selector-no-unmatchable` reads `&` as CSS nesting does, as `:is()` of the parent. Sass joins
  `&` as text, so `&:hover` under `&::before` compiles to the matchable `.a::before:hover`, which
  the rule reports. `recommended` turns it off.
- `at-rule-no-vendor-prefix` reports `@-moz-document`, which browsers read only in their own style
  sheets. Dart Sass 2 writes the at-rule to the CSS with no warning, and the core rule also reports
  `@-moz-document url-prefix()`, a common way to reach Firefox alone. `recommended` leaves it off.
  `stylelint-config-standard` turns it on. To keep `@-moz-document`, set it to `null` in `rules` of
  the `.sass` override.
- Seven core rules find real mistakes and report valid Sass in a rare form, so `recommended` leaves
  them as they are or turns them on:
  - `nesting-selector-no-missing-scoping-root` reports `&` at the top of a partial that another file
    loads inside a rule, with `meta.load-css()` or `@import`.
  - `font-family-no-missing-generic-family-keyword` reports `font-family: Foo` in a mixin that
    `@font-face` includes, or in the block of an `@include` that builds `@font-face`. It also
    reports `font-family: Foo, f(b)`, where `f()` returns `serif`.
  - `length-zero-no-unit` reports a zero that needs its unit in a declaration: `0px + $n` with a `$n`
    that has no unit, `$a == 0px`, `inset(0px)` with a function `inset()` of your own, and
    `#{$name}: 0px` with the name of a custom property.
  - `syntax-string-no-invalid` reports an interpolation in the `syntax` of `@property`.
  - `at-rule-descriptor-no-unknown` reports a nested property in `@page` or `@font-face`.
  - `declaration-block-no-shorthand-property-overrides` reports `font:` with a nested `size` after
    `font-family`.
  - `selector-type-no-unknown` of Stylelint 18.3 reports `from` and `to` in the block of an
    `@include` that builds `@keyframes`.
- sass-parser leaves `@charset` out of the AST, because Sass writes the charset itself, so
  `at-charset-rule-no-invalid` never reports in `.sass`.
- `relative-selector-nesting-notation` with `"implicit"` reports the same selectors as
  `sass/selector-no-redundant-nesting-selector`.
- The `*-layout-mappings` rules work on `.sass`; `unit-layout-mappings` skips units stored in
  `$variables`.

## Known limitations

- `stylelint --fix` stops with an error on a `.sass` file, and the `.sass` file stays as it is.
  sass-parser writes every node as SCSS, so a fix would write SCSS into the file
  ([#146](https://github.com/theagenticengineer/stylelint-sass/issues/146)).
  - The error is `stylelint-sass cannot write the indented syntax`, and it names the file.
  - A `.sass` file with no problem stops a `--fix` run too.
  - In a run that mixes `.css` and `.sass` files, the `.css` files are fixed on disk, then the
    run stops and prints no report. Keep `.sass` files out of a `--fix` run:
    `stylelint --fix "src/**/*.css"`, then `stylelint "src/**/*.sass"`.
  - A file with a `<style lang="sass">` block stops a `--fix` run in the same way.
- With two copies of PostCSS, one for Stylelint and one for postcss-html, a file with no
  `<style lang="sass">` block can get a false report of `nesting-selector-no-missing-scoping-root` and
  `no-invalid-position-declaration`. It stops after the first Sass block that the run reads.
  - In a workspace with two copies of Stylelint, the false report can stay after that block too.
  - `npm ls postcss`, `pnpm why postcss` or `yarn why postcss` shows the copies.
  - The install line of [Vue and HTML files](#vue-and-html-files) gives one copy.
- A `<style lang="sass">` block that is indented as a whole gives a syntax error, as in Dart Sass.
  Prettier writes this form with `vueIndentScriptAndStyle: true`.
- An editor gets each report on `.sass`, and no edit for it. The Stylelint extension of VS Code asks
  for edits with `computeEditInfo: true`. sass-parser writes a node as SCSS, so an edit can break the
  file, and some fixes stop the run. Each `sass/*` rule turns the edits off for its file. The edits
  that fit `.sass` go too.
  - A file with a `<style lang="sass">` block gives no edit in its CSS and SCSS blocks either.
  - A `.scss` or `.css` file that sass-parser reads with a syntax of its own gives no edit either.
  - With no `sass/*` rule on, an edit can come back or stop the run. A fixable rule of another plugin
    that the config names before the first `sass/*` rule does the same. Set `computeEditInfo: false`
    in the override for `.sass` files there. At the root of the config, the option of the editor wins
    over it.
- `recommended` sets `disableFix: true` on each of its fixable rules, for Stylelint as a PostCSS
  plugin with `fix: true`. There, a fixable rule without it changes the tree in place of the report,
  and the changed tree is never written. Set it on each fixable rule that you turn on yourself.
- `comment-no-empty` reads a block of `//` lines by its line endings. With LF line endings,
  sass-parser joins the lines into one comment, so a blank `//` line inside the block passes.
  With CRLF line endings, each line is a comment of its own, and the blank `//` line is reported
  as an empty comment.
- `sass/function-no-unknown` reads one file at a time. In a project on `@import`, it reports a partial
  that calls a function of another partial. Load the function with `@use`, name it in
  `ignoreFunctions`, or set the rule to `null`.
- A Sass syntax error is reported as a `CssSyntaxError` problem in its file, and the other files
  of the run are still linted.

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md) for the development workflow, branch naming conventions,
and rule implementation guide.

The fastest way to get a working dev environment is with a
[Dev Container](.devcontainer/README.md) — open the repo in VS Code or Cursor and run
**Dev Containers: Reopen in Container**. Everything (Node 22, pnpm, GitHub CLI (gh),
Claude Code) is pre-installed, and host authentication persists across rebuilds
via bind mounts.
