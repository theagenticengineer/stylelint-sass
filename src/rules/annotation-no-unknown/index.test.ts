import { createRequire } from 'node:module';
import type { Syntax } from 'postcss';
import postcssHtml from 'postcss-html';
import stylelint from 'stylelint';
import { describe, expect, it } from 'vitest';
import { compile, sass1, sass2 } from '../../__tests__/dart-sass.js';
import recommended from '../../recommended.js';
import customSyntax from '../../syntax.js';

const RULE = 'sass/annotation-no-unknown';

/** The parser that `stylelint-config-recommended-scss` depends on. */
const postcssScss = createRequire(createRequire(import.meta.url).resolve('stylelint-scss'))(
  'postcss-scss',
) as Syntax;

/** The message for an `!important` before the end of a value. */
const MISPLACED = `Expected "!important" at the end of the value (${RULE})`;

/**
 * Lists the reports as `line:column-endColumn annotation`.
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
    ({ line, column, endColumn, text }) =>
      `${line}:${column}-${endColumn} ${
        text === MISPLACED
          ? '!important before the end'
          : /^Unknown annotation "(.+)" \(/.exec(text)?.[1]
      }`,
  );
}

/** Values of a custom property, with the report of each one. */
const REPORTED: [value: string, report: string][] = [
  ['1px !foo', '2:12-16 !foo'],
  ['!foo', '2:8-12 !foo'],
  ['1px !foo-bar', '2:12-20 !foo-bar'],
  ['1px !importnt', '2:12-21 !importnt'],
  ['1px ! foo', '2:12-17 !foo'],
  ['1px !default', '2:12-20 !default'],
  ['1px !global', '2:12-19 !global'],
  ['1px !', '2:12-13 !'],
  ['(a: b !foo)', '2:14-18 !foo'],
  ['f(!foo)', '2:10-14 !foo'],
  ['a, !foo', '2:11-15 !foo'],
  ['a,!foo', '2:10-14 !foo'],
  ['1px !foo/2', '2:12-16 !foo'],
  ['1px !important b', '2:12-22 !important before the end'],
  ['(a !important)', '2:11-21 !important before the end'],
  ['a !foo !important', '2:10-14 !foo'],
  ['1px !é', '2:12-14 !é'],
  ['1px !foo, 2px', '2:12-16 !foo'],
  ['1px !important // a', '2:12-22 !important before the end'],
  ['1px !important "foo"', '2:12-22 !important before the end'],
  ["1px !important 'foo'", '2:12-22 !important before the end'],
  ['1px !important \\66', '2:12-22 !important before the end'],
  ['1px !important!important', '2:12-22 !important before the end'],
  ['1px // !foo', '2:15-19 !foo'],
  ['1px !\\66oo', '2:12-18 !\\66oo'],
  ['1px !f\\6fo-b', '2:12-20 !f\\6fo-b'],
  ['var(--b)!foo', '2:16-20 !foo'],
  ['"a"!foo', '2:11-15 !foo'],
  ['1px !foo"a"', '2:12-16 !foo'],
  ['/* a */!foo', '2:15-19 !foo'],
  ['1px !foo(a)', '2:12-16 !foo'],
  ['1px !foo[a]', '2:12-16 !foo'],
  ['1px !foo{a}', '2:12-16 !foo'],
  ['1px !foo:a', '2:12-16 !foo'],
  ['!foo!bar', '2:8-12 !foo'],
  ['1px !a\\!b', '2:12-17 !a\\!b'],
  ['1px !important #{$n}, b', '2:12-22 !important before the end'],
  ['a/!foo', '2:10-14 !foo'],
  ['(a:!foo)', '2:11-15 !foo'],
  ['a ! / b', '2:10-11 !'],
  ['[a] !foo', '2:12-16 !foo'],
  ['[a !foo]', '2:11-15 !foo'],
  ['{ a: b } !foo', '2:17-21 !foo'],
  ['curl(a !foo)', '2:15-19 !foo'],
  ['b-url(a !foo)', '2:16-20 !foo'],
  ['#{$n} !foo', '2:14-18 !foo'],
  ['#{$n}!foo !bar', '2:18-22 !bar'],
  ['1px !important $b', '2:12-22 !important before the end'],
  ['1px /* ; */ // !foo', '2:23-27 !foo'],
  ['";" // !foo', '2:15-19 !foo'],
  ['\\; // !foo', '2:14-18 !foo'],
  ['#{";"} // !foo', '2:18-22 !foo'],
  ['(a; b) // !foo', '2:18-22 !foo'],
  ['[a; b] // !foo', '2:18-22 !foo'],
  ['{ a: b; } // !foo', '2:21-25 !foo'],
  ['//a.b/c /* ; */ !foo', '2:24-28 !foo'],
  ['a//*;*/ !foo', '2:16-20 !foo'],
  ['url(a[b) !foo', '2:17-21 !foo'],
];

