import { describe, it, expect } from 'vitest';
import stylelint from 'stylelint';
import customSyntax from '../syntax.js';
import recommended from '../recommended.js';
import { PRIVATE_OR_PUBLIC_KEBAB_CASE } from '../utils/patterns.js';

/**
 * Lints `.sass` source with one rule at its default pattern, which `true` selects.
 *
 * @param rule - The pattern rule
 * @param code - The `.sass` source
 * @returns The result of the file
 */
async function lintDefault(rule: string, code: string) {
  const { results } = await stylelint.lint({
    code,
    config: { customSyntax, plugins: ['./src/index.ts'], rules: { [rule]: true } },
  });
  return results[0]!;
}

// One constant is the default of the four rules and the pattern of recommended. Each case
// fails when that default accepts nothing, or when it accepts every name.
describe.each([
  {
    rule: 'sass/dollar-variable-pattern',
    kebab: '$font-size: 1px\n',
    privateDash: '$-gap: 1px\n',
    privateUnderscore: '$_gap: 1px\n',
    camel: '$fontSize: 1px\n',
    twice: '$--gap: 1px\n',
  },
  {
    rule: 'sass/at-mixin-pattern',
    kebab: '@mixin flex-center\n  top: 0\n',
    privateDash: '=-box\n  top: 0\n',
    privateUnderscore: '@mixin _box\n  top: 0\n',
    camel: '=flexCenter\n  top: 0\n',
    twice: '=-flexCenter\n  top: 0\n',
  },
  {
    rule: 'sass/percent-placeholder-pattern',
    kebab: '%button-base\n  top: 0\n',
    privateDash: '%-base\n  top: 0\n',
    privateUnderscore: '%_base\n  top: 0\n',
    camel: '%buttonBase\n  top: 0\n',
    twice: '%--base\n  top: 0\n',
  },
  {
    rule: 'sass/at-function-pattern',
    kebab: '@function to-rem($px)\n  @return $px\n',
    privateDash: '@function -double($n)\n  @return $n * 2\n',
    privateUnderscore: '@function _private-helper($val)\n  @return $val * 2\n',
    camel: '@function toRem($px)\n  @return $px\n',
    twice: '@function -toRem($px)\n  @return $px\n',
  },
])(
  'the default pattern of $rule',
  ({ rule, kebab, privateDash, privateUnderscore, camel, twice }) => {
    it('is the pattern that recommended sets', () => {
      expect((recommended.rules as Record<string, unknown[]>)[rule]![0]).toBe(
        PRIVATE_OR_PUBLIC_KEBAB_CASE,
      );
    });

    it('takes `true` as a valid option', async () => {
      expect((await lintDefault(rule, kebab)).invalidOptionWarnings).toEqual([]);
    });

    // An empty pattern would accept every name, so it is no pattern.
    it.each([[''], [['']]])('refuses the option %j as an invalid option', async (option) => {
      const { results } = await stylelint.lint({
        code: camel,
        config: { customSyntax, plugins: ['./src/index.ts'], rules: { [rule]: option } },
      });
      expect(results[0]!.invalidOptionWarnings).toHaveLength(1);
      expect(results[0]!.invalidOptionWarnings[0]!.text).toContain(`Invalid option value ""`);
    });

    it.each([
      ['a kebab-case name', kebab],
      ['a private name with -', privateDash],
      ['a private name with _', privateUnderscore],
    ])('accepts %s', async (_name, code) => {
      expect((await lintDefault(rule, code)).warnings).toEqual([]);
    });

    it.each([
      ['a camelCase name', camel],
      ['a private name outside the pattern', twice],
    ])('reports %s', async (_name, code) => {
      const { warnings } = await lintDefault(rule, code);
      expect(warnings.map((warning) => warning.rule)).toEqual([rule]);
    });
  },
);
