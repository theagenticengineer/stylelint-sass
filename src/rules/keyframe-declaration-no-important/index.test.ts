import { createRequire } from 'node:module';
import type { Syntax } from 'postcss';
import stylelint from 'stylelint';
import { describe, expect, it } from 'vitest';
import { compile, sass1, sass2 } from '../../__tests__/dart-sass.js';
import recommended from '../../recommended.js';
import customSyntax from '../../syntax.js';

const RULE = 'sass/keyframe-declaration-no-important';

/** The parser that `stylelint-config-recommended-scss` depends on. */
const postcssScss = createRequire(createRequire(import.meta.url).resolve('stylelint-scss'))(
  'postcss-scss',
) as Syntax;

/**
 * Lists the reports as `line:column-endLine:endColumn text`.
 *
 * @param code - The text of the file
 * @param config - Settings to add
 * @returns One line per report
 */
async function reports(code: string, config: stylelint.Config = {}): Promise<string[]> {
  const { results } = await stylelint.lint({
    code,
    config: { customSyntax, plugins: ['./src/index.ts'], rules: { [RULE]: true }, ...config },
  });
  return results[0]!.warnings.map(
    ({ line, column, endLine, endColumn, text }) =>
      `${line}:${column}-${endLine}:${endColumn} ${text}`,
  );
}

const MESSAGE = `Unexpected !important in a keyframe (${RULE})`;

describe(RULE, () => {
  it.each([
    ['a declaration', '@keyframes a\n  from\n    top: 1px !important\n', '3:14-3:24'],
    ['a percentage', '@keyframes a\n  50%, to\n    top: 1px !important\n', '3:14-3:24'],
    ['no space', '@keyframes a\n  50%\n    top: 1px!important\n', '3:13-3:23'],
    ['a space after the mark', '@keyframes a\n  50%\n    top: 1px ! important\n', '3:14-3:25'],
    ['capitals', '@KEYFRAMES a\n  from\n    top: 1px !IMPORTANT\n', '3:14-3:24'],
    ['a vendor prefix', '@-webkit-keyframes a\n  50%\n    top: 1px !important\n', '3:14-3:24'],
    ['a custom property', '@keyframes a\n  50%\n    --b: 1px !important\n', '3:14-3:24'],
    [
      'a nested property',
      '@keyframes a\n  50%\n    font:\n      size: 1px !important\n',
      '4:17-4:27',
    ],
    ['an interpolated name', '@keyframes a\n  50%\n    #{"top"}: 1px !important\n', '3:19-3:29'],
    ['a branch', '@keyframes a\n  50%\n    @if true\n      top: 1px !important\n', '4:16-4:26'],
    [
      'a loop around the keyframes',
      '@keyframes a\n  @each $i in 0, 50\n    #{$i}%\n      top: 1px !important\n',
      '4:16-4:26',
    ],
    [
      'a variable of the keyframe',
      '@keyframes a\n  50%\n    $b: 1px !important\n    top: $b\n',
      '3:13-3:23',
    ],
    [
      'the content block of an include',
      '=m\n  @content\n@keyframes a\n  +m\n    50%\n      top: 1px !important\n',
      '6:16-6:26',
    ],
  ])('reports %s', async (_name, code, range) => {
    for (const sass of [sass1, sass2]) expect(compile(sass, code).css).toMatch(/!\s*important/i);
    expect(await reports(code)).toEqual([`${range} ${MESSAGE}`]);
  });

  it.each([
    ['a rule', '.a\n  top: 1px !important\n'],
    ['a variable of the file', '$a: 1px !important\n.b\n  top: $a\n'],
    ['a rule after the keyframes', '@keyframes a\n  50%\n    top: 1px\n.b\n  top: 0 !important\n'],
    ['a keyframe with no mark', '@keyframes a\n  50%\n    top: 1px\n'],
    ['!default', '@keyframes a\n  50%\n    $b: 1px !default\n    top: $b\n'],
    ['a string', '@keyframes a\n  50%\n    content: "!important"\n'],
    ['a comment', '@keyframes a\n  50%\n    top: 1px // !important\n'],
    ['an interpolated at-rule', '@#{"keyframes"} a\n  from\n    top: 1px !important\n'],
    ['if()', '@keyframes a\n  50%\n    top: if(sass(true): 1px !important)\n'],
    ['an at-rule with a longer name', '@keyframes-b a\n  .c\n    top: 1px !important\n'],
    ['an at-rule with a name before it', '@b-keyframes a\n  .c\n    top: 1px !important\n'],
    ['another at-rule', '@media print\n  .a\n    top: 1px !important\n'],
  ])('accepts %s', async (_name, code) => {
    for (const sass of [sass1, sass2]) expect(compile(sass, code).error).toBeUndefined();
    expect(await reports(code)).toEqual([]);
  });

  it('leaves a keyframe inside a mixin with no @keyframes around it', async () => {
    expect(await reports('=m\n  50%\n    top: 1px !important\n')).toEqual([]);
  });

  it('reports the places of the core rule in SCSS', async () => {
    const code = '@keyframes a {\n  50% { top: 1px !important; $b: 2px!important; }\n}\n';
    const core = { rules: { 'keyframe-declaration-no-important': true } };
    const places = (lines: string[]) => lines.map((line) => line.split(' ')[0]);
    const found = places(await reports(code, { customSyntax: postcssScss }));
    expect(found).toHaveLength(2);
    expect(found).toEqual(places(await reports(code, { customSyntax: postcssScss, ...core })));
  });

  it('is on in recommended, which has no other rule for the mark', async () => {
    const code = '@keyframes a\n  50%\n    top: 1px !important\n.b\n  top: 0 !important\n';
    const { rules } = recommended as unknown as stylelint.Config;
    expect(await reports(code, { rules })).toEqual([`3:14-3:24 ${MESSAGE}`]);
  });

  it('follows a disable comment', async () => {
    const code = `@keyframes a\n  50%\n    top: 1px !important // stylelint-disable-line ${RULE}\n`;
    expect(await reports(code)).toEqual([]);
  });

  it('refuses another option', async () => {
    const { results } = await stylelint.lint({
      code: '.a\n  top: 0\n',
      config: { customSyntax, plugins: ['./src/index.ts'], rules: { [RULE]: 'always' } },
    });
    expect(results[0]!.invalidOptionWarnings).toHaveLength(1);
  });
});
