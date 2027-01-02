import postcssHtml from 'postcss-html';
import { scss } from 'sass-parser';
import stylelint from 'stylelint';
import { describe, expect, it } from 'vitest';
import { compile, sass1, sass2 } from '../../__tests__/dart-sass.js';
import customSyntax from '../../syntax.js';

const RULE = 'sass/double-slash-comment-empty-line-before';

const html = postcssHtml({ sass: customSyntax });

const sassParserScss = {
  parse: (code: string, options) => scss.parse(code.toString(), options),
  stringify: scss.stringify.bind(scss),
} as stylelint.CustomSyntax;

const EXPECTED = `Expected empty line before comment (${RULE})`;
const REJECTED = `Unexpected empty line before comment (${RULE})`;

/**
 * Lints a stylesheet with the rule alone.
 *
 * @param setting - The setting of the rule
 * @param code - The stylesheet
 * @param syntax - The syntax that reads it
 * @returns The line, the column and the text of each report
 */
async function lint(
  setting: unknown,
  code: string,
  syntax: stylelint.CustomSyntax | 'postcss-scss' = customSyntax,
) {
  const { results } = await stylelint.lint({
    code,
    config: { plugins: ['./src/index.ts'], customSyntax: syntax, rules: { [RULE]: setting } },
  });
  const { warnings, invalidOptionWarnings, parseErrors } = results[0]!;
  expect([...invalidOptionWarnings, ...parseErrors]).toEqual([]);
  return warnings.map(({ line, column, text }) => `${line}:${column} ${text}`);
}

/**
 * Compiles a stylesheet.
 *
 * @param code - The stylesheet
 * @returns The CSS of both versions of Dart Sass
 */
function css(code: string) {
  return [sass1, sass2].map((sass) => {
    const result = compile(sass, code);
    expect(result.error).toBeUndefined();
    return result.css;
  });
}

/** A setting of the rule by the name that a test shows. */
const SETTINGS: Record<string, unknown> = {
  always: 'always',
  never: 'never',
  'always, first-nested': ['always', { except: ['first-nested'] }],
  'never, first-nested': ['never', { except: ['first-nested'] }],
  'always, except inside-block': ['always', { except: ['inside-block'] }],
  'never, except inside-block': ['never', { except: ['inside-block'] }],
  'never, both exceptions': ['never', { except: ['first-nested', 'inside-block'] }],
  'always, no command': ['always', { ignore: ['stylelint-commands'] }],
  'never, no command': ['never', { ignore: ['stylelint-commands'] }],
  'always, between-comments': ['always', { ignore: ['between-comments'] }],
  'never, between-comments': ['never', { ignore: ['between-comments'] }],
  'always, no block': ['always', { ignore: ['inside-block'] }],
};

/** A setting, a form, the code, the place of the report, and the code after the repair. */
type Fault = [setting: string, form: string, code: string, place: string, repaired: string];

