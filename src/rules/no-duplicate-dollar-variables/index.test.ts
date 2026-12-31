import { describe, it, expect } from 'vitest';
import stylelint from 'stylelint';
import customSyntax from '../../syntax.js';

const config = {
  plugins: ['./src/index.ts'],
  customSyntax,
  rules: { 'sass/no-duplicate-dollar-variables': true },
};

async function lint(code: string, overrides?: Record<string, unknown>) {
  const result = await stylelint.lint({
    code,
    config: overrides ? { ...config, rules: { ...overrides } } : config,
  });
  return result.results[0]!;
}

describe('sass/no-duplicate-dollar-variables', () => {
  // BAD cases — should report

  it('rejects duplicate at root scope', async () => {
    const result = await lint('$color: red\n$color: blue');
    expect(result.warnings).toHaveLength(1);
    expect(result.warnings[0].rule).toBe('sass/no-duplicate-dollar-variables');
  });

  it('rejects duplicate inside same rule block', async () => {
    const result = await lint('.component\n  $size: 16px\n  $size: 20px\n  font-size: $size');
    expect(result.warnings).toHaveLength(1);
    expect(result.warnings[0].rule).toBe('sass/no-duplicate-dollar-variables');
  });

  it('rejects duplicate across declarations in same scope', async () => {
    const result = await lint('$spacing: 8px\n$primary: blue\n$spacing: 12px');
    expect(result.warnings).toHaveLength(1);
    expect(result.warnings[0].rule).toBe('sass/no-duplicate-dollar-variables');
  });

  // GOOD cases — should NOT report

  it('accepts unique variable names', async () => {
    const result = await lint('$spacing-sm: 4px\n$spacing-md: 8px\n$spacing-lg: 16px');
    expect(result.warnings).toHaveLength(0);
  });

  it('accepts same name in different scopes', async () => {
    const result = await lint('$color: red\n\n.component\n  $color: blue\n  color: $color');
    expect(result.warnings).toHaveLength(0);
  });

  it('accepts different variables', async () => {
    const result = await lint('$font-family: sans-serif\n$font-size: 16px\n$font-weight: 400');
    expect(result.warnings).toHaveLength(0);
  });

  // Options: ignoreDefaults

  it('reports !default duplicate when ignoreDefaults is off', async () => {
    const result = await lint('$primary: blue !default\n$primary: red');
    expect(result.warnings).toHaveLength(1);
  });

  it('ignores !default with ignoreDefaults: true', async () => {
    const result = await lint('$primary: blue !default\n$primary: red', {
      'sass/no-duplicate-dollar-variables': [true, { ignoreDefaults: true }],
    });
    expect(result.warnings).toHaveLength(0);
  });

  // Options: ignoreInside

  it('ignores duplicates inside if-else with ignoreInside: ["if-else"]', async () => {
    // $bg at root AND inside @if — would be a same-scope duplicate without ignoreInside
    const code = ['$bg: white', '', '@if $theme == dark', '  $bg: #111', '  $bg: #222'].join('\n');
    // Without the option, the two $bg inside @if would trigger a warning
    const withoutOption = await lint(code);
    expect(withoutOption.warnings).toHaveLength(1);
    // With the option, duplicates inside if-else are ignored
    const result = await lint(code, {
      'sass/no-duplicate-dollar-variables': [true, { ignoreInside: ['if-else'] }],
    });
    expect(result.warnings).toHaveLength(0);
  });

  it('ignores duplicates inside at-rule with ignoreInside: ["at-rule"]', async () => {
    const code = ['@mixin theme($mode)', '  $bg: white', '  $bg: black'].join('\n');
    // Without the option, duplicate $bg inside @mixin triggers a warning
    const withoutOption = await lint(code);
    expect(withoutOption.warnings).toHaveLength(1);
    // With the option, duplicates inside any at-rule are ignored
    const result = await lint(code, {
      'sass/no-duplicate-dollar-variables': [true, { ignoreInside: ['at-rule'] }],
    });
    expect(result.warnings).toHaveLength(0);
  });

  it('still reports root-scope duplicates with ignoreInside: ["if-else"]', async () => {
    const code = [
      '$var: 10px',
      '@if true',
      '  $inner-var: 20px',
      '  $inner-var: 30px',
      '$var: 50px',
    ].join('\n');
    const result = await lint(code, {
      'sass/no-duplicate-dollar-variables': [true, { ignoreInside: ['if-else'] }],
    });
    expect(result.warnings).toHaveLength(1);
    expect(result.warnings[0]!.text).toContain("'$var'");
  });

  it('still reports root-scope duplicates with ignoreInside: ["at-rule"]', async () => {
    const code = [
      '$var: 10px',
      '@mixin test',
      '  $inner-var: 20px',
      '  $inner-var: 30px',
      '$var: 50px',
    ].join('\n');
    const result = await lint(code, {
      'sass/no-duplicate-dollar-variables': [true, { ignoreInside: ['at-rule'] }],
    });
    expect(result.warnings).toHaveLength(1);
    expect(result.warnings[0]!.text).toContain("'$var'");
  });

  it('ignores both if-else and at-rule with ignoreInside: ["if-else", "at-rule"]', async () => {
    const code = [
      '$root: 1px',
      '@mixin theme',
      '  $mixin-var: 2px',
      '  $mixin-var: 3px',
      '@if true',
      '  $if-var: 4px',
      '  $if-var: 5px',
      '$root: 6px',
    ].join('\n');
    const result = await lint(code, {
      'sass/no-duplicate-dollar-variables': [true, { ignoreInside: ['if-else', 'at-rule'] }],
    });
    // Only $root duplicate at root scope should be reported
    expect(result.warnings).toHaveLength(1);
    expect(result.warnings[0]!.text).toContain("'$root'");
  });
});

