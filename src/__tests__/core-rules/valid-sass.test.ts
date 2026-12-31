/**
 * The core rules that report valid Sass. `stylelint-config-standard` turns each one on, and
 * `recommended` after it turns the rule off, or gives it the option that stops the false report.
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { runInNewContext } from 'node:vm';
import { describe, it, expect } from 'vitest';
import stylelint from 'stylelint';
import recommended from '../../recommended.js';
import customSyntax from '../../syntax.js';
import { compile, sass1, sass2 } from '../dart-sass.js';
import { hasRule } from './lint.js';

/** For each rule, valid Sass that the rule reports with the setting of the standard config. */
const FALSE_REPORTS: [rule: string, ...sources: string[]][] = [
  [
    'at-rule-prelude-no-invalid',
    '@function sum($a, $b)\n  @return $a + $b\n.a\n  top: sum(1px, 2px)\n',
    '=m($a: 1px)\n  top: $a\n.a\n  +m\n',
    '$n: b\n@layer #{$n}\n  .a\n    top: 1px\n',
  ],
  [
    'value-no-invalid',
    '@function double($a)\n  @return $a * 2\n.a\n  padding: double(1px)\n  top: double(2px) 1px\n' +
      '$c: 1px\n.b\n  border: 1px solid $c\n',
    '.a\n  top: 1px !important\n',
  ],
  [
    'at-rule-descriptor-value-no-unknown',
    '$f: "b"\n@font-face\n  font-family: $f\n  src: url(c.woff)\n',
  ],
  [
    'media-query-no-invalid',
    '$w: 100px\n@media (min-width: $w + 1) and (max-width: 2 * $w)\n  .a\n    top: 1px\n',
    '$q: screen\n@media #{$q} and (color)\n  .a\n    top: 1px\n',
  ],
  ['color-hex-length', '.a\n  color: red\n', '.a\n  color: #fff\n'],
  ['font-family-name-quotes', '.a\n  font-family: Arial, serif !important\n'],
  [
    'font-family-no-missing-generic-family-keyword',
    '.a\n  font-family: Arial, serif !important\n',
    '.a\n  font-family: Arial, serif !IMPORTANT\n',
  ],
  [
    'function-name-case',
    '@function doubleGap($a)\n  @return $a * 2\n.a\n  width: doubleGap(1px)\n',
  ],
  [
    'value-keyword-case',
    '$font-stack: Helvetica, Arial, sans-serif\n.a\n  font-family: $font-stack\n',
    '$m: (Arial: 1px)\n.a\n  .b\n    font:\n      family: Arial, serif\n',
    '@keyframes fadeIn\n  to\n    top: 0\n.a\n  animation:\n    name: fadeIn\n',
  ],
  ['rule-empty-line-before', '.a\n  top: 0\n\n.b\n  top: 0\n'],
  ['at-rule-empty-line-before', '.a\n  top: 0\n\n  @media print\n    left: 0\n'],
  ['comment-empty-line-before', '.a\n  top: 0\n\n  // c\n  left: 0\n'],
  ['custom-property-empty-line-before', '.a\n  top: 0\n\n  --b: 0\n'],
  ['declaration-empty-line-before', '.a\n  @media print\n    top: 0\n\n  left: 0\n'],
  ['import-notation', '@import "b"\n', '.a\n  top: 1px\n@import "b.css"\n'],
  ['layer-name-pattern', '$n: b\n@layer #{$n}, c.#{$n}\n'],
  ['container-name-pattern', '$n: b\n@container #{$n} (width > 1px)\n  .a\n    top: 1px\n'],
  [
    'nesting-selector-no-missing-scoping-root',
    '=m\n  &:hover\n    top: 1px\n  @media print\n    & .b\n      top: 1px\n.a\n  +m\n',
    '=m\n  .a\n    @content\n+m\n  &:hover\n    top: 1px\n',
  ],
  ['no-invalid-position-at-import-rule', '.a\n  top: 1px\n@import "b.css"\n'],
  ['no-invalid-position-declaration', '.a\n  font:\n    size: 1px\n    weight: 700\n'],
  ['selector-no-unmatchable', '.a\n  &::before\n    &:hover\n      top: 1px\n'],
  ['at-rule-no-unknown', '=m\n  @content(1px)\n+m using ($a)\n  .a\n    top: $a\n'],
];

