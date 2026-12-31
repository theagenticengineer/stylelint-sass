import { createRequire } from 'node:module';
import { describe, it, expect } from 'vitest';
import type { ChildNode, Comment } from 'postcss';
import postcss from 'postcss';
import stylelint from 'stylelint';
import { Rule, sass } from 'sass-parser';
import customSyntax from '../syntax.js';
import { insertDisableComments } from './disable-comments.js';

const HEX = 'color-no-invalid-hex';
const PATTERN = 'sass/dollar-variable-pattern';
const DEBUG = 'sass/no-debug';

/**
 * Lints `.sass` source with three rules.
 *
 * @param code - The `.sass` source
 * @param config - More Stylelint configuration
 * @returns The Stylelint output
 */
const lint = (code: string, config: object = {}) =>
  stylelint.lint({
    code,
    config: {
      customSyntax,
      plugins: ['./src/index.ts'],
      rules: { [HEX]: true, [PATTERN]: '^[a-z]+$', [DEBUG]: true },
      ...config,
    },
  });

/**
 * Lists the reports as `line:rule`.
 *
 * @param code - The `.sass` source
 * @param config - More Stylelint configuration
 * @returns One entry per report
 */
async function reports(code: string, config: object = {}): Promise<string[]> {
  const { results } = await lint(code, config);
  return results[0]!.warnings.map(({ line, rule }) => `${line}:${rule}`);
}

/**
 * Parses a source and lists what a walk passes.
 *
 * @param code - The `.sass` source
 * @returns The root, and each node that `root.walk()` passes
 */
function walked(code: string): { root: postcss.Root; nodes: ChildNode[] } {
  const root = customSyntax.parse!(code) as unknown as postcss.Root;
  const nodes: ChildNode[] = [];
  root.walk((node) => void nodes.push(node));
  return { root, nodes };
}

const OFF = `stylelint-disable-line`;

