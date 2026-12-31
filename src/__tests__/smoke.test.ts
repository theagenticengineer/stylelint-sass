import { describe, it, expect } from 'vitest';
import { resolve } from 'node:path';
import stylelint from 'stylelint';
import customSyntax from '../syntax.js';
import plugin from '../index.js';
import recommended from '../recommended.js';

const fixturesDir = resolve(import.meta.dirname, 'fixtures');

describe('plugin entry', () => {
  it('exports an array of rules', () => {
    expect(Array.isArray(plugin)).toBe(true);
  });
});

describe('recommended config', () => {
  const config = {
    plugins: ['./src/index.ts'],
    rules: recommended.rules,
    customSyntax,
  };

  it('produces zero warnings on valid.sass', async () => {
    const result = await stylelint.lint({
      files: resolve(fixturesDir, 'valid.sass'),
      config,
    });
    expect(result.results[0]!.warnings).toHaveLength(0);
  });

  it('produces warnings on invalid.sass', async () => {
    const result = await stylelint.lint({
      files: resolve(fixturesDir, 'invalid.sass'),
      config,
    });
    const warnings = result.results[0]!.warnings;
    const ruleNames = warnings.map((w) => w.rule);
    expect(ruleNames).toEqual(
      expect.arrayContaining([
        'color-no-invalid-hex',
        'shorthand-property-no-redundant-values',
        'length-zero-no-unit',
        'selector-no-deprecated',
        'block-no-empty',
        'no-duplicate-selectors',
        'no-descending-specificity',
        'max-nesting-depth',
        'at-rule-no-unknown',
        'sass/no-debug',
        'sass/no-warn',
        'sass/no-import',
        'sass/at-use-no-unnamespaced',
        'sass/no-duplicate-mixins',
        'sass/no-duplicate-load-rules',
        'sass/selector-no-redundant-nesting-selector',
        'sass/no-duplicate-dollar-variables',
        'sass/selector-no-union-class-name',
        'sass/dimension-no-non-numeric-values',
        'sass/no-color-literals',
        'sass/selector-no-adjacent-compounds',
        'sass/property-no-unknown',
        'sass/declaration-property-value-no-unknown',
        'sass/declaration-nested-properties-no-divided-groups',
        'sass/declaration-block-no-duplicate-properties',
        'sass/function-no-missing-interpolation-in-custom-property',
        'sass/dollar-variable-no-missing-interpolation',
      ]),
    );
  });

  // invalid.sass loads a module with `as *`, which can define each unknown name.
  it('reports an unknown function in a file with no foreign members', async () => {
    const { results } = await stylelint.lint({ code: '.a\n  width: clac(1px)\n', config });
    expect(results[0]!.warnings.map(({ rule }) => rule)).toEqual(['sass/function-no-unknown']);
  });

  // Each of the two calls gets one report.
  it('reports the global and the module function of a color channel', async () => {
    const code = '@use "sass:color"\n\n$a: red($c)\n$b: color.red($c)\n';
    const { results } = await stylelint.lint({ code, config });
    expect(results[0]!.warnings.map(({ rule, line }) => `${line} ${rule}`)).toEqual([
      '3 sass/no-global-function-names',
      '4 sass/function-color-channel',
    ]);
  });

  it('reports quote() and unquote() that change nothing', async () => {
    const code =
      '@use "sass:string"\n\n$a: string.quote("b")\n$c: string.unquote(d)\n$e: string.quote(f)\n';
    const { results } = await stylelint.lint({ code, config });
    expect(results[0]!.warnings.map(({ rule, line }) => `${line} ${rule}`)).toEqual([
      '3 sass/function-quote-no-quoted-strings-inside',
      '4 sass/function-unquote-no-unquoted-strings-inside',
    ]);
  });

  it('reports each form that stops Dart Sass 2 once', async () => {
    const code =
      '@use "sass:meta"\n@use "a" with ($-b: 1)\n\n$c: 1 !default !default\n$d: meta.call("e")\n\n=f\n  $g: 1 !global\n\n> .h\n  top: 0\n';
    const { results } = await stylelint.lint({ code, config });
    expect(results[0]!.warnings.map(({ rule, line }) => `${line} ${rule}`).sort()).toEqual([
      '10 sass/selector-no-bogus-combinators',
      '2 sass/load-no-private-configuration',
      '4 sass/dollar-variable-no-duplicate-flags',
      '5 sass/function-call-no-string-name',
      '8 sass/dollar-variable-no-undeclared-global',
    ]);
  });

  it('reports a line break on each side of an operator', async () => {
    const code = '$a: 1\n$b: ($a +\n  1)\n$c: ($a\n  + 1)\n';
    const { results } = await stylelint.lint({ code, config });
    expect(results[0]!.warnings.map(({ rule }) => rule)).toEqual([
      'sass/operator-no-newline-after',
      'sass/operator-no-newline-before',
    ]);
  });

  it('reports the underscore and the extension of a load URL', async () => {
    const { results } = await stylelint.lint({ code: '@use "ui/_card.sass"\n', config });
    expect(results[0]!.warnings.map(({ rule }) => rule)).toEqual([
      'sass/load-no-partial-leading-underscore',
      'sass/load-partial-extension',
    ]);
  });

  // A rule that runs a core rule newer than stylelint 17.8 reports only when the installed
  // stylelint ships that core rule.
  it('reports through the newer core rules the installed stylelint ships', async () => {
    const result = await stylelint.lint({
      files: resolve(fixturesDir, 'invalid.sass'),
      config,
    });
    const ruleNames = new Set(result.results[0]!.warnings.map((w) => w.rule));
    for (const rule of ['selector-no-invalid']) {
      expect(ruleNames.has(`sass/${rule}`), rule).toBe(rule in stylelint.rules);
      expect(ruleNames.has(rule), rule).toBe(false);
    }
  });
});
