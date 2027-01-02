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

const RULE = 'sass/double-slash-comment-whitespace-inside';
const TEXT = {
  always: `Expected a space after // (${RULE})`,
  never: `Unexpected space after // (${RULE})`,
};

/**
 * Lints a stylesheet with the rule alone.
 *
 * @param primary - The primary option
 * @param code - The stylesheet
 * @param syntax - The syntax that reads it
 * @returns The place of each report, and the text of any other report
 */
async function lint(
  primary: 'always' | 'never',
  code: string,
  syntax: stylelint.CustomSyntax = customSyntax,
) {
  const { results } = await stylelint.lint({
    code,
    config: {
      plugins: ['./src/index.ts'],
      customSyntax: syntax,
      rules: { [RULE]: primary },
    },
  });
  const [result] = results;
  expect(result!.invalidOptionWarnings).toEqual([]);
  return result!.warnings.map(({ line, column, endLine, endColumn, text }) => {
    const place = `${line}:${column}-${endLine}:${endColumn}`;
    return text === TEXT[primary] ? place : `${place} ${text}`;
  });
}

describe(RULE, () => {
  it.each([
    ['on its line', '//a\n.b\n  top: 0\n', ['1:3-1:4']],
    ['of a documentation tool', '///a\n.b\n  top: 0\n', ['1:4-1:5']],
    ['below another one', '// a\n//c\n//d\n.b\n  top: 0\n', ['2:3-2:4', '3:3-3:4']],
    ['in a block', '.b\n  //a\n  top: 0\n', ['2:5-2:6']],
    ['after a declaration', '.b\n  top: 0 //a\n', ['2:12-2:13']],
    ['after a selector', '.b //a\n  top: 0\n', ['1:6-1:7']],
    ['in a list of selectors', '.b, //a\n.c\n  top: 0\n', ['1:7-1:8']],
    ['in a map', '$m: (a: 1,\n  //a\n  b: 2)\n', ['2:5-2:6']],
    ['that divides a file', '//----\n.b\n  top: 0\n', ['1:3-1:4']],
    ['with a deeper line', '//a\n  c\n.b\n  top: 0\n', ['1:3-1:4']],
    [
      'in a file with CRLF',
      '//a\r\n//c\r\n.b\r\n  top: 0 //d\r\n',
      ['1:3-1:4', '2:3-2:4', '4:12-4:13'],
    ],
    [
      'in a file with a mark',
      '\uFEFF//a\n//c\n.b\n  top: 0 //d\n',
      ['1:3-1:4', '2:3-2:4', '4:12-4:13'],
    ],
    ['in a file with carriage returns', '//a\r//c\r.b\r  top: 0\r', ['1:3-1:4', '1:7-1:8']],
  ])('reports a comment %s, with "always"', async (_name, code, places) => {
    for (const version of [sass1, sass2]) expect(compile(version, code).error).toBeUndefined();
    expect(await lint('always', code)).toEqual(places);
  });

  it.each([
    ['one space', '// a\n.b // a\n  top: 0 // a\n', ['1:3-1:4', '2:6-2:7', '3:12-3:13']],
    ['spaces', '//   a\n.b\n  top: 0\n', ['1:3-1:4']],
    ['a tab', '//\ta\n.b\n  top: 0\n', ['1:3-1:4']],
    ['three slashes', '/// a\n.b\n  top: 0\n', ['1:4-1:5']],
    ['lines below each other', '// a\n//c\n// d\n.b\n  top: 0\n', ['1:3-1:4', '3:3-3:4']],
  ])('reports %s, with "never"', async (_name, code, places) => {
    for (const version of [sass1, sass2]) expect(compile(version, code).error).toBeUndefined();
    expect(await lint('never', code)).toEqual(places);
    expect(await lint('always', code.replace('//c', '// c'))).toEqual([]);
  });

  it('accepts a comment with no space, with "never"', async () => {
    expect(await lint('never', '//a\n///c\n.b //d\n  top: 0 //e\n')).toEqual([]);
  });

  it.each([
    ['a comment with no text', '//\n///\n// \n.b //\n  top: 0 ///\n'],
    ['a block comment', '/*a*/\n/* c */\n.b /*d*/\n  top: 0\n'],
    ['the deeper line of a comment', '//\n  a\n.b\n  top: 0\n'],
    ['two slashes in a string', '.b\n  content: "//a" + "// c"\n'],
    ['the address of @import', '@import https://a.b/c, http:// d\n'],
    ['two slashes in a url', '.b\n  background: url(//a.b)\n'],
    ['the value of a custom property', '.b\n  --c: 0 //a\n  --d: 0 // e\n'],
  ])('accepts %s', async (_name, code) => {
    for (const version of [sass1, sass2]) expect(compile(version, code).error).toBeUndefined();
    expect(await lint('always', code)).toEqual([]);
    expect(await lint('never', code)).toEqual([]);
  });

  it('obeys a disable comment', async () => {
    const code = `.b\n  //stylelint-disable-next-line ${RULE}\n  top: 0 //a\n  left: 0 //c\n`;
    expect(await lint('always', code)).toEqual(['2:5-2:6', '4:13-4:14']);
    expect(await lint('always', `//stylelint-disable ${RULE}\n//d\n`)).toEqual([]);
  });

  it('reports the same place in SCSS and in a style block', async () => {
    const scss = '//a\n.b, //c\n.d { top: 0; //e\n}\n';
    expect(await lint('always', scss, postcssScss)).toEqual(['1:3-1:4', '2:7-2:8', '3:16-3:17']);
    const code = '<a></a>\n<style lang="sass">//a\n//c\n.b\n  top: 0 //d\n</style>\n';
    expect(await lint('always', code, html)).toEqual(['2:22-2:23', '3:3-3:4', '5:12-5:13']);
  });

  it.each([[true], ['sometimes']])('rejects the option %j', async (option) => {
    const { results } = await stylelint.lint({
      code: '//a\n',
      config: { plugins: ['./src/index.ts'], customSyntax, rules: { [RULE]: option } },
    });
    expect(results[0]!.invalidOptionWarnings).toHaveLength(1);
    expect(results[0]!.warnings).toEqual([]);
  });
});