describe('sass/no-duplicate-dollar-variables, scopes', () => {
  const RULE = 'sass/no-duplicate-dollar-variables';

  /**
   * Lints a text and lists the lines of its reports.
   *
   * @param code - A stylesheet of the indented syntax
   * @param options - The secondary options
   * @returns The line of each report
   */
  async function lines(code: string, options: Record<string, unknown> = {}) {
    const { warnings, parseErrors, invalidOptionWarnings } = await lint(code, {
      [RULE]: [true, options],
    });
    expect(parseErrors).toEqual([]);
    expect(invalidOptionWarnings).toEqual([]);
    return warnings.map(({ line }) => line);
  }

  const NESTED = '$x: 1\n.a\n  $x: 2\n  .b\n    $x: 3\n.c\n  $x: 4\n  $x: 5\n';

  it.each([
    ['!global twice in a rule', '$a: 1\n.b\n  $a: 2 !global\n  $a: 3 !global\n', [4]],
    ['!global twice with _ for -', '=b\n  $a-b: 1 !global\n  $a_b: 2 !global\n', [3]],
    ['!global and a plain write in a root @if', '$a: 1\n@if true\n  $a: 2 !global\n  $a: 3\n', [4]],
    ['a plain write and !global in a root @if', '$a: 1\n@if true\n  $a: 2\n  $a: 3 !global\n', [4]],
    [
      'both writes in a root @else',
      '$a: 1\n@if $b\n  c\n    top: 0\n@else\n  $a: 2 !global\n  $a: 3\n',
      [7],
    ],
    [
      'both writes in nested loops of the root',
      '$a: 1\n@each $i in 1\n  @for $j from 1 to 2\n    $a: 2 !global\n    $a: 3\n',
      [5],
    ],
    ['both writes in @while of the root', '$a: 1\n@while $a < 2\n  $a: 2 !global\n  $a: 3\n', [4]],
    ['!global after !default !global', '=m\n  $a: 1 !default !global\n  $a: 2 !global\n', [3]],
    ['!global at the root', '$a: 1\n$a: 2 !global\n', [2]],
    ['two variables of one scope', NESTED, [8]],
    ['!default in a rule', '.b\n  $a: 1\n  $a: 2 !default\n', [3]],
    ['!default !global at the root', '$a: 1\n$a: 2 !default !global\n', [2]],
    ['!default in a comment', '$a: 1\n$a: 2 // !default\n', [2]],
  ])('reports %s', async (_name, code, expected) => {
    expect(await lines(code)).toEqual(expected);
  });

  it.each([
    ['!global in a rule', '$a: 1\n.b\n  $a: 2 !global\n'],
    ['!global in a mixin', '$a: null !default\n=b\n  $a: 2 !global\n'],
    ['!global in two rules', '.b\n  $a: 1 !global\n.c\n  $a: 2 !global\n'],
    [
      '!global in @if and @else',
      '$a: 1\n=b\n  @if $c\n    $a: 2 !global\n  @else\n    $a: 3 !global\n',
    ],
    ['the root variable after !global', '.b\n  $a: 1 !global\n$a: 2\n'],
    ['a nested variable with no !global', '$a: 1\n.b\n  $a: 2\n'],
    ['a local variable beside !global', '.b\n  $a: 1 !global\n  $a: 2\n'],
    ['!default !global in a rule', '$a: 1\n.b\n  $a: 2 !default !global\n'],
    ['!global in a comment', '$a: 1\n.b\n  $a: 2 // !global\n'],
    [
      '!global and a local variable in @if of a rule',
      '$a: 1\n.b\n  @if true\n    $a: 2 !global\n    $a: 3\n',
    ],
    ['!global and a local variable in @media', '$a: 1\n@media print\n  $a: 2 !global\n  $a: 3\n'],
    ['!default !global after !global', '=m\n  $a: 2 !global\n  $a: 1 !default !global\n'],
    ['!global of another variable', '$a: 1\n.b\n  $b: 2 !global\n'],
  ])('accepts %s', async (_name, code) => {
    expect(await lines(code)).toEqual([]);
  });

  it('refuses a `nestedScopes` that is no boolean', async () => {
    const { warnings, invalidOptionWarnings } = await lint('$a: 1\n$a: 2\n', {
      'sass/no-duplicate-dollar-variables': [true, { nestedScopes: 1 }],
    });
    expect([invalidOptionWarnings.length, warnings.length]).toEqual([1, 0]);
  });

  it('ignores !global inside an at-rule with `ignoreInside`', async () => {
    const code = '$a: 1\n=b\n  $a: 2 !global\n';
    const options = { nestedScopes: true, ignoreInside: ['at-rule'] };
    expect(await lines(code, options)).toEqual([]);
  });

  it('ignores !default with `ignoreDefaults`, and reads the flag alone', async () => {
    expect(await lines('$a: 1 !default\n$a: 2\n', { ignoreDefaults: true })).toEqual([]);
    expect(await lines('$a: "!default"\n$a: 2\n', { ignoreDefaults: true })).toEqual([2]);
  });

  it('ignores !default with `ignoreDefaults` in a tree of PostCSS', async () => {
    const { results } = await stylelint.lint({
      code: '$a: 1;\n$a: 2 !default;\n$b: 1;\n$b: 2;\n',
      config: {
        plugins: ['./src/index.ts'],
        rules: { 'sass/no-duplicate-dollar-variables': [true, { ignoreDefaults: true }] },
      },
    });
    expect(results[0]!.warnings.map(({ line }) => line)).toEqual([4]);
  });

  describe('with `nestedScopes: true`', () => {
    it.each([
      ['each scope around the variable', NESTED, [3, 5, 7, 8]],
      ['a variable in @if', '$a: 1\n@if $b\n  $a: 2\n', [3]],
      ['a variable below two levels', '.a\n  $x: 1\n  @media print\n    .b\n      $x: 2\n', [5]],
      ['!global after !default !global', '=m\n  $a: 1 !default !global\n  $a: 2 !global\n', [3]],
      ['!global in a rule', '$a: 1\n.b\n  $a: 2 !global\n', [3]],
      ['!global in a mixin', '$a: 1\n=b\n  $a: 2 !global\n', [3]],
      ['!global in two rules', '.b\n  $a: 1 !global\n.c\n  $a: 2 !global\n', [4]],
      ['!global twice in a rule', '.b\n  $a: 2 !global\n  $a: 3 !global\n', [3]],
      ['the root variable after !global', '.b\n  $a: 1 !global\n$a: 2\n', [3]],
      ['!global with _ for -', '$a-b: 1\n.b\n  $a_b: 2 !global\n', [3]],
    ])('reports %s', async (_name, code, expected) => {
      expect(await lines(code, { nestedScopes: true })).toEqual(expected);
    });

    it.each([
      ['another variable beside !global', '.b\n  $a: 1 !global\n  $b: 2\n'],
      ['!default !global in a rule', '$a: 1\n.b\n  $a: 2 !default !global\n'],
      ['two scopes side by side', '.a\n  $x: 1\n.b\n  $x: 2\n'],
      ['a variable of an outer scope after the nested one', '.a\n  .b\n    $x: 1\n  $x: 2\n'],
    ])('accepts %s', async (_name, code) => {
      expect(await lines(code, { nestedScopes: true })).toEqual([]);
    });
  });
});
