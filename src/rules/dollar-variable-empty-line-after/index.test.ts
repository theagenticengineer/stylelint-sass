import postcssHtml from 'postcss-html';
import { scss } from 'sass-parser';
import stylelint from 'stylelint';
import { describe, expect, it } from 'vitest';
import { compile, sass1, sass2 } from '../../__tests__/dart-sass.js';
import customSyntax from '../../syntax.js';

const RULE = 'sass/dollar-variable-empty-line-after';

const html = postcssHtml({ sass: customSyntax });

const sassParserScss = {
  parse: (code: string, options) => scss.parse(code.toString(), options),
  stringify: scss.stringify.bind(scss),
} as stylelint.CustomSyntax;

const EXPECTED = `Expected an empty line after $-variable (${RULE})`;
const REJECTED = `Unexpected empty line after $-variable (${RULE})`;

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
  'always, last-nested': ['always', { except: ['last-nested'] }],
  'never, last-nested': ['never', { except: ['last-nested'] }],
  'always, before-comment': ['always', { except: ['before-comment'] }],
  'never, before-comment': ['never', { except: ['before-comment'] }],
  'always, before-dollar-variable': ['always', { except: ['before-dollar-variable'] }],
  'never, before-dollar-variable': ['never', { except: ['before-dollar-variable'] }],
  'always, no comment': ['always', { ignore: ['before-comment'] }],
  'never, no comment': ['never', { ignore: ['before-comment'] }],
  'always, no fix': ['always', { disableFix: true }],
  'always, single lines': ['always', { ignore: ['inside-single-line-block'] }],
};

/** A setting, a form, the code, the place of the report, and the code after the repair. */
type Fault = [setting: string, form: string, code: string, place: string, repaired: string];

