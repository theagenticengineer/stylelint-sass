/**
 * The parentheses after a name. sass-parser writes `params` again, as `size($w)` for `=size ($w)`
 * and as `box` for `+box()`, so this reads the source text.
 */
import { characterAfter } from './lines.js';
import { withoutCommentText } from './source.js';

/**
 * The name of a mixin or a function, with its namespace, as the source of a pattern. The space
 * after an escape such as `\28 ` is a part of the name when the name goes on.
 */
export const NAME = String.raw`(?:\\(?:[\da-f]{1,6}(?:\s(?![\s(]))?|[^])|[^\s\\(){};])+`;

/**
 * Finds the parenthesis after a head, when the white space before it breaks the option.
 *
 * A parenthesis on the line after a `//` comment breaks no option, because the line break ends the
 * comment.
 *
 * @param text - The text of a statement
 * @param head - The pattern of the text before the parenthesis, from the start of the statement
 * @param primary - `"always"` for one space, `"never"` for no space
 * @returns The index of the parenthesis, or `null`
 *
 * @example
 * ```ts
 * misplacedParenthesis('=size ($w)', /^=\w+/, 'never'); // 6
 * misplacedParenthesis('=size($w)', /^=\w+/, 'never'); // null
 * ```
 */
export function misplacedParenthesis(
  text: string,
  head: RegExp,
  primary: 'always' | 'never',
): number | null {
  const match = head.exec(withoutCommentText(text));
  const parenthesis = match && characterAfter(text, match[0].length, '(');
  if (!parenthesis || parenthesis.followsLineComment) return null;
  return parenthesis.before === (primary === 'always' ? ' ' : '') ? null : parenthesis.index;
}
