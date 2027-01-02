import { describe, it, expect } from 'vitest';
import stylelint from 'stylelint';
import customSyntax from '../../syntax.js';

const config = {
  plugins: ['./src/index.ts'],
  customSyntax,
  rules: { 'sass/no-duplicate-mixins': true },
};

async function lint(code: string) {
  const result = await stylelint.lint({ code, config });
  return result.results[0]!;
}

describe('sass/no-duplicate-mixins', () => {
  // BAD cases — should report

  it('rejects duplicate mixin at root scope (= shorthand)', async () => {
    const code = '=button\n  padding: 8px 16px\n\n=button\n  padding: 12px 24px';
    const result = await lint(code);
    expect(result.warnings).toHaveLength(1);
    expect(result.warnings[0].rule).toBe('sass/no-duplicate-mixins');
  });

  it('rejects duplicate with = shorthand', async () => {
    const code = '=reset\n  margin: 0\n\n=reset\n  margin: 0\n  padding: 0';
    const result = await lint(code);
    expect(result.warnings).toHaveLength(1);
    expect(result.warnings[0].rule).toBe('sass/no-duplicate-mixins');
  });

  it('rejects duplicate using @mixin syntax', async () => {
    const code = '@mixin card\n  border: 1px solid #ccc\n\n@mixin card\n  border: 1px solid #ddd';
    const result = await lint(code);
    expect(result.warnings).toHaveLength(1);
    expect(result.warnings[0].rule).toBe('sass/no-duplicate-mixins');
  });

  it('rejects duplicate with different parameters', async () => {
    const code =
      '=spacing($size)\n  padding: $size\n\n=spacing($size, $direction: all)\n  padding: $size';
    const result = await lint(code);
    expect(result.warnings).toHaveLength(1);
    expect(result.warnings[0].rule).toBe('sass/no-duplicate-mixins');
  });

  // GOOD cases — should NOT report

  it('accepts unique mixin names', async () => {
    const code =
      '=button-base\n  padding: 8px 16px\n\n=button-primary\n  +button-base\n  background: blue';
    const result = await lint(code);
    expect(result.warnings).toHaveLength(0);
  });

  it('accepts single mixin definition with @mixin', async () => {
    const code = '@mixin respond-to($bp)\n  @media (min-width: $bp)\n    @content';
    const result = await lint(code);
    expect(result.warnings).toHaveLength(0);
  });
});

describe('sass/no-duplicate-mixins, with `nestedScopes: true`', () => {
  /**
   * Lints a text and lists the lines of its reports.
   *
   * @param code - A stylesheet of the indented syntax
   * @param nestedScopes - The option
   * @returns The line of each report
   */
  async function lines(code: string, nestedScopes: boolean) {
    const rules = { 'sass/no-duplicate-mixins': [true, { nestedScopes }] };
    const { results } = await stylelint.lint({ code, config: { ...config, rules } });
    const { warnings, parseErrors, invalidOptionWarnings } = results[0]!;
    expect(parseErrors).toEqual([]);
    expect(invalidOptionWarnings).toEqual([]);
    return warnings.map(({ line }) => line);
  }

  it.each([
    ['@mixin', '@mixin a\n  top: 0\n.b\n  @mixin a\n    top: 1px\n', [4]],
    ['=', '=a\n  top: 0\n.b\n  =a($x)\n    top: 1px\n', [4]],
    [
      'both spellings, and _ for -',
      '=a-b\n  top: 0\n.b\n  .c\n    @mixin a_b\n      top: 1px\n',
      [5],
    ],
  ])('reports a nested mixin with %s, and accepts it by default', async (_name, code, expected) => {
    expect(await lines(code, true)).toEqual(expected);
    expect(await lines(code, false)).toEqual([]);
  });

  it.each([
    ['two scopes side by side', '.a\n  =x\n    top: 0\n.b\n  =x\n    top: 0\n'],
    ['a mixin of an outer scope after the nested one', '.b\n  =a\n    top: 0\n=a\n  top: 0\n'],
    ['another name', '=a\n  top: 0\n.b\n  =b\n    top: 0\n'],
  ])('accepts %s', async (_name, code) => {
    expect(await lines(code, true)).toEqual([]);
  });

  it('reports one scope once', async () => {
    expect(await lines('=a\n  top: 0\n=a\n  top: 0\n', true)).toEqual([3]);
  });

  it.each([{ nested: true }, { nestedScopes: 1 }])('refuses the option %j', async (option) => {
    const rules = { 'sass/no-duplicate-mixins': [true, option] };
    const code = '=a\n  top: 0\n=a\n  top: 0\n';
    const { results } = await stylelint.lint({ code, config: { ...config, rules } });
    expect(results[0]!.invalidOptionWarnings).toHaveLength(1);
    expect(results[0]!.warnings).toEqual([]);
  });
});