describe('stylelint-disable-line at the end of a line', () => {
  it.each([
    ['a declaration', `.a\n  color: #ggg // ${OFF} ${HEX}\n`],
    ['a declaration, with /* */', `.a\n  color: #ggg /* ${OFF} ${HEX} */\n`],
    ['a declaration, with no space', `.a\n  color: #ggg //${OFF} ${HEX}\n`],
    ['a declaration with a semicolon', `.a\n  color: #ggg; // ${OFF} ${HEX}\n`],
    ['a declaration, for every rule', `.a\n  color: #ggg // ${OFF}\n`],
    ['a declaration, with a reason', `.a\n  color: #ggg // ${OFF} ${HEX} -- legacy\n`],
    ['a second comment', `.a\n  color: #ggg /* note */ // ${OFF} ${HEX}\n`],
    ['a variable', `$BAD: 1px // ${OFF} ${PATTERN}\n`],
    ['an at-rule', `@debug "x" // ${OFF} ${DEBUG}\n`],
    ['an at-rule in a mixin', `=m\n  @debug "x" // ${OFF} ${DEBUG}\n`],
    ['two rules on one line', `$BAD: #ggg // ${OFF} ${PATTERN}, ${HEX}\n`],
    ['a line inside brackets', `$m: (a: #ggg, // ${OFF} ${HEX}\n  b: 2)\n`],
    ['a url and a string', `.a\n  background: url(//a.b/c) "//" #ggg // ${OFF} ${HEX}\n`],
    ['a comment with a quote above', `// it's\n   isn't\n$BAD: 1px // ${OFF} ${PATTERN}\n`],
    ['the last line, with no line break', `$BAD: 1px // ${OFF} ${PATTERN}`],
    ['a line with CRLF', `.a\r\n  color: #ggg // ${OFF} ${HEX}\r\n`],
    ['a file with a byte order mark', `\uFEFF.a\n  color: #ggg // ${OFF} ${HEX}\n`],
    [
      'a string with a quote in its interpolation',
      `$m: "#{map-get($n, "it's")}"\n$BAD: 1px // ${OFF} ${PATTERN}\n`,
    ],
    [
      'a url with a quote in its interpolation',
      `.b\n  background: url("data:,#{enc($s, "'")}")\n$BAD: 1px // ${OFF} ${PATTERN}\n`,
    ],
    [
      'a string with a quote in a comment of its interpolation',
      `$m: "#{$n // it's\n  }"\n$BAD: 1px // ${OFF} ${PATTERN}\n`,
    ],
    ['an open interpolation in the reason', `$BAD: 1px /* ${OFF} ${PATTERN} -- a #{b */\n`],
    [
      'a file with percentage keyframes',
      `@keyframes k\n  50%\n    color: #ggg // ${OFF} ${HEX}\n  to\n    top: 0\n`,
    ],
  ])('silences the named rule after %s', async (_name, code) => {
    expect(await reports(code)).toEqual([]);
    expect(await reports(code.replaceAll(OFF, 'note'))).not.toEqual([]);
  });

  it('leaves the other lines and the other rules', async () => {
    const code = `.a\n  color: #ggg // ${OFF} ${HEX}\n  color: #hhh\n$BAD: 1px // ${OFF} ${HEX}\n`;
    expect(await reports(code)).toEqual([`4:${PATTERN}`, `3:${HEX}`]);
  });

  it.each([
    ['a string', `$BAD: "// ${OFF} ${PATTERN}"\n`],
    ['a url', `$BAD: url(//${OFF})\n`],
    ['another comment', `$BAD: 1px // note // ${OFF} ${PATTERN}\n`],
    ['a longer word', `$BAD: 1px // ${OFF}s ${PATTERN}\n`],
  ])('has no effect inside %s', async (_name, code) => {
    expect(await reports(code)).toEqual([`1:${PATTERN}`]);
  });

  it('keeps the range of a disable comment around the line', async () => {
    const code =
      `// stylelint-disable ${PATTERN}\n$BAD: 1px\n// stylelint-enable ${PATTERN}\n` +
      `$BAD: 1px // ${OFF} ${PATTERN}\n// stylelint-disable ${PATTERN}\n$BAD: 1px\n`;
    expect(await reports(code)).toEqual([]);
  });

  it('follows the prefix of configurationComment', async () => {
    const code = `$BAD: 1px // lint-disable-line ${PATTERN}\n`;
    expect(await reports(code, { configurationComment: 'lint' })).toEqual([]);
    expect(await reports(code)).toEqual([`1:${PATTERN}`]);
  });

  it('is reported by reportNeedlessDisables when it silences nothing', async () => {
    const code = `.a\n  color: #fff // ${OFF} ${HEX}\n  color: #ggg // ${OFF} ${HEX}\n`;
    const { results } = await lint(code, { reportNeedlessDisables: true });
    expect(results[0]!.warnings).toMatchObject([
      { rule: '--report-needless-disables', line: 2, column: 15 },
    ]);
  });

  it('works when Stylelint runs as a PostCSS plugin', async () => {
    const config = { customSyntax, plugins: ['./src/index.ts'], rules: { [DEBUG]: true } };
    const code = `@debug "a" // ${OFF} ${DEBUG}\n@debug "b"\n`;
    const result = await postcss([stylelint({ config })]).process(code, {
      from: undefined,
      syntax: customSyntax,
    });
    expect(result.warnings().map((warning) => warning.line)).toEqual([2]);
  });
});

