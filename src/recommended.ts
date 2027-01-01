import stylelint from 'stylelint';
import { PRIVATE_OR_PUBLIC_KEBAB_CASE } from './utils/patterns.js';

/**
 * Core rules newer than Stylelint 17.8.0, the floor of the peer range, that report valid Sass. The
 * recommended config turns each one off only when the installed Stylelint ships it. A config that
 * names an unknown rule makes Stylelint report `Unknown rule` in every file, also with `null`.
 */
const NEWER_CORE_RULES = [
  // Stylelint 17.10.0. `sass/selector-no-invalid` takes its place.
  'selector-no-invalid',
  // Stylelint 17.15.0. It reads `&` as CSS does, and Sass joins it as text.
  'selector-no-unmatchable',
  // Stylelint 18.0.0. It reads the text of a value as CSS, `!important` too.
  'value-no-invalid',
];

/** The entries of {@link NEWER_CORE_RULES} that the installed Stylelint ships, off. */
const newerCoreRules = Object.fromEntries(
  NEWER_CORE_RULES.filter((name) => name in stylelint.rules).map((name) => [name, null]),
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
 * The functions of CSS that take a length, or another function with one. `length-zero-no-unit` skips
 * the arguments of each other function, because it can be one of Sass or of the project.
 */
const LENGTH_FUNCTIONS = [
  'translate(?:3d|[xyz])?',
  'perspective',
  'blur',
  'drop-shadow',
  '(?:-\\w+-)?(?:repeating-)?(?:linear|radial|conic)-gradient',
  '-webkit-gradient',
  '(?:-webkit-)?(?:image-set|cross-fade)',
  'light-dark',
  'circle',
  'ellipse',
  'inset',
  'polygon',
  'rect',
  'xywh',
  'shape',
  'ray',
  'minmax',
  'fit-content',
  'repeat',
  'view',
  'anchor',
  'anchor-size',
  'attr',
  'env',
  'var',
];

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
          // Known to the core rule with no arguments. It reports `@content(1px)`.
          'content',
        ],
      },
    ],
    'shorthand-property-no-redundant-values': NO_FIX,
    // A zero keeps its unit where a calculation can read it: `calc(100% - 0)` is invalid, and Dart
    // Sass stops on `calc(100% - $gap)` with `$gap: 0`. The rule itself leaves `$gap: 0px` alone.
    'length-zero-no-unit': [
      true,
      {
        disableFix: true,
        ignore: ['custom-properties'],
        // Parentheses alone, as in `(min-width: 0px)`, are a function with no name to the rule.
        ignoreFunctions: [`/^(?!(?:${LENGTH_FUNCTIONS.join('|')})?$)/i`],
        ignorePreludeOfAtRules: [
          'use',
          'forward',
          'mixin',
          'include',
          'content',
          'function',
          'return',
          'if',
          'else',
          'each',
          'for',
          'while',
          'debug',
          'warn',
          'error',
        ],
      },
    ],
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
    ...newerCoreRules,
    // Off: each of these core rules stops the run on valid `.sass`, and stylelint-config-standard
    // turns it on. The first two read `Declaration.important`, which sass-parser has yet to build.
    // The last one throws on a `//` comment.
    'annotation-no-unknown': null,
    'keyframe-declaration-no-important': null,
    'comment-whitespace-inside': null,
    // Off: stylelint-config-standard turns each of these core rules on, and each one reports valid
    // Sass. The first ones read the text of a value, a prelude or a query as CSS.
    'at-rule-prelude-no-invalid': null,
    'at-rule-descriptor-value-no-unknown': null,
    'media-query-no-invalid': null,
    // sass-parser gives each color as six digits, a named color too.
    'color-hex-length': null,
    // sass-parser keeps `!important` in the value, and both rules read it as the name of a font. The
    // second one has an option for it.
    'font-family-name-quotes': null,
    'font-family-no-missing-generic-family-keyword': [
      true,
      { ignoreFontFamilies: ['/!important/i'] },
    ],
    // A name in a variable, a map or a nested property keeps its case: `$f: Arial`, `$n: fadeIn`.
    'value-keyword-case': null,
    // sass-parser gives no text before a node, so the empty line above it never reaches the rules.
    'at-rule-empty-line-before': null,
    'comment-empty-line-before': null,
    'custom-property-empty-line-before': null,
    'declaration-empty-line-before': null,
    'rule-empty-line-before': null,
    // Sass reads the name of a function with its case, so `doubleGap()` is no `doublegap()`.
    'function-name-case': null,
    // `url()` makes a CSS import of a Sass import.
    'import-notation': null,
    // An interpolation, such as `@layer #{$a}`, fails the pattern.
    'layer-name-pattern': null,
    'container-name-pattern': null,
    // Sass writes each CSS import first. A part of a nested property has a declaration around it.
    'no-invalid-position-at-import-rule': null,
    'no-invalid-position-declaration': null,
    // On, as in stylelint-config-recommended-scss: in a mixin and in the content block of an
    // `@include`, the scope of `&` comes from another place.
    'nesting-selector-no-missing-scoping-root': [true, { ignoreAtRules: ['mixin', 'include'] }],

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
