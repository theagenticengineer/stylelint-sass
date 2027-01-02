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

const RULE = 'sass/selector-class-pattern';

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

const KEBAB = '/^-?[a-z][a-z0-9]*(-[a-z0-9]+)*$/';
const RESOLVE = [true, { resolveNestedSelectors: true }];
const bad = (place: string, selector: string): string =>
  `${place} Expected "${selector}" to match pattern "${KEBAB}"`;

describe(RULE, () => {
  it.each([
    ['in camel case', '.siteNav\n  top: 0\n', [bad('1:1-9', '.siteNav')]],
    ['after a type', 'a.b_c > d.E\n  top: 0\n', [bad('1:2-6', '.b_c'), bad('1:10-12', '.E')]],
    ['after a class', '.a.B:hover\n  top: 0\n', [bad('1:3-5', '.B')]],
    [
      'in an argument',
      '.a:not(.B, .c .D)\n  top: 0\n',
      [bad('1:8-10', '.B'), bad('1:15-17', '.D')],
    ],
    [
      'in :is() and :global()',
      ':is(.B):global(.C)\n  top: 0\n',
      [bad('1:5-7', '.B'), bad('1:16-18', '.C')],
    ],
    ['in a list', '.a,\n.B, // .C\n.D\n  top: 0\n', [bad('2:1-3', '.B'), bad('3:1-3', '.D')]],
    ['after a comment', '.a /* .C */ .B\n  top: 0\n', [bad('1:13-15', '.B')]],
    ['in @media', '@media print\n  .B\n    top: 0\n', [bad('2:3-5', '.B')]],
    ['in @at-root', '.a\n  @at-root .B\n    top: 0\n', [bad('2:12-14', '.B')]],
    ['in a mixin', '=m\n  .B\n    top: 0\n', [bad('2:3-5', '.B')]],
    ['after &', '.a\n  &.B\n    top: 0\n', [bad('2:4-6', '.B')]],
    ['after a placeholder', '%a.B\n  top: 0\n', [bad('1:3-5', '.B')]],
    ['beside an interpolation', '$i: a\n.B.b-#{$i}\n  top: 0\n', [bad('2:1-3', '.B')]],
    ['after #{&}', '.a\n  @at-root b#{&} .B\n    top: 0\n', [bad('2:18-20', '.B')]],
    ['after an attribute', '[a=".c]"].B\n  top: 0\n', [bad('1:10-12', '.B')]],
    ['with an escape that a tab ends', '.\\61\tB\n  top: 0\n', [bad('1:1-7', '.\\61\tB')]],
    ['with an escape that a line break ends', '.\\61\nB\n  top: 0\n', [bad('1:1-2:2', '.\\61\nB')]],
    ['with an escape that a form feed ends', '.\\61\fB\n  top: 0\n', [bad('1:1-7', '.\\61\fB')]],
    ['with an escape', '.a\\:b\n  top: 0\n', [bad('1:1-6', '.a\\:b')]],
    [
      'with an escape of two digits',
      '.a\\62\\43 d .e\n  top: 0\n',
      [bad('1:1-11', '.a\\62\\43 d')],
    ],
    ['with a letter outside ASCII', '.é\n  top: 0\n', [bad('1:1-3', '.é')]],
    ['in a file with CRLF', '.a,\r\n.B\r\n  top: 0\r\n', [bad('2:1-3', '.B')]],
    ['in a file with a mark', '\uFEFF.B\n  top: 0\n', [bad('1:1-3', '.B')]],
  ])('reports a class %s', async (_name, code, expected) => {
    expectValid(code);
    expect(await lint(true, code)).toEqual(expected);
  });

  it.each([
    ['kebab-case', '.a, .site-nav, .-b, .col-2\n  top: 0\n'],
    ['an escape of a letter', '.\\61 b\n  top: 0\n'],
    ['another kind of selector', '#B C %D [E] ::F\n  top: 0\n'],
    ['a dot in an attribute', '[a="b.C"][d=\'.E\']\n  top: 0\n'],
    ['an interpolated name', '$i: a\n.B-#{$i}, .#{$i}C, #{$i}-D\n  top: 0\n'],
    ['the percentage of a keyframe', '@keyframes a\n  12.5%\n    top: 0\n'],
    [
      'a percentage in the content of a mixin',
      '=k\n  @keyframes a\n    @content\n+k\n  12.5E1%\n    top: 0\n',
    ],
    ['a suffix', '.a\n  &__B\n    top: 0\n'],
    ['a time with a fraction', '@keyframes a\n  from, 12.5%\n    top: 0\n'],
    ['a class in @extend', '.a\n  @extend .B !optional\n'],
    ['a class in a comment', '.a // .B\n  /* .C */\n  top: 0\n'],
  ])('accepts %s', async (_name, code) => {
    expectValid(code);
    expect(await lint(true, code)).toEqual([]);
  });

  describe('with resolveNestedSelectors', () => {
    it.each([
      ['a suffix', '.a\n  &__b\n    top: 0\n', [bad('2:3-7', '.a__b')]],
      ['a suffix of a suffix', '.a\n  &-b\n    &_c\n      top: 0\n', [bad('3:5-8', '.a-b_c')]],
      ['a suffix below a lone &', '.a\n  &\n    &B\n      top: 0\n', [bad('3:5-7', '.aB')]],
      [
        'a suffix of each class of a list',
        '.a, b .c,\n.a\n  &_d\n    top: 0\n',
        [bad('3:3-6', '.a_d'), bad('3:3-6', '.c_d')],
      ],
      [
        'a suffix of the last class',
        '.a.b > .c:is(.d).e\n  &_f\n    top: 0\n',
        [bad('2:3-6', '.e_f')],
      ],
      ['a suffix in @media', '.a\n  @media print\n    &_b\n      top: 0\n', [bad('3:5-8', '.a_b')]],
      ['a suffix in @at-root', '.a\n  @at-root &_b\n    top: 0\n', [bad('2:12-15', '.a_b')]],
      ['a suffix past the start', '.a\n  .b &_c:hover\n    top: 0\n', [bad('2:6-9', '.a_c')]],
      ['a suffix in an argument', '.a\n  &:not(&_b)\n    top: 0\n', [bad('2:9-12', '.a_b')]],
      [
        'a suffix below a nested class',
        '.a\n  .b\n    &-C\n      top: 0\n',
        [bad('3:5-8', '.b-C')],
      ],
      [
        'a suffix of a list with a gap',
        '.a,, .b\n  &-C\n    top: 0\n',
        [bad('2:3-6', '.a-C'), bad('2:3-6', '.b-C')],
      ],
      ['a class of a nested rule', '.a\n  &.B\n    top: 0\n', [bad('2:4-6', '.B')]],
      [
        'an escape',
        '.a\\:b\n  &-c\n    top: 0\n',
        [bad('1:1-6', '.a\\:b'), bad('2:3-6', '.a\\:b-c')],
      ],
      ['a list with a pseudo-class', '.a:hover, .b\n  .c &, & .d\n    top: 0\n', []],
    ])('reads %s', async (_name, code, expected) => {
      expectValid(code);
      expect(await lint(RESOLVE, code)).toEqual(expected);
    });

    it.each([
      ['a name that fits', '.a\n  &-b\n    top: 0\n'],
      ['a suffix of another kind of selector', '#a, b, %c, [d] e\n  &_f\n    top: 0\n'],
      ['an interpolated suffix', '$i: a\n.a\n  &_#{$i}\n    top: 0\n'],
      ['a suffix of an interpolated name', '$i: a\n.a-#{$i}, .#{$i}\n  &_b\n    top: 0\n'],
      ['a suffix in a mixin', '=m\n  &_b\n    top: 0\n.a\n  +m\n'],
      [
        'a suffix in the content of a mixin',
        '=m\n  &-c\n    @content\n.a\n  +m\n    &_b\n      top: 0\n',
      ],
    ])('accepts %s', async (_name, code) => {
      expectValid(code);
      expect(await lint(RESOLVE, code)).toEqual([]);
    });

    it('stops at a list that multiplies', async () => {
      let code = '.a, .b\n';
      for (let depth = 1; depth < 40; depth++) code += `${'  '.repeat(depth)}&-c, &-d\n`;
      expect(
        await lint(['^x', { resolveNestedSelectors: true }], `${code}${' '.repeat(80)}top: 0\n`),
      )
        // 2 classes, and 2 suffixes on each of 2, 4, … 512 names.
        .toHaveLength(2 + 2 * (2 ** 10 - 2));
    });
  });

  it.each([
    [
      'a string',
      '^ui-',
      '.ui-a, .b\n  top: 0\n',
      ['1:8-10 Expected ".b" to match pattern "/^ui-/"'],
    ],
    ['slashes', '/^ui-/', '.b\n  top: 0\n', ['1:1-3 Expected ".b" to match pattern "/^ui-/"']],
    ['a RegExp', /^UI-/gi, '.ui-a .ui-b\n  top: 0\n', []],
  ])('takes a pattern as %s', async (_name, pattern, code, expected) => {
    expect(await lint([pattern], code)).toEqual(expected);
  });

  it('gives the class and the pattern to a message of the user', async () => {
    const message = (selector: string, pattern: RegExp) => `${selector} | ${pattern.source}`;
    expect(await lint(['^ui-', { message }], '.b\n  top: 0\n')).toEqual(['1:1-3 .b | ^ui-']);
  });

  it.each([
    ['(', {}],
    ['', {}],
    [false, {}],
    [true, { resolveNestedSelectors: 'yes' }],
  ])('refuses the options %j, %j', async (...setting) => {
    const { results } = await stylelint.lint({
      code: '.B\n  top: 0\n',
      config: { plugins: ['./src/index.ts'], customSyntax, rules: { [RULE]: setting } },
    });
    expect(results[0]!.warnings).toEqual([]);
    expect(results[0]!.invalidOptionWarnings).toHaveLength(1);
  });

  it('reads .scss and a style block', async () => {
    expect(await lint(RESOLVE, '.a { &__b { top: 0 } .C { top: 0 } }', postcssScss)).toEqual([
      bad('1:6-10', '.a__b'),
      bad('1:22-24', '.C'),
    ]);
    const block = '<p></p>\n<style lang="sass">\n.a\n  &__b\n    top: 0\n</style>\n';
    expect(await lint(RESOLVE, block, html)).toEqual([bad('4:3-7', '.a__b')]);
  });

  it('reads a suffix of up to 1,000 classes', async () => {
    const code = (count: number) => {
      const list = Array.from({ length: count }, (_, i) => `.a${i}`).join(', ');
      return `${list}\n  &_b\n    top: 0\n`;
    };
    expect(await lint(RESOLVE, code(1000))).toHaveLength(1000);
    expect(await lint(RESOLVE, code(1001))).toEqual([]);
  });

  it('reads long selectors in linear time', async () => {
    const code = [
      `.a${'\\61\\62'.repeat(20000)}`,
      '[a]'.repeat(20000),
      `${':not('.repeat(5000)}.b${')'.repeat(5000)}`,
    ]
      .map((selector) => `${selector} {}\n`)
      .join('');
    const start = performance.now();
    await lint('^', code, postcssScss);
    expect(performance.now() - start).toBeLessThan(3000);
  });
});
