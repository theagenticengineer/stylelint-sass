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

const RULE = 'sass/comment-no-loud';
const TEXT = { true: `Expected // for comments instead of /* (${RULE})` };
const IGNORE = { ignore: ['preserved-comments'] };

/**
 * Lints a stylesheet with the rule alone.
 *
 * @param primary - The primary option
 * @param code - The stylesheet
 * @param options - The secondary options
 * @param syntax - The syntax that reads it
 * @returns The place of each report, and the text of any other report
 */
async function lint(
  primary: true,
  code: string,
  options: object = {},
  syntax: stylelint.CustomSyntax = customSyntax,
) {
  const { results } = await stylelint.lint({
    code,
    config: {
      plugins: ['./src/index.ts'],
      customSyntax: syntax,
      rules: { [RULE]: [primary, options] },
    },
  });
  const [result] = results;
  expect(result!.invalidOptionWarnings).toEqual([]);
  return result!.warnings.map(({ line, column, endLine, endColumn, text }) => {
    const place = `${line}:${column}-${endLine}:${endColumn}`;
    return text === TEXT[`${primary}`] ? place : `${place} ${text}`;
  });
}

describe(RULE, () => {
  it.each([
    ['a comment on its line', '/* a */\n.b\n  top: 0\n', ['1:1-1:8']],
    ['a comment in a block', '.b\n  /* a */\n  top: 0\n', ['2:3-2:10']],
    ['a comment over two lines', '.b\n  /* a\n   * c */\n  top: 0\n', ['2:3-3:10']],
    ['a comment with no end', '/* a\n.b\n  top: 0\n', ['1:1-1:5']],
    ['an empty comment', '/**/\n.b\n  top: 0\n', ['1:1-1:5']],
    ['a comment of a documentation tool', '/** a */\n.b\n  top: 0\n', ['1:1-1:9']],
    ['a licence comment', '/*! a */\n.b\n  top: 0\n', ['1:1-1:9']],
    ['a comment after a declaration', '.b\n  top: 0 /* a */\n', ['2:10-2:17']],
    ['a comment after a selector', '.b /* a */\n  top: 0\n', ['1:4-1:11']],
    ['a comment in a list of selectors', '.b, /* a */\n.c\n  top: 0\n', ['1:5-1:12']],
    ['a comment inside a value', '.b\n  top: max(1px, /* a */ 2px)\n', ['2:17-2:24']],
    ['a comment in a map', '$m: (a: 1, /* a */\n  b: 2)\n', ['1:12-1:19']],
    ['a comment after an include', '=m\n  top: 0\n.b\n  +m /* a */\n', ['4:6-4:13']],
    ['two comments', '.b /* a */\n  top: 0 /* c */\n', ['1:4-1:11', '2:10-2:17']],
    [
      'a disable comment of another rule',
      '/* stylelint-disable a */\n.b\n  top: 0\n',
      ['1:1-1:26'],
    ],
    [
      'a comment in the arguments of a function',
      '.b\n  top: my-url(1, /* a */ 2)\n',
      ['2:18-2:25'],
    ],
    ['a comment in a function outside ASCII', '.b\n  top: éurl(1 /* a */)\n', ['2:15-2:22']],
    [
      'a comment after a space and the text of a url',
      '.b\n  src: url( "c" /* a */)\n',
      ['2:17-2:24'],
    ],
    ['a comment after the text of a url', '.b\n  src: url("c" /* a */)\n', ['2:16-2:23']],
    ['a comment in a function in parts', '.b\n  top: #{"a"}url(1 /* a */)\n', ['2:20-2:27']],
    [
      'a comment in a header that Sass keeps',
      '@layer a /* b */\n  .c\n    top: 0\n',
      ['1:10-1:17'],
    ],
    ['a comment before the name of a file', '@import /* a */ color\n', ['1:9-1:16']],
    ['a comment in an interpolation', '.b\n  --c: #{1 /* a */}\n', ['2:12-2:19']],
    ['an interpolation after a URL', '.b\n  --c: http://d/#{1 /* a */}\n', ['2:21-2:28']],
    ['a comment below a comment with a quote', "// it's\n.b /* a */\n  top: 0\n", ['2:4-2:11']],
    ['a file with CRLF', '/* a */\r\n.b /* c */\r\n  top: 0\r\n', ['1:1-1:8', '2:4-2:11']],
    ['a file with a mark', '\uFEFF/* a */\n.b /* c */\n  top: 0\n', ['1:1-1:8', '2:4-2:11']],
  ])('reports %s', async (_name, code, places) => {
    for (const version of [sass1, sass2]) expect(compile(version, code).error).toBeUndefined();
    expect(await lint(true, code)).toEqual(places);
  });

  it.each([
    ['a silent comment', '// a\n.b // c\n  top: 0 // d\n'],
    ['a mark in a silent comment', '// /* a */\n.b // /* c */\n  top: 0\n'],
    ['a mark in a string', '.b\n  content: "/* a */"\n'],
    ['a mark in a url', '.b\n  background: url(a/*b*/c)\n'],
    ['a mark in the address of @import', '@import https://a.b/*c*/d\n'],
    ['the value of a custom property', '.b\n  --c: 0 /* a */\n'],
    ['the name of a custom property in parts', '.b\n  --#{"c"}: 0 /* a */\n'],
    ['the result of a function of CSS', '@function --f()\n  result: 0 /* a */\n'],
  ])('accepts %s', async (_name, code) => {
    for (const version of [sass1, sass2]) expect(compile(version, code).error).toBeUndefined();
    expect(await lint(true, code)).toEqual([]);
  });

  it('reports a licence comment inside a header that Sass keeps, with the option', async () => {
    const code = '@layer a /*! b */\n  .c\n    top: 0\n';
    for (const version of [sass1, sass2]) expect(compile(version, code).css).toContain('/*! b */');
    expect(await lint(true, code, IGNORE)).toEqual(['1:10-1:18']);
  });

  it('accepts a silent comment, with the option', async () => {
    expect(await lint(true, '// a\n.b // c\n  top: 0\n', IGNORE)).toEqual([]);
  });

  it('accepts a licence comment that Sass keeps, with the option', async () => {
    const code = '/*! a */\n.b\n  /*! c */\n  top: 0 /*! d */\n/* e! */\n/* ! f */\n/** g */\n';
    for (const version of [sass1, sass2]) {
      const { css } = compile(version, code);
      expect(css).toContain('/*! c */');
      expect(css).not.toContain('d */');
    }
    const other = ['4:10-4:18', '5:1-5:9', '6:1-6:10', '7:1-7:9'];
    expect(await lint(true, code, IGNORE)).toEqual(other);
    expect(await lint(true, code, { ignore: 'preserved-comments' })).toEqual(other);
    expect(await lint(true, code)).toEqual(['1:1-1:9', '3:3-3:11', ...other]);
  });

  it('obeys a disable comment', async () => {
    const code = `// stylelint-disable-next-line ${RULE}\n/* a */\n.b\n  top: 0 /* c */\n`;
    expect(await lint(true, code)).toEqual(['4:10-4:17']);
  });

  it('reports the same place in SCSS and in a style block', async () => {
    const scss = '/* a */\n.b { top: 0; /* c */ }\n.d { top: max(1px, /* e */ 2px); } // f\n';
    expect(await lint(true, scss, {}, postcssScss)).toEqual(['1:1-1:8', '2:14-2:21', '3:20-3:27']);
    const code = '<a></a>\n<style lang="sass">/* a */\n.b /* c */\n  top: 0\n</style>\n';
    expect(await lint(true, code, {}, html)).toEqual(['2:20-2:27', '3:4-3:11']);
  });

  it('rejects a wrong option', async () => {
    const { results } = await stylelint.lint({
      code: '/* a */\n',
      config: {
        plugins: ['./src/index.ts'],
        customSyntax,
        rules: { [RULE]: [true, { ignore: ['license'] }] },
      },
    });
    expect(results[0]!.invalidOptionWarnings).toHaveLength(1);
    expect(results[0]!.warnings).toEqual([]);
  });
});
