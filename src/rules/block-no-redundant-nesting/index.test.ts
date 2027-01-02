import { createRequire } from 'node:module';
import postcssHtml from 'postcss-html';
import stylelint from 'stylelint';
import { describe, expect, it } from 'vitest';
import { compile, sass1, sass2 } from '../../__tests__/dart-sass.js';
import customSyntax from '../../syntax.js';

const postcssScss = createRequire(createRequire(import.meta.url).resolve('stylelint-scss'))(
  'postcss-scss',
) as stylelint.CustomSyntax;

const html = postcssHtml({ sass: customSyntax });

const RULE = 'sass/block-no-redundant-nesting';

/**
 * Lints a stylesheet with the rule alone.
 *
 * @param setting - The setting of the rule
 * @param code - The stylesheet
 * @param syntax - The syntax that reads it
 * @returns The place and the text of each report
 */
async function lint(setting: unknown, code: string, syntax: stylelint.CustomSyntax = customSyntax) {
  const { results } = await stylelint.lint({
    code,
    config: { plugins: ['./src/index.ts'], customSyntax: syntax, rules: { [RULE]: setting } },
  });
  const [result] = results;
  expect(result!.invalidOptionWarnings).toEqual([]);
  return result!.warnings.map(({ line, column, endLine, endColumn, text }) => {
    const place = `${line}:${column}-${endLine === line ? '' : `${endLine}:`}${endColumn}`;
    return `${place} ${text.replace(` (${RULE})`, '')}`;
  });
}

/**
 * Checks that both versions of Dart Sass compile a stylesheet.
 * @param code
 */
const expectValid = (code: string): void => {
  for (const sass of [sass1, sass2]) expect(compile(sass, code).error).toBeUndefined();
};

const TEXT = 'Unexpected nesting for a single child rule';
const text = (css: string): string => css.replace(/\s+/g, ' ');