describe(RULE, () => {
  // A repair that adds a line answers a missing one.
  it.each<Fault>([
    [
      'always',
      'a variable above a declaration',
      '.a\n  $b: 1\n  top: 0\n',
      '2:3',
      '.a\n  $b: 1\n\n  top: 0\n',
    ],
    ['always', 'a variable above a variable', '$a: 1\n$b: 1\n', '1:1', '$a: 1\n\n$b: 1\n'],
    ['always', 'a variable above a comment', '$a: 1\n// b\n', '1:1', '$a: 1\n\n// b\n'],
    [
      'always',
      'a variable above a rule',
      '$a: 1\n.b\n  top: 0\n',
      '1:1',
      '$a: 1\n\n.b\n  top: 0\n',
    ],
    [
      'always',
      'the last line of a block',
      '.a\n  $b: 1\n.c\n  top: 0\n',
      '2:3',
      '.a\n  $b: 1\n\n.c\n  top: 0\n',
    ],
    [
      'always',
      'the last line of two blocks',
      '.a\n  .b\n    $c: 1\n  top: 0\n',
      '3:5',
      '.a\n  .b\n    $c: 1\n\n  top: 0\n',
    ],
    [
      'always',
      'a map on several lines',
      '$a: (b: 1,\n\n  c: 2)\n.d\n  top: 0\n',
      '1:1',
      '$a: (b: 1,\n\n  c: 2)\n\n.d\n  top: 0\n',
    ],
    [
      'always',
      'a comment beside the variable',
      '$a: 1 // b\n.c\n  top: 0\n',
      '1:1',
      '$a: 1 // b\n\n.c\n  top: 0\n',
    ],
    [
      'always',
      'a block comment beside the variable',
      '$a: 1 /* b */\n.c\n  top: 0\n',
      '1:1',
      '$a: 1 /* b */\n\n.c\n  top: 0\n',
    ],
    ['always', 'a semicolon', '$a: 1;  \n.c\n  top: 0\n', '1:1', '$a: 1;  \n\n.c\n  top: 0\n'],
    [
      'always',
      'a variable of a module',
      '@use "a"\na.$a: 2\n.b\n  top: 0\n',
      '2:1',
      '@use "a"\na.$a: 2\n\n.b\n  top: 0\n',
    ],
    [
      'always',
      'a variable above @charset',
      '$a: 1\n@charset "utf-8"\n',
      '1:1',
      '$a: 1\n\n@charset "utf-8"\n',
    ],
    ['always', 'CRLF', '$a: 1\r\n.b\r\n  top: 0\r\n', '1:1', '$a: 1\r\n\r\n.b\r\n  top: 0\r\n'],
    ['always, no fix', 'a variable above a variable', '$a: 1\n$b: 1\n', '1:1', '$a: 1\n\n$b: 1\n'],
    ['never', 'an empty line', '.a\n  $b: 1\n\n  top: 0\n', '2:3', '.a\n  $b: 1\n  top: 0\n'],
    ['never', 'two empty lines', '$a: 1\n\n\n.b\n  top: 0\n', '1:1', '$a: 1\n.b\n  top: 0\n'],
    ['never', 'a line of spaces', '$a: 1\n \t \n.b\n  top: 0\n', '1:1', '$a: 1\n.b\n  top: 0\n'],
    [
      'never',
      'an empty line after a comment beside the variable',
      '$a: 1 // b\n\n$b: 1\n',
      '1:1',
      '$a: 1 // b\n$b: 1\n',
    ],
    ['never', 'an empty line above a comment', '$a: 1\n\n/* b */\n', '1:1', '$a: 1\n/* b */\n'],
    ['never', 'CRLF', '$a: 1\r\n\r\n$b: 1\r\n', '1:1', '$a: 1\r\n$b: 1\r\n'],
    [
      'always, last-nested',
      'one that is not the last',
      '.a\n  $b: 1\n  top: 0\n',
      '2:3',
      '.a\n  $b: 1\n\n  top: 0\n',
    ],
    [
      'always, last-nested',
      'one of the root',
      '$a: 1\n@charset "utf-8"\n',
      '1:1',
      '$a: 1\n\n@charset "utf-8"\n',
    ],
    [
      'never, last-nested',
      'no empty line after the last one',
      '.a\n  $b: 1\n.c\n  top: 0\n',
      '2:3',
      '.a\n  $b: 1\n\n.c\n  top: 0\n',
    ],
    [
      'always, before-comment',
      'an empty line above a comment',
      '$a: 1\n\n// b\n',
      '1:1',
      '$a: 1\n// b\n',
    ],
    [
      'always, before-comment',
      'a comment outside the block',
      '.a\n  $b: 1\n// c\n',
      '2:3',
      '.a\n  $b: 1\n\n// c\n',
    ],
    [
      'never, before-comment',
      'no empty line above a comment',
      '$a: 1\n// b\n',
      '1:1',
      '$a: 1\n\n// b\n',
    ],
    [
      'never, before-dollar-variable',
      'no empty line above another one',
      '$a: 1\n$b: 1\n',
      '1:1',
      '$a: 1\n\n$b: 1\n',
    ],
    [
      'always, before-dollar-variable',
      'one above a declaration',
      '.a\n  $b: 1\n  $c: 1\n  top: 0\n',
      '3:3',
      '.a\n  $b: 1\n  $c: 1\n\n  top: 0\n',
    ],
    ['always, no comment', 'one above a variable', '$a: 1\n$b: 1\n', '1:1', '$a: 1\n\n$b: 1\n'],
    [
      'always, single lines',
      'a block of the indented syntax',
      '.a\n  $b: 1\n  top: 0\n',
      '2:3',
      '.a\n  $b: 1\n\n  top: 0\n',
    ],
  ])('%s reports %s', async (setting, _form, code, place, repaired) => {
    const message = repaired.length > code.length ? EXPECTED : REJECTED;
    expect(await lint(SETTINGS[setting], code)).toEqual([`${place} ${message}`]);
    expect(await lint(SETTINGS[setting], repaired)).toEqual([]);
    expect(css(repaired)).toEqual(css(code));
  });

  it.each<[setting: string, form: string, code: string]>([
    ['always', 'the last line of the file', '$a: 1\n'],
    ['always', 'the last line with no line break', '.a\n  $b: 1'],
    ['always', 'the last line with text', '.a\n  $b: 1\n\n  \n'],
    ['always', 'an empty line', '.a\n  $b: 1\n\n  top: 0\n'],
    ['always', 'two empty lines', '$a: 1\n\n\n$b: 1\n'],
    ['always', 'a line of spaces', '$a: 1\n  \n$b: 1\n'],
    ['always', 'CRLF and mixed line breaks', '$a: 1\r\n\r\n$b: 1\n\r\n$c: 1\n'],
    ['always', 'a form feed', '$a: 1\n\f$b: 1\f\f$c: 1\n'],
    [
      'always',
      'an empty line after a comment beside the variable',
      '$a: 1 // b\n\n$b: 1 /* c */\n\n$c: 1\n',
    ],
    ['always', 'an empty line after the last line of a block', '.a\n  $b: 1\n\n.c\n  top: 0\n'],
    [
      'always',
      'the line above @else',
      '.a\n  @if true\n    $b: 1\n  @else if true\n    .c\n      $b: 1\n  @else\n    top: 0\n',
    ],
    ['always', 'a property', '.a\n  top: 0\n  left: 0\n'],
    ['never', 'no empty line', '.a\n  $b: 1\n  top: 0\n'],
    ['never', 'an empty line in a map', '$a: (b: 1,\n\n  c: 2)\n$d: 1\n'],
    ['never', 'an empty line between two blocks', '.a\n  $b: 1\n\n.c\n  top: 0\n'],
    ['never', 'the last line with text', '$a: 1\n\n\n'],
    ['never', 'an empty line above @else', '.a\n  @if true\n    $b: 1\n\n  @else\n    top: 0\n'],
    [
      'always, last-nested',
      'both forms after the last one',
      '.a\n  $b: 1\n.c\n  $d: 1\n\n.e\n  top: 0\n',
    ],
    ['never, last-nested', 'an empty line after the last one', '.a\n  $b: 1\n\n.c\n  top: 0\n'],
    [
      'never, last-nested',
      'the line above @else',
      '.a\n  @if true\n    $b: 1\n  @else\n    top: 0\n',
    ],
    ['always, before-comment', 'one above a comment', '$a: 1\n// b\n'],
    ['never, before-comment', 'an empty line above a comment', '$a: 1\n\n// b\n'],
    ['always, before-dollar-variable', 'both forms above another one', '$a: 1\n$b: 1\n\n$c: 1\n'],
    ['never, before-dollar-variable', 'an empty line above another one', '$a: 1\n\n$b: 1\n'],
    ['always, no comment', 'both forms above a comment', '$a: 1\n// b\n$b: 1\n\n/* c */\n'],
    ['never, no comment', 'both forms above a comment', '$a: 1\n// b\n$b: 1\n\n/* c */\n'],
  ])('%s accepts %s', async (setting, _form, code) => {
    expect(await lint(SETTINGS[setting], code)).toEqual([]);
    css(code);
  });

  it('reads an indented block of a page', async () => {
    const page = '<p>a</p>\n<style lang="sass">\n$a: 1\n$b: 1\n\n$c: 1\n</style>\n';
    expect(await lint('always', page, html)).toEqual([`3:1 ${EXPECTED}`]);
    expect(await lint('never', page, html)).toEqual([`4:1 ${REJECTED}`]);
  });

  it('reads past a command beside code in an indented block of a page', async () => {
    const page = (code: string) => `<style lang="sass">\n${code}</style>\n`;
    const code =
      '$a: 1 // stylelint-disable-line b\n$c: 1\n.d\n  $e: 1 // stylelint-disable-line b\n\n  top: 0\n';
    for (const [setting, places] of [
      ['always, before-dollar-variable', ['3:1']],
      ['never, before-dollar-variable', ['2:1', '5:3']],
      ['always, before-comment', ['2:1', '3:1']],
      ['never, no comment', ['5:3']],
    ] as const) {
      const reports = await lint(SETTINGS[setting], page(code), html);
      expect(reports.map((text) => text.split(' ')[0])).toEqual(places);
    }
  });

  it('marks the name', async () => {
    const { results } = await stylelint.lint({
      code: '.a\n  $b-c: 1\n  top: 0\n',
      config: { plugins: ['./src/index.ts'], customSyntax, rules: { [RULE]: 'always' } },
    });
    const places = results[0]!.warnings.map((warning) => [warning.column, warning.endColumn]);
    expect(places).toEqual([[3, 7]]);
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
    const code = '.a {\n  top: 0;\n  $b: 1;\n  left: 0;\n}\n';
    expect(await lint('always', code, syntax)).toEqual([]);
  });

  it.each<[string, stylelint.CustomSyntax | 'postcss-scss']>([
    ['sass-parser', sassParserScss],
    ['postcss-scss', 'postcss-scss'],
  ])('reads .scss through %s', async (_name, syntax) => {
    const places = async (setting: string, code: string) =>
      (await lint(SETTINGS[setting], code, syntax)).map((text) => text.split(' ')[0]);
    const code =
      '$a: 1; // b\n$c: 1 ;\n\n$d: 1; $e: 1; /* f\n*/\n// g\n.a { $f: 1; }\n.b { $g: 1;\n\n}\n.c { $h: 1\n}\n';
    expect(await places('always', code)).toEqual(['1:1', '4:1', '4:8', '7:6', '11:6']);
    expect(await places('never', code)).toEqual(['2:1', '8:6']);
    expect(await places('always, single lines', code)).toEqual(['1:1', '4:1', '4:8', '11:6']);
    expect(await places('always, last-nested', code)).toEqual(['1:1', '4:1', '4:8', '8:6']);
    expect(await places('always, no comment', code)).toEqual(['1:1', '4:1', '7:6', '11:6']);
    expect(await places('always, before-dollar-variable', code)).toEqual(['4:8', '7:6', '11:6']);
  });

  it.each(['$a: 1; // b\n\n.c { top: 0; }', '$a: 1; /* b\n*/ // c\n\n.d { top: 0; }'])(
    'reads past the comments at the end of the line: %j',
    async (code) => {
      for (const syntax of [sassParserScss, 'postcss-scss'] as const) {
        expect(await lint('always', code, syntax)).toEqual([]);
        expect(await lint('never', code, syntax)).toEqual([`1:1 ${REJECTED}`]);
      }
    },
  );

  it('reads the end of a block above @else in .scss', async () => {
    const code = '@if $a { $b: 1;\n\n}\n@else { $c: 1; }';
    expect(await lint('never', code, 'postcss-scss')).toEqual([`1:10 ${REJECTED}`]);
  });

  it.each([true, ['always', { except: ['first-nested'] }]].map((setting) => [setting]))(
    'refuses the unknown setting %j',
    async (setting) => {
      const { results } = await stylelint.lint({
        code: '.a\n  top: 0\n\n  // b\n  $c: 1\n\n  left: 0\n',
        config: { plugins: ['./src/index.ts'], customSyntax, rules: { [RULE]: setting } },
      });
      expect(results[0]!.warnings).toEqual([]);
      expect(results[0]!.invalidOptionWarnings).toHaveLength(1);
    },
  );
});
