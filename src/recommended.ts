import stylelint from 'stylelint';
import { PRIVATE_OR_PUBLIC_KEBAB_CASE } from './utils/patterns.js';

/**
 * Core rules newer than Stylelint 17.8.0, the floor of the peer range, that a `sass/*` rule takes
 * the place of. The recommended config turns each one off only when the installed Stylelint ships
 * it, because a config that names an unknown rule makes Stylelint report `Unknown rule` in every
 * file, also with the setting `null`.
 */
const REPLACED_NEWER_CORE_RULES = [
  // Stylelint 17.10.0
  'selector-no-invalid',
];

/** The entries of {@link REPLACED_NEWER_CORE_RULES} that the installed Stylelint ships, off. */
const replacedNewerCoreRules = Object.fromEntries(
  REPLACED_NEWER_CORE_RULES.filter((name) => name in stylelint.rules).map((name) => [name, null]),
);

/**
 * The setting of each fixable rule: on, with its fix off.
 *
 * A fix is the text of a changed node, and sass-parser writes a node as SCSS. So every report
 * stays, and no report carries an edit for `--fix` or for an editor. A test reads the config and
 * fails for a fixable rule with another setting.
 */
const NO_FIX = [true, { disableFix: true }];

/**
 * Recommended Stylelint configuration for `stylelint-sass`.
 *
 * Extends the plugin with a curated set of core Stylelint rules and
 * Sass-specific rules suited for `.sass` (indented syntax) projects.
 */
export default {
  plugins: ['@theagenticengineer/stylelint-sass'],
  rules: {
    'color-no-invalid-hex': true,
    'block-no-empty': true,
    'no-duplicate-selectors': true,
    'no-descending-specificity': true,
    'max-nesting-depth': [3],
    'at-rule-no-unknown': [
      true,
      {
        ignoreAtRules: [
          'use',
          'forward',
          'mixin',
          'include',
          'function',
          'return',
          'extend',
          'at-root',
          'error',
          'warn',
          'debug',
          'if',
          'else',
          'each',
          'for',
          'while',
        ],
      },
    ],
    'shorthand-property-no-redundant-values': NO_FIX,
    'length-zero-no-unit': NO_FIX,
    'selector-no-deprecated': NO_FIX,
    // stylelint-config-recommended-scss turns on the scss counterpart. It reports `//` and `/* */`.
    'comment-no-empty': true,
    // Off: CSS does not define user-defined Sass functions such as `double()`, so the rule
    // reports them. sass/function-no-unknown takes its place.
    'function-no-unknown': null,
    // Off: each of these core rules reports valid Sass or throws on a `.sass` file, and a
    // `sass/*` rule takes its place. A config that is listed before `recommended` can turn the
    // core rule on.
    'property-no-unknown': null,
    'declaration-property-value-no-unknown': null,
    'declaration-block-no-duplicate-properties': null,
    'declaration-no-important': null,
    'declaration-block-no-redundant-longhand-properties': null,
    ...replacedNewerCoreRules,
    // Off: each of these core rules stops the run on valid `.sass`, and stylelint-config-standard
    // turns it on. The first two read `Declaration.important`, which sass-parser has yet to build.
    // The last one throws on a `//` comment.
    'annotation-no-unknown': null,
    'keyframe-declaration-no-important': null,
    'comment-whitespace-inside': null,

    // Removed in Stylelint 16, with the other formatting rules. Prettier formats SCSS and Less,
    // and has no parser for the indented syntax, so no tool takes their place on `.sass`:
    // 'no-eol-whitespace': true,
    // 'no-missing-end-of-source-newline': true,

    // Plugin rules
    'sass/no-debug': true,
    'sass/no-warn': true,
    'sass/no-import': true,
    'sass/dollar-variable-pattern': [PRIVATE_OR_PUBLIC_KEBAB_CASE],
    'sass/at-mixin-pattern': [PRIVATE_OR_PUBLIC_KEBAB_CASE],
    'sass/percent-placeholder-pattern': [PRIVATE_OR_PUBLIC_KEBAB_CASE],
    'sass/at-function-pattern': [PRIVATE_OR_PUBLIC_KEBAB_CASE],
    'sass/at-extend-no-missing-placeholder': true,
    'sass/extends-before-declarations': true,
    'sass/mixins-before-declarations': true,
    'sass/no-global-function-names': true,
    'sass/no-slash-division': true,
    'sass/at-use-no-redundant-alias': true,
    'sass/at-if-no-null': true,
    'sass/declarations-before-nesting': true,
    'sass/at-use-no-unnamespaced': true,
    'sass/no-duplicate-mixins': true,
    'sass/no-duplicate-load-rules': true,
    'sass/selector-no-redundant-nesting-selector': NO_FIX,
    'sass/no-duplicate-dollar-variables': true,
    'sass/selector-no-union-class-name': true,
    'sass/dimension-no-non-numeric-values': true,
    'sass/no-color-literals': true,
    'sass/operator-no-unspaced': NO_FIX,
    'sass/selector-no-adjacent-compounds': true,
    'sass/property-no-unknown': true,
    'sass/declaration-property-value-no-unknown': true,
    'sass/declaration-nested-properties-no-divided-groups': true,
    // stylelint-config-recommended sets the same option on the core rule: a fallback value of
    // another syntax, such as `width: 100px` before `width: fit-content`, is one declaration
    // for each browser.
    'sass/declaration-block-no-duplicate-properties': [
      true,
      { ignore: ['consecutive-duplicates-with-different-syntaxes'] },
    ],
    // Takes the place of the core rule `selector-no-invalid`, which reports a placeholder in a
    // selector list and a numeric suffix of the parent selector. The rule runs the core rule of
    // Stylelint 17.10 or later on selectors of the same length, and reports nothing on an older
    // Stylelint.
    'sass/selector-no-invalid': true,
    'sass/function-no-missing-interpolation-in-custom-property': true,
    'sass/dollar-variable-no-missing-interpolation': true,
    'sass/function-no-unknown': true,
    'sass/load-no-partial-leading-underscore': true,
    'sass/load-partial-extension': 'never',
    'sass/operator-no-newline-after': true,
    'sass/operator-no-newline-before': true,
    'sass/function-quote-no-quoted-strings-inside': true,
    'sass/function-unquote-no-unquoted-strings-inside': true,
    'sass/function-color-channel': true,
    'sass/dollar-variable-no-undeclared-global': true,
    'sass/dollar-variable-no-duplicate-flags': true,
    'sass/load-no-private-configuration': true,
    'sass/function-call-no-string-name': true,
    'sass/selector-no-bogus-combinators': true,
    'sass/function-meta-no-escaped-string-name': true,
    'sass/function-if-no-legacy-syntax': true,
    'sass/function-color-no-css-filter': true,
  },
};