describe(RULE, () => {
  // Each row: the code, the place of the child, and the same CSS in one selector.
  it.each([
    ['a descendant', '.a\n  .b\n    top: 0\n', '2:3-5', '.a .b\n  top: 0\n'],
    [
      'a child with a sign',
      '.a\n  > .b:hover\n    top: 0\n',
      '2:3-13',
      '.a > .b:hover\n  top: 0\n',
    ],
    ['a suffix', '.a\n  &-b\n    top: 0\n', '2:3-6', '.a-b\n  top: 0\n'],
    [
      'a pseudo-class',
      '.a .b\n  &:not(.c, .d)\n    top: 0\n',
      '2:3-16',
      '.a .b:not(.c, .d)\n  top: 0\n',
    ],
    ['a lone &', '.a\n  &\n    top: 0\n', '2:3-4', '.a\n  top: 0\n'],
    ['& at the end, at the top', '.a\n  .b &\n    top: 0\n', '2:3-7', '.b .a\n  top: 0\n'],
    ['two &, at the top', '.a\n  & + &\n    top: 0\n', '2:3-8', '.a + .a\n  top: 0\n'],
    [
      '& in an argument, at the top',
      '.a\n  .b:not(&)\n    top: 0\n',
      '2:3-12',
      '.b:not(.a)\n  top: 0\n',
    ],
    [
      'a // comment above the child',
      '.a // c\n  // d\n  .b\n    top: 0\n',
      '3:3-5',
      '// d\n.a .b\n  top: 0\n',
    ],
    [
      'a placeholder',
      '%a\n  &:hover\n    top: 0\n.b\n  @extend %a\n',
      '2:3-10',
      '%a:hover\n  top: 0\n.b\n  @extend %a\n',
    ],
    [
      'an interpolated name',
      '$i: 1\n.a-#{$i}\n  &-#{$i}\n    top: 0\n',
      '3:3-10',
      '$i: 1\n.a-#{$i}-#{$i}\n  top: 0\n',
    ],
    [
      '@media around the two',
      '@media print\n  .a\n    .b\n      top: 0\n',
      '3:5-7',
      '@media print\n  .a .b\n    top: 0\n',
    ],
    [
      '@at-root around the two',
      '.c\n  top: 0\n  @at-root .a\n    .b\n      top: 0\n',
      '4:5-7',
      '.c\n  top: 0\n  @at-root .a .b\n    top: 0\n',
    ],
    [
      'a mixin around the two',
      '=m\n  .a\n    &:hover\n      top: 0\n.b\n  +m\n',
      '3:5-12',
      '=m\n  .a:hover\n    top: 0\n.b\n  +m\n',
    ],
    [
      'a parent with &',
      '.c\n  top: 0\n  .d &\n    .a\n      top: 0\n',
      '4:5-7',
      '.c\n  top: 0\n  .d & .a\n    top: 0\n',
    ],
    ['CRLF and a mark', '\uFEFF.a\r\n  .b\r\n    top: 0\r\n', '2:3-5', '.a .b\n  top: 0\n'],
  ])('reports %s', async (_name, code, place, merged) => {
    expect(await lint(true, code)).toEqual([`${place} ${TEXT}`]);
    expect(await lint(true, merged)).toEqual([]);
    for (const sass of [sass1, sass2]) {
      const { css, error } = compile(sass, code);
      expect(error).toBeUndefined();
      expect(text(compile(sass, merged).css)).toBe(text(css));
    }
  });

  it('reports each step of a chain', async () => {
    const code = '.a\n  &-b\n    &-c\n      top: 0\n';
    expect(await lint(true, code)).toEqual([`2:3-6 ${TEXT}`, `3:5-8 ${TEXT}`]);
  });

  it.each([
    ['a declaration beside the child', '.a\n  left: 0\n  .b\n    top: 0\n'],
    ['two children', '.a\n  .b\n    top: 0\n  .c\n    top: 0\n'],
    ['a variable beside the child', '.a\n  $c: 0\n  .b\n    top: $c\n'],
    ['a block comment, which Sass writes to the CSS', '.a\n  /* c */\n  .b\n    top: 0\n'],
    ['a list in the parent', '.a, .c\n  .b\n    top: 0\n'],
    ['a list in the child', '.a\n  .b, .c\n    top: 0\n'],
    ['@media between the two', '.a\n  @media print\n    .b\n      top: 0\n'],
    ['@at-root between the two', '.a\n  @at-root .b\n    top: 0\n'],
    ['an interpolation with a list in the parent', '$l: ".a, .c"\n#{$l}\n  .b\n    top: 0\n'],
    ['an interpolation with a list in the child', '$l: ".a, .c"\n.b\n  #{$l}\n    top: 0\n'],
    ['#{&}', '.a\n  c#{&}\n    top: 0\n'],
    ['& past the start, two levels deep', '.c\n  top: 0\n  .a\n    .b &\n      top: 0\n'],
    ['& in an argument, two levels deep', '.c\n  top: 0\n  .a\n    :not(&)\n      top: 0\n'],
    [
      '& at the start and in an argument, in a mixin',
      '=m\n  .a\n    &:not(.b &)\n      top: 0\n.c\n  +m\n',
    ],
    [
      'a keyframe in a control at-rule',
      '.a\n  top: 0\n  @keyframes b\n    @if true\n      from\n        top: 0\n',
    ],
    ['two &, two levels deep', '.c\n  top: 0\n  .a\n    & + &\n      top: 0\n'],
    ['& past the start, in a mixin', '=m\n  .a\n    .b &\n      top: 0\n.c\n  +m\n'],
    [
      '& past the start, in the content of a mixin',
      '=m\n  .c\n    @content\n+m\n  .a\n    .b &\n      top: 0\n',
    ],
    [
      '& in the parent and past the start of the child',
      '.d\n  top: 0\n@at-root .e\n  &.a\n    .b &\n      top: 0\n  top: 0\n',
    ],
    [
      '& in an argument, below a selector that starts with a sign',
      '> .a\n  :is(&, .b)\n    top: 0\n',
    ],
    ['a nested property', '.a\n  font:\n    size: 1px\n'],
    ['an empty rule', '.a\n.b\n  top: 0\n'],
    ['a keyframe', '@keyframes a\n  from\n    top: 0\n'],
  ])('accepts %s', async (_name, code) => {
    expectValid(code);
    expect(await lint(true, code)).toEqual([]);
  });

  it('accepts a child that the merged form moves', () => {
    for (const sass of [sass1, sass2]) {
      expect(text(compile(sass, '.c\n  .a\n    .b &\n      top: 0\n').css)).toMatch(
        /^\.b \.c \.a /,
      );
      expect(text(compile(sass, '.c\n  .b .a\n    top: 0\n').css)).toMatch(/^\.c \.b \.a /);
    }
  });

  it('reads .scss and a style block', async () => {
    expect(
      await lint(true, '.a { .b { top: 0 } }\n.c { font: { size: 1px } }', postcssScss),
    ).toEqual([`1:6-8 ${TEXT}`]);
    const block = '<p></p>\n<style lang="sass">\n.a\n  .b\n    top: 0\n</style>\n';
    expect(await lint(true, block, html)).toEqual([`4:3-5 ${TEXT}`]);
  });

  it('refuses another option', async () => {
    const { results } = await stylelint.lint({
      code: '.a\n  .b\n    top: 0\n',
      config: { plugins: ['./src/index.ts'], customSyntax, rules: { [RULE]: 'always' } },
    });
    expect(results[0]!.warnings).toEqual([]);
    expect(results[0]!.invalidOptionWarnings).toHaveLength(1);
  });
});