describe(RULE, () => {
  // A repair that adds a line answers a missing one.
  it.each<Fault>([
    [
      'always',
      'a comment after a declaration',
      '.a\n  top: 0\n  // b\n  left: 0\n',
      '3:3',
      '.a\n  top: 0\n\n  // b\n  left: 0\n',
    ],
    [
      'always',
      'the first line of a block',
      '.a\n  // b\n  top: 0\n',
      '2:3',
      '.a\n\n  // b\n  top: 0\n',
    ],
    [
      'always',
      'a group of lines once',
      '.a\n  top: 0\n  // b\n  // c\n  // d\n',
      '3:3',
      '.a\n  top: 0\n\n  // b\n  // c\n  // d\n',
    ],
    [
      'always',
      'a comment with a deeper line',
      '.a\n  top: 0\n  // b\n\n    c: d\n',
      '3:3',
      '.a\n  top: 0\n\n  // b\n\n    c: d\n',
    ],
    ['always', 'a comment after a block comment', '/* a */\n// b\n', '2:1', '/* a */\n\n// b\n'],
    [
      'always',
      'a comment after a block comment with no end',
      '.a\n  /* b\n  // c\n  top: 0\n',
      '3:3',
      '.a\n  /* b\n\n  // c\n  top: 0\n',
    ],
    ['always', 'a comment of SassDoc', '$a: 1\n/// b\n$c: 1\n', '2:1', '$a: 1\n\n/// b\n$c: 1\n'],
    ['always', 'an empty comment', '$a: 1\n//\n', '2:1', '$a: 1\n\n//\n'],
    [
      'always',
      'a command',
      '$a: 1\n// stylelint-disable-next-line b\n$c: 1\n',
      '2:1',
      '$a: 1\n\n// stylelint-disable-next-line b\n$c: 1\n',
    ],
    [
      'always',
      'a comment deeper than a declaration',
      '.a\n  top: 0\n    // b\n  left: 0\n',
      '3:5',
      '.a\n  top: 0\n\n    // b\n  left: 0\n',
    ],
    [
      'always',
      'a comment after a deeper comment',
      '.a\n  top: 0\n\n  // c\n// d\n',
      '5:1',
      '.a\n  top: 0\n\n  // c\n\n// d\n',
    ],
    [
      'always',
      'a comment after @charset',
      '@charset "utf-8"\n// b\n',
      '2:1',
      '@charset "utf-8"\n\n// b\n',
    ],
    ['always', 'CRLF', '$a: 1\r\n// b\r\n', '2:1', '$a: 1\r\n\r\n// b\r\n'],
    [
      'always',
      'a comment after a comment beside code',
      '$a: 1 // b\n// c\n',
      '2:1',
      '$a: 1 // b\n\n// c\n',
    ],
    [
      'always',
      'the last line of a clause',
      '.a\n  @if true\n    top: 0\n    // b\n  @else\n    left: 0\n',
      '4:5',
      '.a\n  @if true\n    top: 0\n\n    // b\n  @else\n    left: 0\n',
    ],
    [
      'never',
      'an empty line',
      '.a\n  top: 0\n\n  // b\n  left: 0\n',
      '4:3',
      '.a\n  top: 0\n  // b\n  left: 0\n',
    ],
    ['never', 'two empty lines', '$a: 1\n\n\n// b\n', '4:1', '$a: 1\n// b\n'],
    ['never', 'a line of spaces', '$a: 1\n \t \n// b\n', '3:1', '$a: 1\n// b\n'],
    ['never', 'an empty line between two comments', '// a\n\n// b\n', '3:1', '// a\n// b\n'],
    [
      'never',
      'an empty line after a block comment with no end',
      '.a\n  /* b\n\n  // c\n  top: 0\n',
      '4:3',
      '.a\n  /* b\n  // c\n  top: 0\n',
    ],
    [
      'never',
      'an empty line above the first one',
      '.a\n\n  // b\n  top: 0\n',
      '3:3',
      '.a\n  // b\n  top: 0\n',
    ],
    [
      'never',
      'an empty line after a block',
      '.a\n  top: 0\n\n// b\n.c\n  top: 0\n',
      '4:1',
      '.a\n  top: 0\n// b\n.c\n  top: 0\n',
    ],
    ['never', 'CRLF', '$a: 1\r\n\r\n// b\r\n', '3:1', '$a: 1\r\n// b\r\n'],
    [
      'always, first-nested',
      'an empty line above the first one',
      '.a\n\n  // b\n  top: 0\n',
      '3:3',
      '.a\n  // b\n  top: 0\n',
    ],
    [
      'always, first-nested',
      'one that is not the first',
      '.a\n  top: 0\n  // b\n',
      '3:3',
      '.a\n  top: 0\n\n  // b\n',
    ],
    [
      'never, first-nested',
      'an empty line above the first one',
      '.a\n\n  // b\n  top: 0\n',
      '3:3',
      '.a\n  // b\n  top: 0\n',
    ],
    [
      'always, except inside-block',
      'an empty line in a block',
      '.a\n  top: 0\n\n  // b\n',
      '4:3',
      '.a\n  top: 0\n  // b\n',
    ],
    ['always, except inside-block', 'one of the root', '$a: 1\n// b\n', '2:1', '$a: 1\n\n// b\n'],
    [
      'never, except inside-block',
      'no empty line in a block',
      '.a\n  top: 0\n  // b\n',
      '3:3',
      '.a\n  top: 0\n\n  // b\n',
    ],
    [
      'never, both exceptions',
      'an empty line above the first one',
      '.a\n\n  // b\n  top: 0\n',
      '3:3',
      '.a\n  // b\n  top: 0\n',
    ],
    [
      'always, no command',
      'a comment above a command',
      '$a: 1\n// b\n// stylelint-disable-next-line c\n$c: 1\n',
      '2:1',
      '$a: 1\n\n// b\n// stylelint-disable-next-line c\n$c: 1\n',
    ],
    [
      'always, between-comments',
      'a comment after a comment beside code',
      '$a: 1 // b\n// c\n',
      '2:1',
      '$a: 1 // b\n\n// c\n',
    ],
  ])('%s reports %s', async (setting, _form, code, place, repaired) => {
    const message = repaired.length > code.length ? EXPECTED : REJECTED;
    expect(await lint(SETTINGS[setting], code)).toEqual([`${place} ${message}`]);
    expect(await lint(SETTINGS[setting], repaired)).toEqual([]);
    expect(css(repaired)).toEqual(css(code));
  });

  it.each<[setting: string, form: string, code: string]>([
    ['always', 'the first line of the file', '// a\n$b: 1\n'],
    ['always', 'the first line with text', '\n\n// a\n'],
    ['always', 'a byte order mark', '\uFEFF// a\n'],
    ['always', 'an empty line', '.a\n  top: 0\n\n  // b\n'],
    ['always', 'two empty lines', '$a: 1\n\n\n// b\n'],
    ['always', 'a line of spaces', '$a: 1\n  \n// b\n'],
    ['always', 'a form feed', '$a: 1\n\f// b\n'],
    ['always', 'a group of lines', '$a: 1\n\n// b\n// c\n'],
    ['always', 'a comment beside code', '.a // b\n  top: 0 // c\n  /* d */ // e\n'],
    ['always', 'a block comment', '$a: 1\n/* b */\n'],
    ['always', '// in a block comment', '$a: 1\n\n/* b\n   // c */\n'],
    [
      'always',
      '// in a value, a URL and a custom property',
      '.a\n  b: url(//c)\n  --d: 1 // e\n  f: "//g"\n',
    ],
    [
      'always',
      'a comment in a selector list and in a map',
      '.a,\n// b\n.c\n  top: 0\n$d: (\n  // e\n  f: 1)\n',
    ],
    ['never', 'no empty line', '.a\n  top: 0\n  // b\n'],
    ['never', 'the first line with text', '\n\n// a\n'],
    ['never', 'an empty line in a comment', '$a: 1\n// b\n\n  c\n'],
    ['never', 'a block comment', '$a: 1\n\n/* b */\n'],
    ['always, first-nested', 'the first one', '.a\n  // b\n  top: 0\n'],
    [
      'always, first-nested',
      'a comment deeper than a declaration',
      '.a\n  top: 0\n    // b\n  left: 0\n',
    ],
    ['never, first-nested', 'the first one', '.a\n  // b\n  top: 0\n'],
    ['always, except inside-block', 'none in a block', '.a\n  top: 0\n  // b\n'],
    [
      'never, except inside-block',
      'an empty line in a block',
      '.a\n\n  // a\n  top: 0\n\n  // b\n',
    ],
    ['never, both exceptions', 'both forms', '.a\n  // a\n  top: 0\n\n  // b\n'],
    ['always, no command', 'a command', '$a: 1\n// stylelint-disable-next-line b\n$c: 1\n'],
    ['never, no command', 'a command', '$a: 1\n\n// stylelint-disable-next-line b\n$c: 1\n'],
    ['always, between-comments', 'a comment after a block comment', '/* a */\n// b\n'],
    ['never, between-comments', 'two comments', '// a\n\n// b\n'],
    ['always, no block', 'a comment in a block', '.a\n  // a\n  top: 0\n  // b\n'],
  ])('%s accepts %s', async (setting, _form, code) => {
    expect(await lint(SETTINGS[setting], code)).toEqual([]);
    css(code);
  });

  it('reads an indented block of a page', async () => {
    const page = '<p>a</p>\n<style lang="sass">\n// a\n$b: 1\n// c\n\n// d\n</style>\n';
    expect(await lint('always', page, html)).toEqual([`5:1 ${EXPECTED}`]);
    expect(await lint('never', page, html)).toEqual([`7:1 ${REJECTED}`]);
  });

  it('leaves a command inside code of a page out', async () => {
    const code =
      '$a: 1 // stylelint-disable-line b\n$c: (d: 1,\n\n  // stylelint-disable-next-line b\n  e: 2)\n';
    const page = `<style lang="sass">\n${code}// f\n</style>\n`;
    expect(await lint('always', page, html)).toEqual([`7:1 ${EXPECTED}`]);
    expect(await lint('never', page, html)).toEqual([]);
  });

  it('reads a command with no space after the slashes', async () => {
    expect(await lint(SETTINGS['always, no command'], '$a: 1\n//stylelint-disable b\n')).toEqual(
      [],
    );
  });

  it('reads no first line of a block below @charset', async () => {
    const code = '@charset "utf-8"\n// a\n';
    expect(await lint(['always', { except: ['first-nested'] }], code)).toEqual([`2:1 ${EXPECTED}`]);
  });

  it('marks the comment', async () => {
    const { results } = await stylelint.lint({
      code: '.a\n  top: 0\n  // b c  \n\n  left: 0\n',
      config: { plugins: ['./src/index.ts'], customSyntax, rules: { [RULE]: 'always' } },
    });
    const places = results[0]!.warnings.map((warning) => [warning.column, warning.endColumn]);
    expect(places).toEqual([[3, 9]]);
  });

  it('leaves a node of another plugin out', async () => {
    // A node that a plugin adds has no place in the text.
    const syntax = {
      ...sassParserScss,
      parse: (code: string) => {
        const root = scss.parse(code.toString());
        root.walk((node) => {
          if (node.type !== 'rule') node.source = undefined;
        });
        return root;
      },
    } as unknown as stylelint.CustomSyntax;
    expect(await lint('always', '$a: 1;\n// b\n', syntax)).toEqual([]);
  });

  it.each<[string, stylelint.CustomSyntax | 'postcss-scss']>([
    ['sass-parser', sassParserScss],
    ['postcss-scss', 'postcss-scss'],
  ])('reads .scss through %s', async (_name, syntax) => {
    const places = async (setting: string, code: string) =>
      (await lint(SETTINGS[setting], code, syntax)).map((text) => text.split(' ')[0]);
    const code = '$a: 1; // b\n// c\n// d\n.a { // e\n  // f\n  top: 0;\n\n  // g\n}\n// h\n';
    expect(await places('always', code)).toEqual(['2:1', '5:3', '10:1']);
    expect(await places('never', code)).toEqual(['8:3']);
    expect(await places('always, first-nested', code)).toEqual(['2:1', '10:1']);
    expect(await places('always, between-comments', code)).toEqual(['2:1', '5:3', '10:1']);
    expect(await places('always, no block', code)).toEqual(['2:1', '10:1']);
  });

  it.each([true, ['always', { except: ['last-nested'] }]].map((setting) => [setting]))(
    'refuses the unknown setting %j',
    async (setting) => {
      const { results } = await stylelint.lint({
        code: '.a\n  top: 0\n\n  // b\n  $c: 1\n',
        config: { plugins: ['./src/index.ts'], customSyntax, rules: { [RULE]: setting } },
      });
      expect(results[0]!.warnings).toEqual([]);
      expect(results[0]!.invalidOptionWarnings).toHaveLength(1);
    },
  );
});
