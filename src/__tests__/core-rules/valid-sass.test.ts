/**
 * The core rules that report valid Sass. `stylelint-config-standard` turns each one on, and
 * `recommended` after it turns the rule off, or gives it the option that stops the false report.
 */
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { runInNewContext } from 'node:vm';
import postcssHtml from 'postcss-html';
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
  [
    'length-zero-no-unit',
    '=m($g: 0px)\n  height: calc(100% - $g)\n.a\n  +m\n',
    '=m($g)\n  height: calc(100% - $g)\n.a\n  +m(0px)\n',
    '@function f($a: 0px)\n  @return $a + 1px\n.a\n  top: f()\n',
    '@function f()\n  @return 0px\n.a\n  height: calc(100% - f())\n',
    '@function f($a)\n  @return calc(100% - $a)\n.a\n  height: f(0px)\n',
    '@function f-g($a)\n  @return calc(100% - $a)\n.a\n  height: f-g($a: 0px)\n',
    '@use "sass:list"\n.a\n  height: calc(100% - list.nth(0px 1px, 1))\n  top: list.nth(0px 1px, 1)\n',
    '$b: true\n.a\n  top: if($b, 0px, 1px)\n',
    '$z: 0px\n@if $z == 0px\n  .a\n    top: 1px\n',
    '$z: 0px\n@if $z == 1px\n  .b\n    top: 1px\n@else if $z == 0px\n  .a\n    top: 1px\n',
    '@each $a in 0px, 1px\n  .a\n    height: calc(100% - $a)\n',
    '$i: 2px\n@while $i > 0px\n  .a\n    top: $i\n  $i: $i - 1px\n',
    '=m\n  @content(0px)\n.a\n  +m using ($y)\n    height: calc(100% - $y)\n',
    '@debug 0px\n',
    '@warn 0px\n',
    '@use "sass:math"\n.a\n  top: math.max(0px, 1px)\n',
    '=inset($g: 0px)\n  height: calc(100% - $g)\n.a\n  +inset\n',
    '=inset($g)\n  height: calc(100% - $g)\n.a\n  +inset(0px)\n',
    '@function repeat($a: 0px)\n  @return 1px + $a\n$b: repeat()\n',
  ],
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

it('length-zero-no-unit leaves a custom property alone, as in stylelint-config-standard', async () => {
  const code = '.a\n  --a: env(safe-area-inset-top, 0px)\n  height: calc(100% - var(--a))\n';
  const rule = 'length-zero-no-unit';
  expect(await lint(rule, code, { [rule]: true })).toEqual([rule]);
  expect(await lint(rule, code, { [rule]: recommended.rules[rule] })).toEqual([]);
});

it.each([
  '@use "a" with ($gap: 0px)\n',
  '@forward "a" with ($gap: 0px !default)\n',
  '@error 0px\n',
])('length-zero-no-unit leaves a zero in a Sass at-rule alone: %s', async (code) => {
  const rule = 'length-zero-no-unit';
  expect(await lint(rule, code)).toEqual([rule]);
  expect(await lint(rule, code, { [rule]: recommended.rules[rule] })).toEqual([]);
});

// stylelint-config-recommended-scss depends on postcss-scss.
const postcssScss = createRequire(createRequire(import.meta.url).resolve('stylelint-scss'))(
  'postcss-scss',
) as stylelint.CustomSyntax;

it('length-zero-no-unit leaves a loop from zero alone in an SCSS block', async () => {
  const scss = '@for $i from 0px through 1px {\n  .a { width: calc(100% - $i); }\n}\n';
  const reports = async (setting: unknown) => {
    const { results } = await stylelint.lint({
      code: `<style lang="scss">\n${scss}</style>\n`,
      codeFilename: 'a.vue',
      config: {
        customSyntax: postcssHtml({ scss: postcssScss }),
        rules: { 'length-zero-no-unit': setting },
      },
    });
    return results[0]!.warnings.length;
  };
  expect(await reports(true)).toBe(1);
  expect(await reports(recommended.rules['length-zero-no-unit'])).toBe(0);
});

it.each([
  'translate(0px, 1px)',
  'translateX(0px)',
  'translateY(0px)',
  'translateZ(0px)',
  'translate3d(1px, 0px, 1px)',
  'perspective(0px)',
  'blur(0px)',
  'drop-shadow(0px 1px 1px)',
  'linear-gradient(red 0px, blue)',
  'repeating-radial-gradient(red 0px, blue 1px)',
  'conic-gradient(red 0px, blue)',
  '-webkit-linear-gradient(top, red 0px, blue)',
  '-moz-radial-gradient(red 0px, blue)',
  '-webkit-gradient(linear, 0px 1px, 1px 1px, from(red))',
  'image-set(linear-gradient(red 0px, blue) 1x)',
  '-webkit-cross-fade(linear-gradient(red 0px, blue), red, 50%)',
  'light-dark(linear-gradient(red 0px, blue), none)',
  'circle(0px)',
  'ellipse(0px 1px)',
  'inset(0px)',
  'polygon(0px 1px, 1px 1px)',
  'rect(0px 1px 1px 1px)',
  'xywh(0px 1px 1px 1px)',
  'shape(from 0px 1px, line to 1px 1px)',
  'ray(45deg at 0px 1px)',
  'minmax(0px, 1fr)',
  'fit-content(0px)',
  'repeat(2, 0px)',
  'view(0px)',
  'anchor(top, 0px)',
  'anchor-size(width, 0px)',
  'attr(data-a px, 0px)',
  'env(safe-area-inset-top, 0px)',
  'var(--a, 0px)',
])('length-zero-no-unit still reads the arguments of a CSS function: %s', async (value) => {
  const rule = 'length-zero-no-unit';
  const code = `.a\n  top: ${value}\n`;
  for (const sass of [sass1, sass2]) expect(compile(sass, code).css).toContain('0px');
  expect(await lint(rule, code, { [rule]: recommended.rules[rule] })).toEqual([rule]);
});

describe('a rule that keeps its place in recommended', () => {
  it.each([
    ['length-zero-no-unit', '.a\n  top: 0px\n'],
    ['length-zero-no-unit', '=m\n  top: 0px\n'],
    ['length-zero-no-unit', '@function f($a)\n  @return $a\n.a\n  margin: 0px f(1px)\n'],
    ['length-zero-no-unit', '.a\n  font:\n    size: 0px\n'],
    ['length-zero-no-unit', '@supports (top: 0px)\n  .a\n    top: 1px\n'],
    ['length-zero-no-unit', '@container (width > 0px)\n  .a\n    top: 1px\n'],
    ['length-zero-no-unit', '@media (min-width: 0px)\n  .a\n    top: 1px\n'],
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
