import { describe, it, expect } from 'vitest';
import type { ChildNode, Comment } from 'postcss';
import postcss from 'postcss';
import stylelint from 'stylelint';
import customSyntax from '../syntax.js';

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
    expect(shown[1]!.source?.start).toEqual({ offset: 40, line: 2, column: 10 });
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

  it('keeps the walk of sass-parser in a file with no such comment', () => {
    const { root } = walked('.a\n  top: 0 // note\n');
    expect(Object.hasOwn(root, 'walk')).toBe(false);
  });
});