/**
 * Lints with one core rule.
 *
 * @param rule - The name of the rule
 * @param code - The `.sass` source
 * @param after - The rules of a config after the standard one
 * @returns The rules that report
 */
async function lint(
  rule: string,
  code: string,
  after: stylelint.Config['rules'] = {},
): Promise<string[]> {
  const standard = await stylelint.resolveConfig('a.css', {
    config: { extends: ['stylelint-config-standard'] },
  });
  const { results } = await stylelint.lint({
    code,
    codeFilename: 'a.sass',
    config: { customSyntax, rules: { [rule]: standard!.rules![rule], ...after } },
  });
  expect(results[0]!.invalidOptionWarnings).toEqual([]);
  return results[0]!.warnings.map((warning) => warning.rule);
}

it('recommended gives two core rules the exact options that valid Sass needs', () => {
  expect(recommended.rules).toMatchObject({
    'font-family-no-missing-generic-family-keyword': [
      true,
      { ignoreFontFamilies: ['/!important/i'] },
    ],
    'nesting-selector-no-missing-scoping-root': [true, { ignoreAtRules: ['mixin', 'include'] }],
  });
});

describe.each(FALSE_REPORTS)('%s after stylelint-config-standard', (rule, ...sources) => {
  it('gets a new setting in recommended, when Stylelint ships it', () => {
    if (hasRule(rule)) expect(recommended.rules).toHaveProperty([rule]);
    else expect(recommended.rules).not.toHaveProperty([rule]);
  });

  it.skipIf(!hasRule(rule)).each(sources)('reports valid Sass on its own: %s', async (code) => {
    for (const sass of [sass1, sass2]) expect(compile(sass, code).error).toBeUndefined();
    expect(await lint(rule, code)).toContain(rule);
    const setting = recommended.rules[rule as keyof typeof recommended.rules];
    expect(await lint(rule, code, { [rule]: setting })).toEqual([]);
  });
});

/** The option of the README for a project that checks the case of keywords. */
const KEYWORD_CASE = (() => {
  const readme = readFileSync(resolve(import.meta.dirname, '../../../README.md'), 'utf8');
  const entry = /^'value-keyword-case': (\[.*?^\]),$/ms.exec(readme)![1]!;
  return JSON.parse(JSON.stringify(runInNewContext(entry))) as [string, object];
})();

it('value-keyword-case skips variables and nested names with the option of the README', async () => {
  const after = { 'value-keyword-case': KEYWORD_CASE };
  for (const code of FALSE_REPORTS.find(([rule]) => rule === 'value-keyword-case')!.slice(1)) {
    expect(await lint('value-keyword-case', code, after)).toEqual([]);
  }
  const mistake = '.a\n  display: BLOCK\n  font:\n    weight: BOLD\n';
  expect(await lint('value-keyword-case', mistake, after)).toHaveLength(2);
  const argument = '$m: (Foo: 1px)\n.a\n  top: map-get($m, Foo)\n';
  expect(await lint('value-keyword-case', argument, after)).toHaveLength(1);
});

describe('a rule that keeps its place in recommended', () => {
  it.each([
    ['at-rule-no-unknown', '@contnt(1px)\n'],
    ['nesting-selector-no-missing-scoping-root', '&:hover\n  top: 1px\n'],
    ['nesting-selector-no-missing-scoping-root', '@each $a in b, c\n  &:hover\n    top: 1px\n'],
    ['nesting-selector-no-missing-scoping-root', '@if true\n  &:hover\n    top: 1px\n'],
    ['nesting-selector-no-missing-scoping-root', '@layer a\n  &:hover\n    top: 1px\n'],
    ['font-family-no-missing-generic-family-keyword', '.a\n  font-family: Arial\n'],
    ['nesting-selector-no-missing-scoping-root', '@media print\n  & .b\n    top: 1px\n'],
  ])('%s still reports a mistake: %s', async (rule, code) => {
    const setting = recommended.rules[rule as keyof typeof recommended.rules];
    expect(await lint(rule, code, { [rule]: setting })).toEqual([rule]);
  });
});