describe('the tree of a file with stylelint-disable-line', () => {
  const CODE = `.a // ${OFF} x\n  top: 0 /* ${OFF} y */\n// own\n@debug 1 // note\n@debug 2 // ${OFF}\n`;

  it('passes the comments in source order, at their places', () => {
    const { nodes } = walked(CODE);
    expect(nodes.map((node) => node.type)).toEqual([
      'rule',
      'comment',
      'decl',
      'comment',
      'comment',
      'atrule',
      'atrule',
      'comment',
    ]);
    const shown = [1, 3, 7].map((index) => nodes[index] as Comment);
    expect(shown.map(({ text }) => text)).toEqual([`${OFF} x`, `${OFF} y`, OFF]);
    for (const { source } of shown) {
      expect(CODE.slice(source!.start!.offset, source!.end!.offset)).toMatch(
        /^\/[/*].*disable-line/,
      );
    }
    expect(shown.map(({ parent }) => parent)).toEqual([undefined, undefined, undefined]);
    expect(shown[1]!.source?.start).toEqual({ offset: 40, line: 2, column: 10 });
  });

  it('ends a comment at its last character', () => {
    const { nodes } = walked(`$a: 1 // ${OFF}  \n`);
    expect(nodes.at(-1)!.source?.end).toEqual({ offset: 31, line: 1, column: 32 });
  });

  it('holds the same nodes as without the comments', () => {
    const { root } = walked(CODE);
    const { root: plain } = walked(CODE.replaceAll(OFF, 'note'));
    const texts = (tree: postcss.Root) => {
      const found: string[] = [];
      tree.walkComments((comment) => void found.push(comment.text));
      return found;
    };
    expect(texts(root)).toEqual(['own']);
    expect(root.nodes.map((node) => node.type)).toEqual(plain.nodes.map((node) => node.type));
    expect(Object.keys(root)).toEqual(Object.keys(plain));
    expect(root.toString(customSyntax)).toBe(CODE);
  });

  it('passes a node with no source, which another plugin adds', () => {
    const { root } = walked(CODE);
    root.append(new Rule({ selector: '.b' }) as never);
    const types: string[] = [];
    root.walk((node) => void types.push(node.type));
    expect(types.slice(-3)).toEqual(['atrule', 'rule', 'comment']);
  });

  it('stops the walk when the callback returns false', () => {
    const { root } = walked(CODE);
    const seen: string[] = [];
    const done = root.walk((node) => {
      seen.push(node.type);
      return node.type === 'comment' ? false : undefined;
    });
    expect(done).toBe(false);
    expect(seen).toEqual(['rule', 'comment']);
  });

  it.each([
    ['no such comment', '.a\n  top: 0 // note\n'],
    ['the name of a command inside a comment', `.a\n  top: 0 // see ${OFF}\n`],
    ['a longer word', `.a\n  top: 0 // ${OFF}s\n`],
    ['a class in commented code', '// .a\n//   top: 0\n// .btn-disable\n//   top: 0\n'],
    ['a parent selector in commented code', '// .a\n//   &-disable\n//   top: 0\n'],
    ['a placeholder in commented code', '// .a\n// %x-enable\n'],
    ['an id in commented code', '// .a\n// #x-enable .b\n'],
  ])('keeps the walk of sass-parser in a file with %s', (_name, code) => {
    const { root } = walked(code);
    expect(Object.hasOwn(root, 'walk')).toBe(false);
  });
});

/** The parser of `stylelint-config-recommended-scss`. Stylelint on its tree is the reference. */
const postcssScss = createRequire(createRequire(import.meta.url).resolve('stylelint-scss'))(
  'postcss-scss',
) as stylelint.CustomSyntax;

/**
 * Lints one text and lists what its disable comments do.
 *
 * @param code - The source
 * @param syntax - The syntax of the source
 * @returns The reports as `line rule`, and each range as `rule start-end description`
 */
async function effect(code: string, syntax: stylelint.CustomSyntax) {
  const { results } = await stylelint.lint({
    code,
    config: {
      customSyntax: syntax,
      rules: { [HEX]: true, 'length-zero-no-unit': true },
      reportNeedlessDisables: true,
      reportUnscopedDisables: true,
      reportDescriptionlessDisables: true,
    },
  });
  const { warnings, parseErrors, _postcssResult } = results[0]!;
  expect(parseErrors).toEqual([]);
  return {
    reports: warnings.map(({ line, rule }) => `${line} ${rule}`),
    ranges: Object.entries(_postcssResult!.stylelint.disabledRanges).flatMap(([rule, ranges]) =>
      ranges.map(({ start, end, strictStart, strictEnd, description }) =>
        [rule, start, end, strictStart, strictEnd, description].join(' '),
      ),
    ),
  };
}

const NEXT = `stylelint-disable-next-line ${HEX}`;
const START = `stylelint-disable ${HEX}`;
const END = `stylelint-enable ${HEX}`;

describe('disable comments after code', () => {
  // Each SCSS text has the lines of the Sass text. Inside a selector or a value the SCSS comment is
  // a block comment: Stylelint counts a `//` comment there one line too far.
  it.each([
    [
      'disable-next-line after a declaration',
      `.a\n  top: 0 // ${NEXT}\n  color: #ggg\n  color: #ggg\n`,
      `.a {\n  top: 0; // ${NEXT}\n  color: #ggg;\n  color: #ggg;\n}`,
      ['4 color-no-invalid-hex', '2 --report-descriptionless-disables'],
    ],
    [
      'disable-next-line after a selector',
      `.a // ${NEXT}\n  color: #ggg\n`,
      `.a { // ${NEXT}\n  color: #ggg;\n}`,
      ['1 --report-descriptionless-disables'],
    ],
    [
      'disable-next-line in a list of selectors',
      `.a, // ${NEXT}\n.b\n  color: #ggg\n`,
      `.a, /* ${NEXT} */\n.b {\n  color: #ggg;\n}`,
      [
        '3 color-no-invalid-hex',
        '1 --report-needless-disables',
        '1 --report-descriptionless-disables',
      ],
    ],
    [
      'disable-next-line after an include',
      `.a\n  @include b // ${NEXT}\n  color: #ggg\n`,
      `.a {\n  @include b; // ${NEXT}\n  color: #ggg;\n}`,
      ['2 --report-descriptionless-disables'],
    ],
    [
      'disable-next-line in a map',
      `$m: (a: 1, // ${NEXT}\n  b: 2)\n.a\n  color: #ggg\n`,
      `$m: (a: 1, /* ${NEXT} */\n  b: 2);\n.a {\n  color: #ggg;\n}`,
      [
        '4 color-no-invalid-hex',
        '1 --report-needless-disables',
        '1 --report-descriptionless-disables',
      ],
    ],
    [
      'disable-next-line at the end of a value on several lines',
      `$m: (a: 1,\n  b: 2) // ${NEXT}\n$c: #ggg\n`,
      `$m: (a: 1,\n  b: 2); // ${NEXT}\n$c: #ggg;\n`,
      ['2 --report-descriptionless-disables'],
    ],
    [
      'disable and enable',
      `.a\n  top: 0 // ${START}\n  color: #ggg\n  top: 1 // ${END}\n  color: #ggg\n`,
      `.a {\n  top: 0; // ${START}\n  color: #ggg;\n  top: 1; // ${END}\n  color: #ggg;\n}`,
      ['5 color-no-invalid-hex', '2 --report-descriptionless-disables'],
    ],
    [
      'disable for every rule, in a block comment',
      `.a /* stylelint-disable -- legacy */\n  color: #ggg\n  top: 0px /* stylelint-enable */\n  top: 0px\n`,
      `.a { /* stylelint-disable -- legacy */\n  color: #ggg;\n  top: 0px; /* stylelint-enable */\n  top: 0px;\n}`,
      ['4 length-zero-no-unit', '1 --report-unscoped-disables'],
    ],
    [
      'enable for one of two rules',
      `// stylelint-disable ${HEX}, length-zero-no-unit -- a\n.a\n  top: 0px // ${END}\n  color: #ggg\n  top: 0px\n`,
      `// stylelint-disable ${HEX}, length-zero-no-unit -- a\n.a {\n  top: 0px; // ${END}\n  color: #ggg;\n  top: 0px;\n}`,
      ['4 color-no-invalid-hex', '1 --report-needless-disables'],
    ],
    [
      'disable on the last line, with no line break',
      `.a\n  color: #ggg // ${START} -- legacy`,
      `.a {\n  color: #ggg; // ${START} -- legacy\n}`,
      [],
    ],
    [
      'a description that goes on below',
      `.a\n  top: 0 // ${NEXT} -- one\n  // two\n  //three\n  color: #ggg\n`,
      `.a {\n  top: 0; // ${NEXT} -- one\n  // two\n  //three\n  color: #ggg;\n}`,
      [],
    ],
    [
      'a description after another comment, with the name of a command',
      `.a\n  // note\n  top: 0 // ${NEXT} -- one\n  // as stylelint-disable\n  color: #ggg\n`,
      `.a {\n  // note\n  top: 0; // ${NEXT} -- one\n  // as stylelint-disable\n  color: #ggg;\n}`,
      [],
    ],
    [
      'a comment below a block comment',
      `.a\n  top: 0 /* ${NEXT} -- one */\n  // two\n  color: #ggg\n`,
      `.a {\n  top: 0; /* ${NEXT} -- one */\n  // two\n  color: #ggg;\n}`,
      ['4 color-no-invalid-hex', '2 --report-needless-disables'],
    ],
    [
      'a description that starts below',
      `.a // ${NEXT}\n  // -- one\n  color: #ggg\n`,
      `.a { // ${NEXT}\n  // -- one\n  color: #ggg;\n}`,
      [],
    ],
    [
      'a description of disable-line that goes on below',
      `.a\n  color: #ggg // ${OFF} ${HEX} -- one\n  // two\n`,
      `.a {\n  color: #ggg; // ${OFF} ${HEX} -- one\n  // two\n}`,
      [],
    ],
    [
      'a description before another disable comment',
      `.a\n  top: 0 // ${NEXT} -- one\n  // ${START} -- two\n  color: #ggg\n`,
      `.a {\n  top: 0; // ${NEXT} -- one\n  // ${START} -- two\n  color: #ggg;\n}`,
      ['2 --report-needless-disables'],
    ],
    [
      'a comment below with no description above',
      `.a\n  top: 0 // ${NEXT}\n  // two\n  color: #ggg\n`,
      `.a {\n  top: 0; // ${NEXT}\n  // two\n  color: #ggg;\n}`,
      [
        '4 color-no-invalid-hex',
        '2 --report-needless-disables',
        '2 --report-descriptionless-disables',
      ],
    ],
    [
      'a comment after an empty line',
      `.a\n  top: 0 // ${NEXT} -- one\n\n  // two\n  color: #ggg\n`,
      `.a {\n  top: 0; // ${NEXT} -- one\n\n  // two\n  color: #ggg;\n}`,
      ['5 color-no-invalid-hex', '2 --report-needless-disables'],
    ],
    [
      'a block comment below',
      `.a\n  top: 0 // ${NEXT} -- one\n  /* two */\n  color: #ggg\n`,
      `.a {\n  top: 0; // ${NEXT} -- one\n  /* two */\n  color: #ggg;\n}`,
      ['4 color-no-invalid-hex', '2 --report-needless-disables'],
    ],
    [
      'a comment below, outside of the block',
      `.a\n  top: 0 // ${NEXT} -- one\n// two\n$b: #ggg\n`,
      `.a {\n  top: 0; // ${NEXT} -- one\n} // two\n$b: #ggg;\n`,
      ['4 color-no-invalid-hex', '2 --report-needless-disables'],
    ],
    [
      'a comment below the description, outside of the block',
      `.a\n  top: 0 // ${NEXT} -- one\n  // two\n// three\n$b: #ggg\n`,
      `.a {\n  top: 0; // ${NEXT} -- one\n  // two\n} // three\n$b: #ggg;\n`,
      ['5 color-no-invalid-hex', '2 --report-needless-disables'],
    ],
    [
      'a comment below an empty rule, which SCSS closes first',
      `.a\n  .b // ${NEXT} -- one\n  // two\n  color: #ggg\n`,
      `.a {\n  .b { // ${NEXT} -- one\n  } // two\n  color: #ggg;\n}`,
      ['4 color-no-invalid-hex', '2 --report-needless-disables'],
    ],
    [
      'the comments inside a string and a URL',
      `$a: "// ${START}"\n$b: url(//stylelint-disable)\n$c: #ggg // note // ${START}\n`,
      `$a: "// ${START}";\n$b: url(//stylelint-disable);\n$c: #ggg; // note // ${START}\n`,
      ['3 color-no-invalid-hex'],
    ],
  ])('reads %s as Stylelint does in SCSS', async (_name, sass, scss, expected) => {
    const found = await effect(sass, customSyntax);
    expect(found).toEqual(await effect(scss, postcssScss));
    expect(found.reports).toEqual(expected);
  });

  // SCSS joins no comments in a value or a selector, and the description then hides the next line.
  it.each([
    ['a map', `$m: (a: 1, // ${NEXT} -- one\n  // two\n  //three\n  b: f(#ggg))\n`],
    ['a map, on lines of its own', `$m: (\n  // ${NEXT} -- one\n  // two\n  b: f(#ggg))\n`],
    ['a selector list', `.a, // ${NEXT} -- one\n// two\n.b\n  color: #ggg\n`],
  ])('reads a description that goes on below in %s', async (_name, code) => {
    const lines = code.split('\n');
    const next = lines.map((line) => line.includes('//')).lastIndexOf(true) + 2;
    const { ranges } = await effect(code, customSyntax);
    expect(ranges).toHaveLength(1);
    expect(ranges[0]).toMatch(new RegExp(`^${HEX} ${next} ${next} true true one\ntwo`));
  });

  it('ends a description in a map at a line with a value', async () => {
    const code = `$m: (a: 1, // ${NEXT} -- one\n  b: 2, // two\n  c: 3)\n`;
    expect((await effect(code, customSyntax)).ranges).toEqual([`${HEX} 2 2 true true one`]);
  });

  it('reads a description below with CRLF', async () => {
    const code = `.a\n  top: 0 // ${NEXT} -- one\n  // two\n\n  color: #ggg\n`;
    const { ranges } = await effect(code.replaceAll('\n', '\r\n'), customSyntax);
    expect(ranges).toEqual([`${HEX} 4 4 true true one\ntwo`]);
  });

  it('reads a line without `//` as a part of the comment above it', async () => {
    const code = `.a\n  top: 0 // ${NEXT} -- one\n  // two\n     three\n  color: #ggg\n`;
    const { ranges, reports: found } = await effect(code, customSyntax);
    expect(ranges).toEqual([`${HEX} 5 5 true true one\ntwo\nthree`]);
    expect(found).toEqual([]);
  });

  it('gives the error of Stylelint for a second disable and for an enable alone', async () => {
    expect(await reports(`$a: 1 // ${START}\n$b: 1 // ${START}\n`)).toEqual(['2:CssSyntaxError']);
    expect(await reports(`$a: 1 // ${END}\n`)).toEqual(['1:CssSyntaxError']);
  });

  it('follows the prefix of configurationComment', async () => {
    const code = `$a: 1 // lint-disable ${HEX}\n$b: #ggg\n`;
    expect(await reports(code, { configurationComment: 'lint' })).toEqual([]);
    expect(await reports(code)).toEqual([`2:${HEX}`]);
  });
});

describe('disable comments in a group of `//` lines', () => {
  const NEEDLESS = '--report-needless-disables';
  const HEX_AT = (line: number) => `${line} ${HEX}`;
  const reason = ' -- why';

  // A text with no block is the same in Sass and in SCSS, apart from the semicolon.
  it.each([
    ['disable-next-line on the second line', `// note\n// ${NEXT}${reason}\n$x: #ggg\n`, []],
    ['disable-next-line on the third line', `// a\n// b\n// ${NEXT}${reason}\n$x: #ggg\n`, []],
    ['disable on the second line', `// note\n// ${START}${reason}\n$x: #ggg\n$y: #ggg\n`, []],
    [
      'disable and enable',
      `// a\n// ${START}${reason}\n$x: #ggg\n// b\n// ${END}\n$y: #ggg\n`,
      [HEX_AT(6)],
    ],
    [
      'disable-line, which names its own line',
      `// note\n// ${OFF} ${HEX}${reason}\n$x: #ggg\n`,
      [`2 ${NEEDLESS}`, HEX_AT(3)],
    ],
    [
      'a command that is not on the last line',
      `// a\n// ${NEXT}\n// b\n$x: #ggg\n`,
      [HEX_AT(4), `2 --report-descriptionless-disables`, `2 ${NEEDLESS}`],
    ],
    [
      'a command on the first line, with a note below',
      `// ${START}\n// b\n$x: #ggg\n`,
      [`1 --report-descriptionless-disables`],
    ],
    [
      'two commands',
      `// ${START}${reason}\n// stylelint-disable-next-line length-zero-no-unit${reason}\n$x: #ggg 0px\n`,
      [`2 ${NEEDLESS}`],
    ],
    [
      'two commands after a note',
      `// a\n// ${START}${reason}\n// ${END}\n// ${NEXT}${reason}\n$x: #ggg\n$y: #ggg\n`,
      [`2 ${NEEDLESS}`, HEX_AT(6)],
    ],
    ['a description below', `// a\n// ${NEXT} -- one\n// two\n// three\n$x: #ggg\n`, []],
    ['a description that starts below', `// a\n// ${NEXT}\n// -- one\n$x: #ggg\n`, []],
    ['a description below the first line', `// ${NEXT} -- one\n// two\n$x: #ggg\n`, []],
    ...[
      're-enable when the token is gone',
      'auto-disable is on',
      'enable it again later',
      'disable it later',
      'stylelint-disable: docs',
      'stylelint-disabled is no command',
      'other-disable x',
    ].map((text): [string, string, string[]] => [
      `a description line that starts with "${text}"`,
      `// ${NEXT} -- one\n// ${text}\n$x: #ggg\n$a: 1 // ${NEXT} -- one\n// ${text}\n$x: #ggg\n`,
      [],
    ]),
    [
      'a block comment with its description on the second line',
      `/* ${NEXT}\n   -- one */\n$x: #ggg\n/* ${START}\n   -- two\n */\n$x: #ggg\n`,
      [],
    ],
    [
      'a block comment with its rules on the second line',
      `/* stylelint-disable\n   ${HEX} -- one */\n$x: #ggg\n`,
      [],
    ],
    [
      'a gap in the description',
      `// ${NEXT} -- one\n\n// two\n$x: #ggg\n`,
      [`1 ${NEEDLESS}`, HEX_AT(4)],
    ],
    ['the name of a command in a sentence', `// a\n// see ${NEXT}\n$x: #ggg\n`, [HEX_AT(3)]],
    ['a third slash', `// a\n/// ${NEXT}\n$x: #ggg\n`, [HEX_AT(3)]],
    ['a command in a block comment', `/* a\n   // ${NEXT}\n   // b */\n$x: #ggg\n`, [HEX_AT(4)]],
    [
      'a command below a command after code',
      `$a: 1 // ${START} -- one\n// two\n// ${END}\n$x: #ggg\n`,
      [HEX_AT(4), `1 ${NEEDLESS}`],
    ],
  ])('%s: the same as in SCSS, at the root and in a block', async (_name, code, expected) => {
    const scss = code.replace(/^(\$.*?)( \/\/.*)?$/gm, '$1;$2');
    const found = await effect(code, customSyntax);
    // A description on several lines keeps the `\r` of its line breaks.
    const plain = ({ reports: lines, ranges }: typeof found) => ({
      lines,
      ranges: ranges.map((range) => range.replaceAll('\r', '')),
    });
    const crlf = code.replaceAll('\n', '\r\n');
    for (const variant of [`\uFEFF${code}`, crlf, `\uFEFF${crlf}`]) {
      expect(plain(await effect(variant, customSyntax))).toEqual(plain(found));
    }
    expect(found).toEqual(await effect(scss, postcssScss));
    expect([...found.reports].sort()).toEqual([...expected].sort());

    const block = (text: string) => text.replace(/^(?=.)/gm, '  ');
    const nested = await effect(`.a\n${block(code)}`, customSyntax);
    expect(nested).toEqual(await effect(`.a {\n${block(scss)}}\n`, postcssScss));
    expect(nested.reports).toHaveLength(expected.length);
  });

  it('reads the last line of a file and CRLF', async () => {
    const code = `$x: #ggg\n// a\n// ${START}`;
    expect((await effect(code, customSyntax)).ranges).toEqual([
      expect.stringMatching(`^${HEX} 3 `),
    ]);
    const crlf = `// a\n// ${NEXT} -- one\n// two\n$x: #ggg\n`.replaceAll('\n', '\r\n');
    expect((await effect(crlf, customSyntax)).ranges).toEqual([`${HEX} 4 4 true true one\ntwo`]);
    const two = `// ${START}\r\n// ${END}\r\n$x: #ggg\r\n`;
    expect((await effect(two, customSyntax)).ranges).toEqual([`${HEX} 1 2 true true `]);
  });

  it.each([1, 2, 3, 4])(
    'reads a line without `//` as a part of the command above it, %i spaces deeper',
    async (count) => {
      const below = `${' '.repeat(count)}two\n$x: #ggg\n`;
      const code = `// ${NEXT} -- one\n${below}// a\n// ${NEXT} -- one\n${below}`;
      expect((await effect(code, customSyntax)).reports).toEqual([]);
    },
  );

  it('ends a description at an empty line before a line without `//`', async () => {
    const code = `// ${NEXT} -- one\n\n   two\n$x: #ggg\n`;
    expect((await effect(code, customSyntax)).ranges).toEqual([`${HEX} 2 2 true true one`]);
  });

  it('counts disable-next-line from the last line of its rules', async () => {
    const code = `// a\n// stylelint-disable-next-line\n   ${HEX}\n$x: #ggg\n`;
    expect((await effect(code, customSyntax)).ranges).toEqual([`${HEX} 4 4 true true `]);
  });

  it('reads the rules of a command on a line without `//`', async () => {
    const rules = `// stylelint-disable\n   length-zero-no-unit,\n   ${HEX}`;
    for (const code of [`${rules} -- one\n$x: #ggg\n`, `// a\n${rules} -- one\n$x: #ggg\n`]) {
      const { reports: found, ranges } = await effect(code, customSyntax);
      expect(found).toEqual([expect.stringContaining('needless')]);
      expect(ranges).toContainEqual(expect.stringMatching(`^${HEX} .* one$`));
    }
  });

  it('reads the rules of a command below a line with `--`', async () => {
    const code = `// a -- b\n// stylelint-disable\n     ${HEX} -- one\n$x: #ggg\n`;
    expect((await effect(code, customSyntax)).ranges).toEqual([
      expect.stringMatching(`^${HEX} .* one$`),
    ]);
  });

  it.each(['', '\uFEFF'])('names the column of a command on a later line (%j)', async (mark) => {
    const code = `${mark}.a\n  // a\n  // ${NEXT} -- one\n  top: 0\n`;
    const { results } = await lint(code, { reportNeedlessDisables: true });
    expect(results[0]!.warnings).toMatchObject([{ line: 3, column: 3 }]);
  });

  it('passes the node of the tree for a command alone', () => {
    const { root, nodes } = walked(`// ${START}\n$x: 1 // ${END}\n`);
    expect(nodes[0]).toBe(root.first);
  });

  it('keeps each comment of the tree for the rules', () => {
    const code = `// a\n// ${NEXT}\n$x: 1\n// ${START}\n// b\n$y: 1\n`;
    const { root, nodes } = walked(code);
    const texts: string[] = [];
    root.walkComments((comment) => void texts.push(comment.text));
    expect(texts).toEqual([`a\n${NEXT}`, `${START}\nb`]);
    expect(root.nodes.map(({ type }) => type)).toEqual(['comment', 'decl', 'comment', 'decl']);
    // `walk` shows each line to Stylelint in place of a group with a command.
    expect(nodes.map((node) => (node as Comment).text ?? node.type)).toEqual([
      'a',
      NEXT,
      'decl',
      START,
      'b',
      'decl',
    ]);
  });
});

describe('insertDisableComments', () => {
  /**
   * Describes each node of a tree with the line of its start.
   *
   * @param code - The text of a block
   * @returns One text for each node, with one dash for each level
   */
  const shape = (code: string): string[] => {
    const nodes: string[] = [];
    insertDisableComments(sass.parse(code)).walk((node) => {
      let level = '';
      for (let up = node.parent; up && up.type !== 'root'; up = up.parent) level += '-';
      const { type, source } = node as unknown as postcss.ChildNode;
      nodes.push(`${level}${type} ${source!.start!.line}`);
    });
    return nodes;
  };

  it('puts a comment after its statement, or first in the block of its header', () => {
    expect(
      shape('.a // stylelint-disable x\n  top: 0 // stylelint-enable x\n.b\n  top: 0\n'),
    ).toEqual(['rule 1', '-comment 1', '-decl 2', '-comment 2', 'rule 3', '-decl 4']);
  });

  it('keeps a comment in the clause of its line', () => {
    const code = '@if $a\n  $b: 0 // stylelint-disable-line\n@else\n  $b: 1\n';
    expect(shape(code)).toEqual(['atrule 1', '-decl 2', '-comment 2', 'atrule 1', '-decl 4']);
  });

  it('gives each line of a group its own comment', () => {
    expect(shape('// why\n// stylelint-disable x\n.a\n  top: 0\n')).toEqual([
      'comment 1',
      'comment 2',
      'rule 3',
      '-decl 4',
    ]);
  });

  it('writes the space before a comment, which tells that it shares its line with code', () => {
    const root = insertDisableComments(sass.parse('.a // stylelint-disable-line\n  top: 0\n'));
    expect((root.first as unknown as postcss.Rule).first!.raws.before).toBe(' ');
  });

  it('keeps a group in the block that holds it, below a deeper block', () => {
    const code = '.a\n  .b\n    top: 0\n  // why\n  // stylelint-disable-next-line x\n  left: 0\n';
    expect(shape(code)).toEqual([
      'rule 1',
      '-rule 2',
      '--decl 3',
      '-comment 4',
      '-comment 5',
      '-decl 6',
    ]);
  });

  it('puts a comment after a rule with no block, so the rule stays empty', () => {
    const code = '.a // stylelint-disable-line x\n.b\n  top: 0\n';
    expect(shape(code)).toEqual(['rule 1', 'comment 1', 'rule 2', '-decl 3']);
  });

  it('puts a comment in @charset first, because the tree leaves @charset out', () => {
    const code = '@charset /* stylelint-disable x */ "utf-8"\n.a\n  top: 0\n';
    expect(shape(code)).toEqual(['comment 1', 'rule 2', '-decl 3']);
  });

  it('leaves a tree with no command as it is', () => {
    expect(shape('// a\n// b\n.a // c\n  top: 0\n')).toEqual(['comment 1', 'rule 3', '-decl 4']);
  });
});