/** Values that hold no unknown annotation. */
const ACCEPTED = [
  '1px',
  '1px !important',
  '1px!important',
  '1px ! important',
  '1px !IMPORTANT',
  '"!foo"',
  "'a !foo'",
  '/* !foo */ 1px',
  '1px !important /* a */',
  '1px !important #{""}',
  '1px !im\\portant',
  '1!foo',
  '[a]!foo',
  '\\!foo',
  'a\\!foo',
  '1px !#{"foo"}',
  '1px !foo#{"-bar"}',
  '1px #{"!foo"}',
  'url(a !foo)',
  'url( !foo)',
  'URL(a !foo)',
  '1px !important;',
  '1px !important ;  ',
  '1px !important; // c',
  '1px !important; /* c */ // !foo',
  '1px; // !foo',
  '(a; b); // !foo',
  '1px // a; // !foo',
  '{ color: red !important }',
  '[!foo]',
  '1px!foo',
  '1px // /* !foo */',
  '//a.b/c !important /* c */',
  'url(a[b) !important; // c',
  'url("a[b") !important; // c',
];

describe(RULE, () => {
  it.each(REPORTED)('reports the annotation of --x: %s', async (value, report) => {
    const code = `.a\n  --x: ${value}\n`;
    const source = value.includes('$n') ? `$n: 1px\n${code}` : code;
    for (const sass of [sass1, sass2]) {
      const { css, error } = compile(sass, source);
      expect(error).toBeUndefined();
      expect(css).toContain(value.replace('#{$n}', '1px').replace('#{";"}', ';'));
    }
    expect(await reports(code)).toEqual([report]);
  });

  it.each(ACCEPTED)('accepts --x: %s', async (value) => {
    const code = `.a\n  --x: ${value}\n`;
    for (const sass of [sass1, sass2]) expect(compile(sass, code).error).toBeUndefined();
    expect(await reports(code)).toEqual([]);
  });

  it.each([
    ['a function of CSS', '@function --f()\n  result: 1px !foo\n', '2:15-19 !foo'],
    ['a branch of it', '@function --f()\n  @media print\n    result: 1px !foo\n', '3:17-21 !foo'],
    ['an interpolated name', '.a\n  --#{"b"}: 1px !foo\n', '2:17-21 !foo'],
    ['a keyframe', '@keyframes a\n  50%\n    --b: 1px !foo\n', '3:14-18 !foo'],
  ])('reports the annotation of %s', async (_name, code, report) => {
    for (const sass of [sass1, sass2]) expect(compile(sass, code).css).toContain('1px !foo');
    expect(await reports(code)).toEqual([report]);
  });

  it.each([
    ['top in a rule', '.a\n  top: 1px !foo\n'],
    ['!default in a property', '.a\n  top: 1px !default\n'],
    ['a variable', '$a: 1px !foo\n'],
    ['result in a rule', '.a\n  result: 1px !foo\n'],
    ['an interpolated property', '.a\n  #{"--x"}: 1px !foo\n'],
  ])('leaves %s to Sass, which stops there', async (_name, code) => {
    for (const sass of [sass1, sass2]) expect(compile(sass, code).error).toBeDefined();
    expect(() => customSyntax.parse(code)).toThrow();
  });

  it.each([
    ['before a comma', 'transition: top 1s !important, left 1s', '2:22-32'],
    ['before a value', 'margin: 1px !important 2px', '2:15-25'],
    ['before a string', 'content: "a" !important "b"', '2:16-26'],
    ['at the start', 'top: !important 1px', '2:8-18'],
    ['in capitals', 'top: 1px ! IMPORTANT 2px', '2:12-23'],
    ['twice', 'top: 1px !important !important', '2:12-22'],
    ['before a list with a variable', 'margin: 1px !important 2px $a', '2:15-25'],
    ['after parentheses', 'width: min(1px, 2px) !important, 2px', '2:24-34'],
    ['in an interpolated property', '#{"margin"}: 1px !important 2px', '2:20-30'],
    ['above a nested property', 'margin: 1px !important 2px\n    top: 3px', '2:15-25'],
    ['in a nested property', 'margin:\n    top: 1px !important 2px', '3:14-24'],
    ['in the result of a rule', 'result: 1px !important 2px', '2:15-25'],
  ])('reports an !important %s, which Sass writes as it is', async (_name, body, range) => {
    const code = `$a: 1px\n.a\n  ${body}\n`;
    for (const sass of [sass1, sass2]) {
      expect(compile(sass, code).css).toMatch(/!\s?important\b(?!;)/i);
    }
    expect(await reports(code.slice(8))).toEqual([`${range} !important before the end`]);
  });

  it.each([
    ['at the end', 'top: 1px !important'],
    ['before a comment', 'top: 1px !important // a'],
    ['before a block comment', 'top: 1px !important /* a */'],
    ['in an argument', 'top: if($a, !important, null)'],
    ['in parentheses', 'margin: (1px !important)'],
    ['in brackets', 'grid-area: [1px !important]'],
    ['in an interpolation', 'top: 1px #{"!important"}'],
    ['in a string', 'content: "a !important b"'],
    ['before an empty variable', 'top: 1px !important $b'],
    ['before two variables', '$é: null\n  top: 1px !important $b $é'],
    ['before an empty member', 'top: 1px !important #{$b}'],
    ['above a nested property', 'margin: 1px !important\n    top: 3px'],
    ['after a comparison', 'top: $a != $b !important'],
    ['after a comparison with no space', 'top: $a !=$b and block or none !important'],
    ['in a variable', '$c: 1px !important, 2px\n  top: nth($c, 1)'],
    ['before a flag', '$c: 1px !important !default\n  top: $c'],
    ['in a map', '$c: (a: 1px !important, b: 2px)\n  top: map-get($c, a)'],
  ])('accepts an !important %s', async (_name, body) => {
    const code = `$a: true\n$b: null\n.a\n  ${body}\n`;
    for (const sass of [sass1, sass2]) expect(compile(sass, code).error).toBeUndefined();
    expect(await reports(code)).toEqual([]);
  });

  it('accepts an !important before the variable of a module', async () => {
    const code = '@use "sass:math"\n.a\n  top: 1px !important math.$e\n';
    for (const sass of [sass1, sass2]) expect(compile(sass, code).error).toBeUndefined();
    expect(await reports(code)).toEqual([]);
  });

  it.each([
    ['--#{math.$pi}: 1px !foo', '3:22-26 !foo'],
    ['margin-#{math.$pi}: 1px !important 2px', '3:27-37 !important before the end'],
  ])('reads a property that holds the variable of a module: %s', async (body, report) => {
    const code = `@use "sass:math"\n.a\n  ${body}\n`;
    for (const sass of [sass1, sass2]) expect(compile(sass, code).error).toBeUndefined();
    expect(await reports(code)).toEqual([report]);
  });

  it('reports an !important beside a comparison', async () => {
    const code = '$a: 1px\n.a\n  top: 1px !important $a != 2px\n';
    for (const sass of [sass1, sass2]) expect(compile(sass, code).css).toContain('!important true');
    expect(await reports(code)).toEqual(['3:12-22 !important before the end']);
  });

  it('accepts an !important in the variable of a module', async () => {
    expect(await reports('@use "lib"\nlib.$a: 1px !important, 2px\n')).toEqual([]);
  });

  it('accepts an !important in the argument of an include', async () => {
    const code = '=m($a, $b)\n  top: $a\n.a\n  +m(1px !important, 2px)\n';
    for (const sass of [sass1, sass2]) expect(compile(sass, code).css).toContain('1px !important;');
    expect(await reports(code)).toEqual([]);
  });

  it('accepts an !important above a nested property in SCSS', async () => {
    const code = '.a {\n  margin: 1px !important {\n    top: 3px;\n  }\n}\n';
    expect(await reports(code, { customSyntax: postcssScss })).toEqual([]);
  });

  it.each([
    ['the Sass flags', '$a: 1px !default\n$a: 2px !default !global\n'],
    ['!important in a variable', '$a: 1px !important\n.a\n  top: $a\n'],
    ['!important in a result', '@function --f()\n  result: 1px !important\n'],
  ])('accepts %s', async (_name, code) => {
    for (const sass of [sass1, sass2]) expect(compile(sass, code).error).toBeUndefined();
    expect(await reports(code)).toEqual([]);
  });

  it('reports the annotations of the core rule in SCSS', async () => {
    const core = { rules: { 'annotation-no-unknown': true } };
    for (const [value] of REPORTED) {
      // The core rule reads `! foo` as `!`, stops at a last `!important`, reads no `#{}`,
      // takes `]` and `!` into the name, and reads `!foo(a)` as a function.
      if (/! f|!important$|#|^\{|\]|\/\/|!bar|\{a\}|foo[([]/.test(value)) continue;
      const code = `.a {\n  --x: ${value};\n}\n`;
      const scss = { customSyntax: postcssScss };
      const found = (await reports(code, scss)).map((text) => text.replace(' before the end', ''));
      expect(found).toEqual(await reports(code, { ...scss, ...core }));
    }
  });

  it('skips the names of ignoreAnnotations', async () => {
    const rules = { [RULE]: [true, { ignoreAnnotations: ['foo', /^b/] }] };
    const code = '.a\n  --x: 1px !foo\n  --y: 1px !bar\n  --z: 1px !other\n';
    expect(await reports(code, { rules } as stylelint.Config)).toEqual(['4:12-18 !other']);
  });

  it('reports each annotation of a plain CSS block and of a .css file', async () => {
    const css = '.a { top: 1px !importnt; left: calc(1px !foo); margin: 1px !important; }';
    const { results } = await stylelint.lint({
      code: `<style>\n${css}\n</style>\n<style lang="sass">\n.a\n  top: 1px\n</style>\n`,
      codeFilename: 'a.vue',
      config: {
        customSyntax: postcssHtml({ sass: customSyntax }) as unknown as Syntax,
        plugins: ['./src/index.ts'],
        rules: { [RULE]: true },
      },
    });
    const names = results[0]!.warnings.map(({ line, text }) => `${line} ${text.split('"')[1]}`);
    expect(names).toEqual(['2 !importnt', '2 !foo']);
    const file = await stylelint.lint({
      code: css,
      codeFilename: 'a.css',
      config: { plugins: ['./src/index.ts'], rules: { [RULE]: true } },
    });
    expect(file.results[0]!.warnings).toHaveLength(2);
  });

  it('is on in recommended', async () => {
    const { rules } = recommended as unknown as stylelint.Config;
    expect(await reports('.a\n  --x: 1px !foo\n', { rules })).toEqual(['2:12-16 !foo']);
  });

  it('follows a disable comment above the line', async () => {
    const code = `.a\n  // stylelint-disable-next-line ${RULE}\n  --x: 1px !foo\n`;
    expect(await reports(code)).toEqual([]);
  });

  it.each([['always'], [[true, { ignoreAnnotations: [1] }]], [[true, { ignore: ['foo'] }]]])(
    'refuses the option %j',
    async (option) => {
      const { results } = await stylelint.lint({
        code: '.a\n  top: 0\n',
        config: { customSyntax, plugins: ['./src/index.ts'], rules: { [RULE]: option } },
      });
      expect(results[0]!.invalidOptionWarnings).toHaveLength(1);
    },
  );

  it('reads a long value in little time', async () => {
    const start = performance.now();
    const rest = (part: string) => `.a {\n  --x: 1px !important ${part.repeat(20_000)}2px;\n}\n`;
    for (const part of [
      '$aaaa.',
      '$aaaa.$b ',
      'aaaa.',
      '$a ',
      '#{$a}',
      '#{$a}b.$c ',
      'é$é ',
      ' ',
    ]) {
      expect(await reports(rest(part), { customSyntax: postcssScss })).toHaveLength(1);
    }
    for (const part of ['(a) ', 'a!', 'url(a) ', 'url(', '[', '"a" ', '\\! ', '#{$a} ']) {
      const open = /^(?:url\(|\[)$/.test(part) ? `"${part.repeat(20_000)}"` : part.repeat(20_000);
      const code = `.a {\n  --x: ${open} !foo;\n}\n`;
      expect(await reports(code, { customSyntax: postcssScss })).toHaveLength(1);
    }
    expect(performance.now() - start).toBeLessThan(10_000);
  });
});
