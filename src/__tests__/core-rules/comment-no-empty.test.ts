import { describe, it, expect } from 'vitest';
import recommended from '../../recommended.js';
import { SASS_CONSTRUCTS, lintSass } from './lint.js';

const RULE = 'comment-no-empty';
const rules = { [RULE]: true };

describe('comment-no-empty on .sass', () => {
  it('reports an empty // comment and an empty /* */ comment', async () => {
    const { problems } = await lintSass('a\n  //\n  top: 0\n/* */\nb\n  top: 0\n', rules);
    expect(problems.map(({ rule, line }) => ({ rule, line }))).toEqual([
      { rule: RULE, line: 2 },
      { rule: RULE, line: 4 },
    ]);
  });

  it('reports an empty comment at the top level and one with spaces alone', async () => {
    const { problems } = await lintSass('//\na\n  top: 0\n  //   \n  left: 0\n', rules);
    expect(problems.map(({ line }) => line)).toEqual([1, 4]);
  });

  it.each([
    ['a // comment with text', '// note\na\n  top: 0\n'],
    ['a /* */ comment with text', '/* note */\na\n  top: 0\n'],
    [
      'a /// documentation comment',
      '/// Doubles a number.\n@function double($n)\n  @return $n * 2\n',
    ],
    ['a // comment of several lines', '// one\n// two\na\n  top: 0\n'],
    [
      'a stylelint command',
      'a\n  // stylelint-disable-next-line length-zero-no-unit\n  top: 0px\n',
    ],
  ])('accepts %s', async (_name, code) => {
    const { problems } = await lintSass(code, rules);
    expect(problems).toEqual([]);
  });

  // Known limit, and no wanted behaviour: sass-parser joins the `//` lines of a block into one
  // comment on LF, and gives one comment per line on CRLF. So the blank `//` line of a block is
  // an empty comment on CRLF alone.
  it('known limit: reports the blank // line of a comment block on CRLF, and stays silent on LF', async () => {
    const block = '// Title\n//\n// Body\na\n  top: 0\n';
    const onLf = await lintSass(block, rules);
    const onCrlf = await lintSass(block.replaceAll('\n', '\r\n'), rules);
    expect(onLf.problems).toEqual([]);
    expect(onCrlf.problems.map(({ rule, line }) => ({ rule, line }))).toEqual([
      { rule: RULE, line: 2 },
    ]);
  });

  it('stays silent on Sass constructs', async () => {
    const { problems, invalidOptions } = await lintSass(SASS_CONSTRUCTS, rules);
    expect(invalidOptions).toEqual([]);
    expect(problems).toEqual([]);
  });

  // stylelint-config-recommended-scss turns on the scss counterpart of this rule.
  it('is on in recommended', () => {
    expect(recommended.rules).toHaveProperty(RULE, true);
  });
});
