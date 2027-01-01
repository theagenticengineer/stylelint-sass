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

const RULE = 'sass/double-slash-comment-inline';
const TEXT = {
  always: `Expected //-comment to be inline comment (${RULE})`,
  never: `Unexpected inline //-comment (${RULE})`,
};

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
  primary: 'always' | 'never',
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
    return text === TEXT[primary] ? place : `${place} ${text}`;
  });
}

describe(RULE, () => {
  it.each([
    ['after a declaration', '.b\n  top: 0 // a\n', ['2:10-2:14']],
    ['after a selector', '.b // a\n  top: 0\n', ['1:4-1:8']],
    ['with no space before it', '.b\n  top: 0;// a\n', ['2:10-2:14']],
    ['in a list of selectors', '.b, // a\n.c\n  top: 0\n', ['1:5-1:9']],
    ['in a map', '$m: (a: 1, // a\n  b: 2)\n', ['1:12-1:16']],
    ['after an include', '=m\n  top: 0\n.b\n  +m // a\n', ['4:6-4:10']],
    ['after @else', '.b\n  @if true\n    top: 0\n  @else // a\n    top: 1\n', ['4:9-4:13']],
    ['after a string', '.b\n  content: "//" // a\n', ['2:17-2:21']],
    ['after a url', '.b\n  background: url(//c.d) // a\n', ['2:26-2:30']],
    ['after a block comment', '.b /* c */ // a\n  top: 0\n', ['1:12-1:16']],
    ['with spaces at its end', '.b // a  \n  top: 0 // c\t\n', ['1:4-1:8', '2:10-2:14']],
    [
      'below url-prefix() and a comment on its line',
      '@-moz-document url-prefix(http://a)\n  // a\n  .b // c\n    top: 0\n',
      ['3:6-3:10'],
    ],
    ['with a tab before it', '.b\t// a\n\ttop: 0\n', ['1:4-1:8']],
    ['after the address of @import in quotes', '@import "http://a.b" // a\n', ['1:22-1:26']],
    ['after the name of a file in quotes', '@import color, "other" // a\n', ['1:24-1:28']],
    ['after the url of @import', '@import color, URL(//a.b) c // a\n', ['1:29-1:33']],
    [
      'after the conditions of @import',
      '@import "a.css" supports(a: b(c, d)) // a\n',
      ['1:38-1:42'],
    ],
    ['after two media queries of @import', '@import "a.css" screen, print // a\n', ['1:31-1:35']],
    [
      'after two media queries of a url of @import',
      '@import url(a) screen, print // a\n',
      ['1:30-1:34'],
    ],
    [
      'after a query in parentheses of @import',
      '@import "a.css" (min-width: 1px), print // a\n',
      ['1:41-1:45'],
    ],
    [
      'after supports() and two media queries of @import',
      '@import "a.css" supports(a: b) screen, print // a\n',
      ['1:46-1:50'],
    ],
    [
      'after a query with and() of @import',
      '@import "a.css" screen and(min-width: 1px), print // a\n',
      ['1:51-1:55'],
    ],
    [
      'after a query and a block comment of @import',
      '@import "a.css" screen /* b */ , print // a\n',
      ['1:40-1:44'],
    ],
    ['after a semicolon', '@import http://a.b; // a\n', ['1:21-1:25']],
    ['in the arguments of a function', '.b\n  top: my-url(1, // a\n    2)\n', ['2:18-2:22']],
    ['after the text of a url', '.b\n  src: url("c", // a\n    "d")\n', ['2:17-2:21']],
    [
      'in a function with a longer name',
      '@foo x-url-prefix(//a\n  )\n  .b\n    top: 0\n',
      ['1:19-1:22'],
    ],
    [
      'in the arguments of url-prefix()',
      '=url-prefix($a, $b)\n  top: $a\n.b\n  +url-prefix(1, // a\n    2)\n',
      ['4:18-4:22'],
    ],
    ['with no text', '.b //\n  top: 0\n', ['1:4-1:6']],
    ['below a comment with a quote', "// it's\n.b // a\n  top: 0\n", ['2:4-2:8']],
    ['below a deeper line with a quote', "// c\n   it's\n.b // a\n  top: 0\n", ['3:4-3:8']],
    ['in a file with CRLF', '.b // a\r\n  top: 0 // c\r\n', ['1:4-1:8', '2:10-2:14']],
    ['in a file with a mark', '\uFEFF.b // a\n  top: 0 // c\n', ['1:4-1:8', '2:10-2:14']],
  ])('reports a comment %s, with "never"', async (_name, code, places) => {
    for (const version of [sass1, sass2]) expect(compile(version, code).error).toBeUndefined();
    expect(await lint('never', code)).toEqual(places);
    expect((await lint('always', code)).filter((place) => places.includes(place))).toEqual([]);
  });

  it.each([
    ['on its line', '// a\n.b\n  top: 0\n', ['1:1-1:5']],
    ['in a block with tabs', '.b\n\t// a\n\ttop: 0\n', ['2:2-2:6']],
    ['above the name of a file in quotes', '// a\n@import color, "other"\n', ['1:1-1:5']],
    ['above the url of @import', '// a\n@import url(//a.b)\n', ['1:1-1:5']],
    ['above two media queries of @import', '// a\n@import "a.css" screen, print\n', ['1:1-1:5']],
    ['above a rule and @import', '// a\n.b\n  top: 0\n@import color\n', ['1:1-1:5']],
    ['in a block', '.b\n  // a\n  top: 0\n', ['2:3-2:7']],
    ['below another one', '// a\n// c\n.b\n  top: 0\n', ['1:1-1:5', '2:1-2:5']],
    ['with a deeper line', '// a\n   c\n.b\n  top: 0\n', ['1:1-1:5']],
    ['of a documentation tool', '/// a\n.b\n  top: 0\n', ['1:1-1:6']],
    ['on a line of a map', '$m: (a: 1,\n  // a\n  b: 2)\n', ['2:3-2:7']],
    ['on a line of a list of selectors', '.b,\n// a\n.c\n  top: 0\n', ['2:1-2:5']],
    ['in a file with CRLF', '// a\r\n// c\r\n.b\r\n  top: 0\r\n', ['1:1-1:5', '2:1-2:5']],
    ['in a file with a mark', '\uFEFF// a\n// c\n.b\n  top: 0\n', ['1:1-1:5', '2:1-2:5']],
  ])('reports a comment %s, with "always"', async (_name, code, places) => {
    for (const version of [sass1, sass2]) expect(compile(version, code).error).toBeUndefined();
    expect(await lint('always', code)).toEqual(places);
    expect(await lint('never', code)).toEqual([]);
  });

  it.each([
    ['a carriage return', '.b // a\r  // c\r  top: 0\r', ['1:4-1:8'], ['1:11-1:15']],
    ['a form feed', '.b // a\f  // c\f  top: 0\f', ['1:4-1:8'], ['1:11-1:15']],
  ])('reads %s as the end of a line', async (_name, code, inline, own) => {
    for (const version of [sass1, sass2]) expect(compile(version, code).css).toContain('top: 0');
    expect(await lint('never', code)).toEqual(inline);
    expect(await lint('always', code)).toEqual(own);
  });

  it.each([
    ['a block comment', '/* a */\n.b /* c */\n  top: 0\n'],
    ['two slashes in a string', '.b\n  content: "// a"\n'],
    ['two slashes in a url', '.b\n  background: url(http://a.b)\n'],
    ['two slashes in the url of @import', '@import url(//a.b/c.css)\n'],
    ['the address of @import', '@import https://a.b/c?d=e\n'],
    ['the address of @import with http', '@import http://a.b/c\n'],
    ['the address of @import with a tab', '@import\thttp://a.b/c\n'],
    ['the address of @import in a list', '@import color, http://a.b/"c, "other"\n'],
    ['the address of @import after a comment', '@import "other" /* a, b */, http://a.b\n'],
    ['the address of @import after conditions', '@import url(c) supports(a: b), http://a.b\n'],
    [
      'the address of @import after supports()',
      '@import "a.css" supports(a: b), http://a.b // c\n',
    ],
    [
      'the address of @import after a layer and supports()',
      '@import "a.css" layer supports(a: b), http://a.b\n',
    ],
    [
      'the address of @import after a layer and a function',
      '@import "a.css" layer f(a) , http://a.b\n',
    ],
    ['the address of @import in a file with CRLF', '@import http://a.b // c\r\n'],
    ['a comment that Sass reads as a part of an address', '@import http://a.b // c\n'],
    ['the address of @import in a rule', '.b\n  @import https://a.b/c.css\n'],
    [
      'two slashes in url-prefix() of @document',
      '@document url-prefix(http://a)\n  .b\n    top: 0\n',
    ],
    ['two slashes in url-prefix() of an unknown at-rule', '@foo url-prefix( http://a )\n'],
    ['two slashes in url-prefix()', '@-moz-document url-prefix(http://a)\n  .b\n    top: 0\n'],
    ['an at-rule in capitals', '@-MOZ-DOCUMENT url-prefix(http://a)\n  .b\n    top: 0\n'],
    ['the value of a custom property', '.b\n  --c: 0 // a\n'],
    ['the result of a function of CSS', '@function --f()\n  result: 0 // a\n'],
  ])('accepts %s', async (_name, code) => {
    for (const version of [sass1, sass2]) expect(compile(version, code).error).toBeUndefined();
    expect(await lint('never', code)).toEqual([]);
    expect(await lint('always', code)).toEqual([]);
  });

  it('reports a comment beside the text of a custom property and of url-prefix()', async () => {
    const code =
      '@-moz-document url-prefix(http://a) // a\n  .b\n    --c: 0 // c\n    top: 0 // d\n' +
      '    --e: 0 // f\n    left: 0 // g\n';
    for (const version of [sass1, sass2]) expect(compile(version, code).error).toBeUndefined();
    expect(await lint('never', code)).toEqual(['1:37-1:41', '4:12-4:16', '6:13-6:17']);
  });

  it.each([
    ['the unquoted name of a file', '// a\n// b\n@import "other", color\n'],
    ['the unquoted address of @import', '// a\n\n@import http://a.b\n'],
    ['@charset', '// a\n/* c */\n@charset "utf-8"\n.b\n  top: 0\n'],
  ])('accepts a comment above %s, which has no place for it', async (_name, code) => {
    const moved = code.replace(/^(?:\/.*\n|\n)+/, '').replace('\n', ' // a\n');
    const importer = {
      canonicalize: (url: string) => (/^\w+$/.test(url) ? new URL(url, 'test:/') : null),
      load: () => ({ contents: '', syntax: 'indented' as const }),
    };
    const read = (version: typeof sass1 | typeof sass2, source: string) => {
      const logger = { warn: () => undefined };
      return version.compileString(source, { syntax: 'indented', importers: [importer], logger })
        .css;
    };
    for (const version of [sass1, sass2]) {
      expect(read(version, code)).not.toContain('// a');
      expect(() => {
        if (read(version, moved).includes('// a')) throw new Error('The comment is text.');
      }).toThrow(/comment is text|Expected newline|find stylesheet/);
    }
    expect(await lint('always', code)).toEqual([]);
  });

  it('reports two slashes at the start of an @import, where Sass reads a comment', async () => {
    const code = '@import //a.b/c.css\n';
    for (const version of [sass1, sass2]) {
      const importer = { canonicalize: () => null, load: () => null };
      expect(() =>
        version.compileString(code, { syntax: 'indented', importers: [importer] }),
      ).toThrow(/find stylesheet/);
    }
    expect(await lint('never', code)).toEqual(['1:9-1:20']);
  });

  it.each(['\r\n', '\r', '\f'])('ends an unquoted name at the line break %j', async (end) => {
    const code = ['@import color // a', '@import "other" // c', ''].join(end);
    const column = end === '\r\n' ? '2:17-2:21' : '1:36-1:40';
    expect(await lint('never', code)).toEqual([column]);
  });

  it('reads the url-prefix() and the @import of SCSS', async () => {
    const code =
      '// a\n@import "b", // c\n  "d";\n// e\n@charset "utf-8";\n' +
      '@document url-prefix(http://a),\n  url-prefix(http://b)\n{ .c { top: 0 } }\n';
    expect(await lint('never', code, {}, postcssScss)).toEqual(['2:14-2:18']);
    expect(await lint('always', code, {}, postcssScss)).toEqual(['1:1-1:5', '4:1-4:5']);
  });

  it('accepts a command of Stylelint, with the option', async () => {
    const code =
      '// stylelint-disable a\n.b // stylelint-disable-line b\n  // c\n  top: 0 // see stylelint-d\n';
    expect(await lint('never', code)).toEqual(['2:4-2:31', '4:10-4:28']);
    expect(await lint('always', code)).toEqual(['1:1-1:23', '3:3-3:7']);
    for (const ignore of [['stylelint-commands'], 'stylelint-commands']) {
      expect(await lint('never', code, { ignore })).toEqual(['4:10-4:28']);
      expect(await lint('always', code, { ignore })).toEqual(['3:3-3:7']);
    }
  });

  it('reads the comments of a file that ends with an at-rule and no text after it', async () => {
    const scss = '// a\n.b { top: 0 // c\n}\n@import';
    expect(await lint('never', scss, {}, postcssScss)).toEqual(['2:13-2:17']);
  });

  it('reports the same place in SCSS and in a style block', async () => {
    const scss = '// a\n.b, // c\n.d { top: 0; // e\n}\n';
    expect(await lint('never', scss, {}, postcssScss)).toEqual(['2:5-2:9', '3:14-3:18']);
    expect(await lint('always', scss, {}, postcssScss)).toEqual(['1:1-1:5']);
    const code =
      '<a></a>\n<style lang="sass">// a\n.b // stylelint-disable-line c\n  top: 0 // d\n</style>\n';
    expect(await lint('always', code, {}, html)).toEqual(['2:20-2:24']);
    expect(await lint('never', code, {}, html)).toEqual(['3:4-3:31', '4:10-4:14']);
  });

  it.each([[[true]], [['sometimes']], [['never', { ignore: ['commands'] }]]])(
    'rejects the option %j',
    async (option) => {
      const { results } = await stylelint.lint({
        code: '.b // a\n  top: 0\n',
        config: { plugins: ['./src/index.ts'], customSyntax, rules: { [RULE]: option } },
      });
      expect(results[0]!.invalidOptionWarnings).toHaveLength(1);
      expect(results[0]!.warnings).toEqual([]);
    },
  );

  it('reads many comments above an import in a short time', async () => {
    const start = Date.now();
    expect(await lint('always', `${'/* a */\n// b\n'.repeat(4000)}@import color\n`)).toEqual([]);
    expect(Date.now() - start).toBeLessThan(4000);
  });

  it('reads the spaces of url-prefix() in a short time', async () => {
    const start = Date.now();
    const code = `@foo url-prefix(${' '.repeat(50_000)}1, 2)\n`;
    expect(await lint('never', code)).toEqual([]);
    expect(Date.now() - start).toBeLessThan(2000);
  });

  it('reads a long file in a short time', async () => {
    const rules = Array.from({ length: 8000 }, (_, i) => `// a\n.b${i}\n  // c\n  --d: 0 // e\n`);
    const start = Date.now();
    expect(await lint('never', `${rules.join('')}  top: 0 // f\n`)).toEqual(['32001:10-32001:14']);
    expect(Date.now() - start).toBeLessThan(4000);
  });
});
