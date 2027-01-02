import recommended from '../recommended.js';

/** The option that the examples of a page show, for an opt-in rule that has no `true`. */
const SHOWN: Record<string, string | [string[]]> = {
  'sass/at-else-empty-line-before': 'never',
  'sass/at-else-if-parentheses-space-before': 'always',
  'sass/at-function-named-arguments': 'never',
  'sass/at-function-parentheses-space-before': 'never',
  'sass/at-mixin-argumentless-call-parentheses': 'never',
  'sass/at-mixin-named-arguments': 'always',
  'sass/at-mixin-parentheses-space-before': 'never',
  'sass/declaration-nested-properties': 'never',
  'sass/dollar-variable-colon-newline-after': 'always-multi-line',
  'sass/dollar-variable-colon-space-after': 'always',
  'sass/dollar-variable-colon-space-before': 'never',
  'sass/dollar-variable-empty-line-after': 'always',
  'sass/dollar-variable-empty-line-before': 'always',
  'sass/double-slash-comment-empty-line-before': 'always',
  'sass/double-slash-comment-inline': 'never',
  'sass/double-slash-comment-whitespace-inside': 'always',
  'sass/function-disallowed-list': [['old-rem', 'math.random']],
  'sass/map-keys-quotes': 'always',
  'sass/media-feature-value-dollar-variable': 'always',
  'sass/selector-nest-combinators': 'always',
};

/**
 * Gives the setting that turns a rule of the plugin on: the one of `recommended`, or the one of the
 * page of an opt-in rule.
 *
 * @param name - The full name, with `sass/`
 * @returns The setting, for the `rules` of a config
 *
 * @example
 * ```ts
 * ruleOption('sass/no-debug'); // true
 * ruleOption('sass/double-slash-comment-inline'); // 'never'
 * ```
 */
export const ruleOption = (name: string) =>
  recommended.rules[name as keyof typeof recommended.rules] ?? SHOWN[name] ?? true;
