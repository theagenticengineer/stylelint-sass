import postcssHtml from 'postcss-html';
import { scss } from 'sass-parser';
import stylelint from 'stylelint';
import { describe, expect, it } from 'vitest';
import { compile, sass1, sass2 } from '../../__tests__/dart-sass.js';
import customSyntax from '../../syntax.js';

const RULE = 'sass/dollar-variable-empty-line-before';

const html = postcssHtml({ sass: customSyntax });

const sassParserScss = {
  parse: (code: string, options) => scss.parse(code.toString(), options),
  stringify: scss.stringify.bind(scss),
} as stylelint.CustomSyntax;

const EXPECTED = `Expected an empty line before $-variable (${RULE})`;
const REJECTED = `Unexpected empty line before $-variable (${RULE})`;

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
  'always, after-comment': ['always', { except: ['after-comment'] }],
  'never, after-comment': ['never', { except: ['after-comment'] }],
  'always, after-dollar-variable': ['always', { except: ['after-dollar-variable'] }],
  'never, after-dollar-variable': ['never', { except: ['after-dollar-variable'] }],
  'always, two exceptions': ['always', { except: ['first-nested', 'after-dollar-variable'] }],
  'always, no comment': ['always', { ignore: ['after-comment'] }],
  'never, no comment': ['never', { ignore: ['after-comment'] }],
  'always, no variable': ['always', { ignore: ['after-dollar-variable'] }],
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
      'a variable after a declaration',
      '.a\n  top: 0\n  $b: 1\n',
      '3:3',
      '.a\n  top: 0\n\n  $b: 1\n',
    ],
    ['always', 'the first line of a block', '.a\n  $b: 1\n', '2:3', '.a\n\n  $b: 1\n'],
    ['always', 'a variable after a variable', '$a: 1\n$b: 1\n', '2:1', '$a: 1\n\n$b: 1\n'],
    ['always', 'a variable after a comment', '// a\n$b: 1\n', '2:1', '// a\n\n$b: 1\n'],
    ['always', 'a variable after a block comment', '/* a */\n$b: 1\n', '2:1', '/* a */\n\n$b: 1\n'],
    ['always', 'a variable after @use', '@use "a"\n$b: 1\n', '2:1', '@use "a"\n\n$b: 1\n'],
    [
      'always',
      'a variable after @charset',
      '@charset "utf-8"\n$b: 1\n',
      '2:1',
      '@charset "utf-8"\n\n$b: 1\n',
    ],
    [
      'always',
      'a variable after a deeper block',
      '.a\n  .b\n    top: 0\n  $c: 1\n',
      '4:3',
      '.a\n  .b\n    top: 0\n\n  $c: 1\n',
    ],
    ['always', 'a variable of a module', '@use "a"\na.$a: 2\n', '2:1', '@use "a"\n\na.$a: 2\n'],
    [
      'always',
      'a map on several lines',
      '.a\n  top: 0\n  $b: (c: 1,\n\n    d: 2)\n',
      '3:3',
      '.a\n  top: 0\n\n  $b: (c: 1,\n\n    d: 2)\n',
    ],
    [
      'always',
      'a variable after a map on several lines',
      '$a: (b: 1,\n\n  c: 2)\n$d: 1\n',
      '4:1',
      '$a: (b: 1,\n\n  c: 2)\n\n$d: 1\n',
    ],
    ['always', 'CRLF', '$a: 1\r\n$b: 1\r\n', '2:1', '$a: 1\r\n\r\n$b: 1\r\n'],
    [
      'always',
      'a variable with a comment beside it',
      '.a\n  top: 0 // b\n  $c: 1 // d\n',
      '3:3',
      '.a\n  top: 0 // b\n\n  $c: 1 // d\n',
    ],
    [
      'always',
      'a variable in a clause',
      '.a\n  @if false\n    top: 0\n  @else\n    $b: 1\n',
      '5:5',
      '.a\n  @if false\n    top: 0\n  @else\n\n    $b: 1\n',
    ],
    [
      'always',
      'a value with colons and quotes',
      '.a\n  top: 0\n  $b: "x"\n',
      '3:3',
      '.a\n  top: 0\n\n  $b: "x"\n',
    ],
    [
      'always, no fix',
      'a variable after a declaration',
      '.a\n  top: 0\n  $b: 1\n',
      '3:3',
      '.a\n  top: 0\n\n  $b: 1\n',
    ],
    ['never', 'an empty line', '.a\n  top: 0\n\n  $b: 1\n', '4:3', '.a\n  top: 0\n  $b: 1\n'],
    ['never', 'two empty lines', '$a: 1\n\n\n$b: 1\n', '4:1', '$a: 1\n$b: 1\n'],
    [
      'never',
      'lines of spaces and tabs',
      '.a\n  top: 0\n  \n\t\t\n  $b: 1\n',
      '5:3',
      '.a\n  top: 0\n  $b: 1\n',
    ],
    ['never', 'CRLF', '$a: 1\r\n\r\n$b: 1\r\n', '3:1', '$a: 1\r\n$b: 1\r\n'],
    [
      'never',
      'an empty line in the first line of a block',
      '.a\n\n  $b: 1\n',
      '3:3',
      '.a\n  $b: 1\n',
    ],
    [
      'never',
      'an empty line below a comment',
      '/* a\n\n   b */\n\n$b: 1\n',
      '5:1',
      '/* a\n\n   b */\n$b: 1\n',
    ],
    [
      'never',
      'an empty line after a block',
      '.a\n  top: 0\n\n$b: 1\n',
      '4:1',
      '.a\n  top: 0\n$b: 1\n',
    ],
    [
      'always, first-nested',
      'an empty line above the first one',
      '.a\n\n  $b: 1\n',
      '3:3',
      '.a\n  $b: 1\n',
    ],
    [
      'always, first-nested',
      'one that is not the first',
      '.a\n  top: 0\n  $b: 1\n',
      '3:3',
      '.a\n  top: 0\n\n  $b: 1\n',
    ],
    [
      'always, first-nested',
      'one below a comment of the block',
      '.a\n  // b\n  $b: 1\n',
      '3:3',
      '.a\n  // b\n\n  $b: 1\n',
    ],
    [
      'always, first-nested',
      'one of the root',
      '@charset "utf-8"\n$b: 1\n',
      '2:1',
      '@charset "utf-8"\n\n$b: 1\n',
    ],
    [
      'never, first-nested',
      'no empty line above the first one',
      '.a\n  $b: 1\n',
      '2:3',
      '.a\n\n  $b: 1\n',
    ],
    [
      'never, first-nested',
      'an empty line above the second one',
      '.a\n\n  $b: 1\n\n  $c: 1\n',
      '5:3',
      '.a\n\n  $b: 1\n  $c: 1\n',
    ],
    [
      'always, after-comment',
      'an empty line below a comment',
      '// a\n\n$b: 1\n',
      '3:1',
      '// a\n$b: 1\n',
    ],
    [
      'always, after-comment',
      'one below a comment beside code',
      '$a: 1 // a\n$b: 1\n',
      '2:1',
      '$a: 1 // a\n\n$b: 1\n',
    ],
    [
      'always, after-comment',
      'one below the comment of a deeper block',
      '.a\n  top: 0\n  // b\n$c: 1\n',
      '4:1',
      '.a\n  top: 0\n  // b\n\n$c: 1\n',
    ],
    [
      'never, after-comment',
      'no empty line below a comment',
      '/* a */\n$b: 1\n',
      '2:1',
      '/* a */\n\n$b: 1\n',
    ],
    [
      'always, after-dollar-variable',
      'an empty line between two',
      '$a: 1\n\n$b: 1\n',
      '3:1',
      '$a: 1\n$b: 1\n',
    ],
    [
      'always, after-dollar-variable',
      'one after a declaration',
      '.a\n  top: 0\n  $b: 1\n',
      '3:3',
      '.a\n  top: 0\n\n  $b: 1\n',
    ],
    [
      'always, after-dollar-variable',
      'an empty line after a variable of a module',
      '@use "a"\n\na.$a: 2\n\n$b: 1\n',
      '5:1',
      '@use "a"\n\na.$a: 2\n$b: 1\n',
    ],
    [
      'never, after-dollar-variable',
      'no empty line between two',
      '$a: 1\n$b: 1\n',
      '2:1',
      '$a: 1\n\n$b: 1\n',
    ],
    [
      'always, two exceptions',
      'an empty line between two',
      '.a\n  $b: 1\n\n  $c: 1\n',
      '4:3',
      '.a\n  $b: 1\n  $c: 1\n',
    ],
    [
      'never, no comment',
      'an empty line after a variable with a comment',
      '$a: 1 // a\n\n$b: 1\n',
      '3:1',
      '$a: 1 // a\n$b: 1\n',
    ],
    [
      'always, no variable',
      'one below a comment',
      '$a: 1\n// b\n$b: 1\n',
      '3:1',
      '$a: 1\n// b\n\n$b: 1\n',
    ],
    [
      'always, single lines',
      'a block of the indented syntax',
      '.a\n  $b: 1\n',
      '2:3',
      '.a\n\n  $b: 1\n',
    ],
  ])('%s reports %s', async (setting, _form, code, place, repaired) => {
    const message = repaired.length > code.length ? EXPECTED : REJECTED;
    expect(await lint(SETTINGS[setting], code)).toEqual([`${place} ${message}`]);
    expect(await lint(SETTINGS[setting], repaired)).toEqual([]);
    expect(css(repaired)).toEqual(css(code));
  });

  it.each<[setting: string, form: string, code: string]>([
    ['always', 'the first line of the file', '$a: 1\n'],
    ['always', 'the first line with text', '\n\n  \n$a: 1\n'],
    ['always', 'an empty line', '.a\n  top: 0\n\n  $b: 1\n'],
    ['always', 'two empty lines', '$a: 1\n\n\n$b: 1\n'],
    ['always', 'a line of spaces', '.a\n  top: 0\n  \n  $b: 1\n'],
    ['always', 'a line with a tab', '.a\n  top: 0\n\t\n  $b: 1\n'],
    ['always', 'CRLF', '$a: 1\r\n\r\n$b: 1\r\n'],
    ['always', 'mixed line breaks', '$a: 1\n\r\n$b: 1\r\n\n$c: 1\n'],
    ['always', 'a form feed', '$a: 1\n\f$b: 1\f\f$c: 1\n'],
    ['always', 'carriage returns', '$a: 1\r\r$b: 1\r'],
    ['always', 'a byte order mark', '\uFEFF$a: 1\n'],
    ['always', 'a property', '.a\n  top: 0\n  left: 0\n'],
    ['always', 'a variable in a custom property', '.a\n  top: 0\n  --b: $c\n'],
    [
      'always',
      'a parameter and a loop',
      '=a($b: 1)\n  top: $b\n@each $c in 1\n  .d\n    top: $c\n',
    ],
    ['never', 'the first line with text', '\n\n$a: 1\n'],
    ['never', 'no empty line', '.a\n  $b: 1\n  top: 0\n  $c: 1\n'],
    ['never', 'CRLF', '$a: 1\r\n$b: 1\r\n'],
    ['never', 'an empty line in a map', '$a: 1\n$b: (c: 1,\n\n  d: 2)\n'],
    ['never', 'an empty line after the last one', '$a: 1\n$b: 1\n\n.a\n  top: $b\n'],
    ['always, first-nested', 'the first one', '.a\n  $b: 1\n'],
    [
      'always, first-nested',
      'the first one below a comment beside the header',
      '.a // b\n  $b: 1\n',
    ],
    ['never, first-nested', 'an empty line above the first one', '.a\n\n  $b: 1\n'],
    ['always, after-comment', 'one below a comment', '// a\n$b: 1\n'],
    [
      'always, after-comment',
      'one below a group of comments',
      '.a\n  top: 0\n\n  // a\n  // b\n  $b: 1\n',
    ],
    ['never, after-comment', 'an empty line below a comment', '// a\n\n$b: 1\n'],
    ['always, after-dollar-variable', 'one below another one', '$a: 1\n$b: 1\n'],
    [
      'always, after-dollar-variable',
      'one below a map on several lines',
      '$a: (b: 1,\n  c: 2)\n$b: 1\n',
    ],
    [
      'always, two exceptions',
      'the variables of a block',
      '.a\n  $b: 1\n  $c: 1\n  top: 0\n\n  $d: 1\n',
    ],
    ['always, no comment', 'both forms below a comment', '// a\n$b: 1\n/* c */\n\n$d: 1\n'],
    ['never, no comment', 'both forms below a comment', '// a\n$b: 1\n/* c */\n\n$d: 1\n'],
    ['always, no variable', 'both forms below another one', '$a: 1\n$b: 1\n\n$c: 1\n'],
  ])('%s accepts %s', async (setting, _form, code) => {
    expect(await lint(SETTINGS[setting], code)).toEqual([]);
    css(code);
  });

  it('turns an exception back where two of them fit', async () => {
    const setting = ['always', { except: ['after-comment', 'first-nested'] }];
    // No variable is the first one of its block and stands below a comment of the block.
    expect(await lint(setting, '.a\n\n  // b\n  $c: 1\n  .d\n    $e: 1\n')).toEqual([]);
  });

  it('counts the lines of a file with a byte order mark', async () => {
    expect(await lint('always', '\uFEFF$a: 1\n$b: 1\n')).toEqual([`2:1 ${EXPECTED}`]);
  });

  it('reads an indented block of a page', async () => {
    const page = '<p>a</p>\n<style lang="sass">\n$a: 1\n$b: 1\n\n$c: 1\n</style>\n';
    expect(await lint('always', page, html)).toEqual([`4:1 ${EXPECTED}`]);
    expect(await lint('never', page, html)).toEqual([`6:1 ${REJECTED}`]);
  });

  it('reads a block on two lines and a file on one line', async () => {
    const setting = SETTINGS['always, single lines'];
    expect(await lint(setting, '.a {\n  $b: 1; }', 'postcss-scss')).toEqual([`2:3 ${EXPECTED}`]);
    expect(await lint(setting, '$a: 1; $b: 1;', 'postcss-scss')).toEqual([`1:8 ${EXPECTED}`]);
  });

  it('reads the slashes inside a block comment as text', async () => {
    const code = '$a: 1; /* b\n// c */\n$d: 1;';
    const setting = SETTINGS['always, no comment'];
    expect(await lint(setting, code, sassParserScss)).toEqual([`3:1 ${EXPECTED}`]);
  });

  it('marks the name', async () => {
    const { results } = await stylelint.lint({
      code: '.a\n  top: 0\n  $b-c: 1\n',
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
    syntax.parse = (text: string) => {
      const root = scss.parse(text.toString());
      (root.first as unknown as { first: { source: unknown } }).first.source = undefined;
      return root as never;
    };
    const setting = SETTINGS['always, single lines'];
    expect(await lint(setting, '.a { top: 0; $b: 1; }', syntax)).toEqual([`1:14 ${EXPECTED}`]);
  });

  it.each<[string, stylelint.CustomSyntax | 'postcss-scss']>([
    ['sass-parser', sassParserScss],
    ['postcss-scss', 'postcss-scss'],
  ])('reads .scss through %s', async (_name, syntax) => {
    const places = async (setting: string, code: string) =>
      (await lint(SETTINGS[setting], code, syntax)).map((text) => text.split(' ')[0]);
    const code = '$a: 1; // b\n$c: 1;\n\n$d: 1; $e: 1;\n.a { $f: 1; }\n.b { // c\n  $g: 1; }\n';
    expect(await places('always', code)).toEqual(['2:1', '4:8', '5:6', '7:3']);
    expect(await places('never', code)).toEqual(['4:1']);
    expect(await places('always, single lines', code)).toEqual(['2:1', '4:8', '7:3']);
    expect(await places('always, no comment', code)).toEqual(['2:1', '4:8', '5:6', '7:3']);
    expect(await places('always, first-nested', code)).toEqual(['2:1', '4:8']);
    expect(await places('always, no variable', code)).toEqual(['5:6', '7:3']);
    const own = '.a { top: 0; /* b */ $c: 1;\n  /* d */\n  $e: 1; }\n';
    expect(await places('always, no comment', own)).toEqual(['1:22']);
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
