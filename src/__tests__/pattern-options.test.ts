import stylelint from 'stylelint';
import { describe, expect, it } from 'vitest';
import customSyntax from '../syntax.js';

const CODE: Record<string, string> = {
  'sass/at-function-pattern': '@function fooBar()\n  @return 1\n',
  'sass/at-mixin-pattern': '=fooBar\n  top: 0\n',
  'sass/dollar-variable-pattern': '$fooBar: 1\n',
  'sass/percent-placeholder-pattern': '%fooBar\n  top: 0\n',
};

/**
 * Lints a bad name with one pattern rule.
 *
 * @param rule - The name of the rule
 * @param option - The primary option
 * @returns The number of invalid options and the number of reports
 */
async function lint(rule: string, option: unknown): Promise<[number, number]> {
  const { results } = await stylelint.lint({
    code: CODE[rule]!,
    config: { plugins: ['./src/index.ts'], customSyntax, rules: { [rule]: [option] } },
  });
  return [results[0]!.invalidOptionWarnings.length, results[0]!.warnings.length];
}

describe.each(Object.keys(CODE))('the pattern option of %s', (rule) => {
  it.each(['', '/', '//', '(', '/(/', 1])('refuses %j', async (option) => {
    expect(await lint(rule, option)).toEqual([1, 0]);
  });

  it.each([true, '^[a-z]+$', '/^[a-z]+$/', /^[a-z]+$/, '/a$'])('reads %s', async (option) => {
    expect(await lint(rule, option)).toEqual([0, 1]);
  });

  it('gives the same answer for each name with the flag `g`', async () => {
    const code = [1, 2, 3].map((n) => CODE[rule]!.replace('fooBar', `x${n}`)).join('');
    const config = { plugins: ['./src/index.ts'], customSyntax, rules: { [rule]: [/^x/g] } };
    const { results } = await stylelint.lint({ code, config });
    expect(results[0]!.warnings).toEqual([]);
  });
});
