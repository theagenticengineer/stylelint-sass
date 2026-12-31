/**
 * `stylelint-disable-line` comments for sass-parser trees.
 *
 * Stylelint reads its disable comments from the comment nodes of the tree, with one
 * `root.walk()` before the rules run. sass-parser has no node for a comment that follows code on
 * its line, so a `stylelint-disable-line` comment there had no effect.
 *
 * The tree stays as sass-parser built it. The `walk` of the root passes each such comment to the
 * callback too, as a node outside the tree, in source order. `walkComments()`, `nodes`, `next()`
 * and `prev()` never show it, so the rules that check comments and empty lines read the same tree
 * as before.
 */
import type { Comment, ChildNode as PostcssNode } from 'postcss';
import { sass, type Root } from 'sass-parser';
import { commentRanges } from './source.js';

/** The start of the comment. A configuration can name another prefix than `stylelint`. */
const DISABLE_LINE = /^\/[/*]\s*[\w-]+-disable-line(?![\w-])/;

/** The callback of `walk`. */
type Visitor = (node: PostcssNode, index: number) => false | void;

/**
 * Builds a node for each `stylelint-disable-line` comment that the tree has no node for.
 *
 * @param root - The root of the sass-parser tree
 * @returns The comments in source order, each with its place in the source
 */
function findComments(root: Root): PostcssNode[] {
  const { input } = root.source!;
  if (!/-disable-line(?![\w-])/.test(input.css)) return [];
  // The comments with a node go: the lines of such a comment are no code, so a quote there
  // opens no string.
  let code = input.css;
  root.walkComments((comment) => {
    const { start, end } = comment.source!;
    code =
      code.slice(0, start!.offset) +
      code.slice(start!.offset, end!.offset).replace(/[^\r\n]/g, ' ') +
      code.slice(end!.offset);
  });
  return commentRanges(code)
    .map(([start, end]) => ({ start, end, text: code.slice(start, end).trimEnd() }))
    .filter(({ text }) => DISABLE_LINE.test(text))
    .map(({ start, text }) => {
      // The text goes in after the parse, because sass-parser reads a `#{` in a block comment.
      const isBlock = text.startsWith('/*');
      const comment = sass.parse(isBlock ? '/* */' : '//').first as unknown as Comment;
      comment.text = text.slice(2, isBlock ? -2 : undefined).trim();
      comment.parent = undefined;
      const position = (offset: number) => {
        const { line, col } = input.fromOffset(offset)!;
        return { offset, line, column: col };
      };
      comment.source = { input, start: position(start), end: position(start + text.length) };
      return comment;
    });
}

/**
 * Lets `root.walk()` pass each `stylelint-disable-line` comment at the end of a line.
 *
 * @param root - The root of the sass-parser tree
 * @returns The same root
 *
 * @example
 * ```ts
 * // color: #ggg // stylelint-disable-line color-no-invalid-hex
 * showDisableLineComments(root).walk((node) => node.type); // 'decl', then 'comment'
 * ```
 */
export function showDisableLineComments(root: Root): Root {
  const comments = findComments(root);
  if (comments.length === 0) return root;
  const target = root as unknown as { walk(callback: Visitor): false | undefined };
  const walkTree = target.walk.bind(root);

  const walk = (callback: Visitor): false | undefined => {
    let next = 0;
    /**
     * Passes the comments that start before an offset.
     *
     * @param offset - The start of the next node of the tree
     * @returns `false` when the callback stops the walk
     */
    const passBefore = (offset: number): false | undefined => {
      while (next < comments.length && comments[next]!.source!.start!.offset < offset) {
        if (callback(comments[next++]!, -1) === false) return false;
      }
      return undefined;
    };
    const done = walkTree((node, index) => {
      if (passBefore(node.source?.start?.offset ?? 0) === false) return false;
      return callback(node, index);
    });
    return done === false ? false : passBefore(Infinity);
  };
  const walkComments = (callback: Visitor): false | undefined =>
    walkTree((node, index) => (node.type === 'comment' ? callback(node, index) : undefined));

  // Own properties that no loop over the root lists, so a clone of the root has none of them.
  const hidden = { configurable: true, writable: true, enumerable: false };
  Object.defineProperty(root, 'walk', { ...hidden, value: walk });
  Object.defineProperty(root, 'walkComments', { ...hidden, value: walkComments });
  return root;
}
