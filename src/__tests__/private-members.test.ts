import { describe, it, expect } from 'vitest';
import stylelint from 'stylelint';
import customSyntax from '../syntax.js';
import recommended from '../recommended.js';

const PATTERN_RULES = [
  'sass/dollar-variable-pattern',
  'sass/percent-placeholder-pattern',
  'sass/at-mixin-pattern',
  'sass/at-function-pattern',
];

/**
 * Lints `.sass` source with `recommended` and keeps the reports of the four naming patterns.
 *
 * @param code - The `.sass` source
 * @returns The rule of each report
 */
async function patternReports(code: string): Promise<string[]> {
  const { results } = await stylelint.lint({
    code,
    config: { customSyntax, plugins: ['./src/index.ts'], rules: recommended.rules },
  });
  return results[0]!.warnings
    .map(({ rule }) => rule)
    .filter((rule) => PATTERN_RULES.includes(rule));
}

// Sass marks a private module member with one leading `-` or `_`, and `@use` hides it from
// other files. sass-parser reads `_` as `-` in the name of a variable, a mixin and a function.
// A placeholder is a selector, and it keeps its `_`.
describe('private members under recommended', () => {
  it.each([
    ['a variable with -', '$-gap: 4px\n'],
    ['a variable with _', '$_gap: 4px\n'],
    ['a placeholder with -', '%-base\n  top: 0\n'],
    ['a placeholder with _', '%_base\n  top: 0\n'],
    ['a mixin with -', '@mixin -box\n  top: 0\n'],
    ['a mixin with _', '@mixin _box\n  top: 0\n'],
    ['a mixin shorthand with -', '=-box\n  top: 0\n'],
    ['a mixin shorthand with _', '=_box\n  top: 0\n'],
    ['a function with -', '@function -double($n)\n  @return $n * 2\n'],
    ['a function with _', '@function _double($n)\n  @return $n * 2\n'],
    ['a private name of several words', '$-gap-large: 4px\n'],
  ])('accepts %s', async (_name, code) => {
    expect(await patternReports(code)).toEqual([]);
  });

  it.each([
    ['two leading hyphens on a variable', '$--gap: 4px\n', 'sass/dollar-variable-pattern'],
    ['an upper case private variable', '$-Gap: 4px\n', 'sass/dollar-variable-pattern'],
    [
      'two leading hyphens on a placeholder',
      '%--base\n  top: 0\n',
      'sass/percent-placeholder-pattern',
    ],
    ['a camel case private mixin', '=-boxLarge\n  top: 0\n', 'sass/at-mixin-pattern'],
    [
      'a camel case private function',
      '@function -doubleIt($n)\n  @return $n * 2\n',
      'sass/at-function-pattern',
    ],
  ])('still reports %s', async (_name, code, rule) => {
    expect(await patternReports(code)).toEqual([rule]);
  });

  it('still accepts public kebab-case names', async () => {
    expect(
      await patternReports(
        '$gap-large: 4px\n%base\n  top: 0\n=box\n  top: 0\n@function double($n)\n  @return $n * 2\n',
      ),
    ).toEqual([]);
  });

  it.each(PATTERN_RULES)('%s accepts the private prefix in recommended', (rule) => {
    const [pattern] = (recommended.rules as Record<string, unknown>)[rule] as [RegExp];
    expect(pattern.source).toBe('^[-_]?[a-z][a-z0-9]*(-[a-z0-9]+)*$');
  });
});
