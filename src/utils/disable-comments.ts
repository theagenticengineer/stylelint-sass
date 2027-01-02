/**
 * The disable comments of Stylelint for sass-parser trees.
 *
 * Stylelint reads its disable comments from the comment nodes of the tree, with one
 * `root.walk()` before the rules run. sass-parser has no node for a comment that follows code on
 * its line, and it joins the `//` lines below each other in one node. So `stylelint-disable-line`,
 * `stylelint-disable-next-line`, `stylelint-disable` and `stylelint-enable` had no effect after
 * code, and on each line of a group but the first.
 *
 * The tree stays as sass-parser built it. The `walk` of the root passes each such comment to the
 * callback too, as a node outside the tree, in source order. A group with a command gives its place
 * to one node for each line, as in SCSS. `walkComments()`, `nodes`, `next()` and `prev()` never show
 * these nodes, so the rules that check comments and empty lines read the same tree as before.
 *
 * In a `<style>` block the comments go in the tree, because postcss-html never calls the `walk` of
 * the root.
 */
import type { Comment, Container, ChildNode as PostcssNode } from 'postcss';
import { sass, type Root } from 'sass-parser';
import { clauseRange } from './clauses.js';
import { commentRanges, nodeText } from './source.js';

/**
 * One of the four commands at the start of a comment. Stylelint reads the prefix, which a
 * configuration can change. The name of a selector, such as `.btn-disable`, is no command.
 */
const COMMAND = /^[^\s.#%&]\S*-(?:disable(?:-next-line|-line)?|enable)(?!\S)/;

/** The callback of `walk`. */
type Visitor = (node: PostcssNode, index: number) => false | void;

/** A comment as SCSS has it: a block comment, or one `//` with its text. */
interface Written {
  /** The text without its marks. */
  text: string;
  /** The offset of its first mark. */
  start: number;
  /** The offset after it. */
  end: number;
  /** `true` for a block comment. */
  isBlock: boolean;
  /** The node of the tree that holds the comment. */
  node?: Comment;
  /** `true` for a deeper line with no `//`, which belongs to the comment above it. */
  isRest?: boolean;
}

/**
 * Finds the place of a node in the text of its file. sass-parser counts a byte order mark in its
 * offsets, and PostCSS takes the mark out of the text.
 *
 * @param node - A node of the tree
 * @returns The offsets of its start and its end
 */
function placeOf(node: PostcssNode): { start: number; end: number } {
  const { input, start, end } = node.source!;
  const shift = input.hasBOM ? 1 : 0;
  return { start: start!.offset - shift, end: end!.offset - shift };
}

/**
 * Splits a comment node of sass-parser into the comments of its lines, as SCSS has them.
 *
 * @param node - A comment node of the tree
 * @returns One entry for each line that holds text, or one for a block comment
 */
function commentsOf(node: Comment): Written[] {
  const source = nodeText(node);
  const place = placeOf(node);
  if (source.startsWith('/*')) {
    const text = source.slice(2).replace(/\*\/$/, '');
    return [{ text: text.trim(), ...place, isBlock: true, node }];
  }
  const comments: Written[] = [];
  let offset = place.start;
  for (const line of source.split('\n')) {
    const text = line.trim();
    const start = offset + line.length - line.trimStart().length;
    const end = start + text.length;
    const isRest = !text.startsWith('//');
    if (text) {
      const content = isRest ? text : text.slice(2).trim();
      comments.push({ text: content, start, end, isBlock: false, node, isRest });
    }
    offset += line.length + 1;
  }
  return comments;
}

/**
 * Joins each line with no `//` with the comment above it, because it can go on with the rules of a
 * command. After `--` it stays a comment, as each other line of a description. The next command
 * ends the description.
 *
 * @param group - The comments below each other
 * @returns The comments
 */
function withRest(group: Written[]): Written[] {
  const joined: Written[] = [];
  let hasDescription = false;
  for (const comment of group) {
    const last = joined.at(-1);
    if (comment.isRest && last && !hasDescription) {
      last.text += `\n${comment.text}`;
      last.end = comment.end;
    } else {
      joined.push(comment);
    }
    if (COMMAND.test(comment.text)) hasDescription = false;
    hasDescription ||= comment.text.includes('--');
  }
  return joined;
}

/** The comments that Stylelint cannot read from the tree. */
interface FoundComments {
  /** The comments in source order, each with its place in the source. */
  comments: Comment[];
  /** The nodes of the tree that give their place to some of these comments. */
  replaced: ReadonlySet<unknown>;
}

/**
 * Builds the comment nodes that SCSS has and the tree lacks: each comment that can be a command,
 * and the comments around it. `next()` of such a node gives the comment below, so Stylelint
 * itself decides what a command is and where its description ends.
 *
 * @param root - The root of the sass-parser tree
 * @returns The comments, and the nodes of the tree that they replace
 */
function findComments(root: Root): FoundComments {
  const { input } = root.source!;
  const comments: Comment[] = [];
  const replaced = new Set<unknown>();
  // Most files hold no command, and this check saves the search for their comments.
  if (!/-(?:dis|en)able/.test(input.css)) return { comments, replaced };

  // The comments with a node go: the lines of such a comment are no code, so a quote there
  // opens no string.
  let code = input.css;
  const written: Written[] = [];
  root.walkComments((node) => {
    const comment = node as unknown as Comment;
    const { start, end } = placeOf(comment);
    written.push(...commentsOf(comment));
    code = code.slice(0, start) + code.slice(start, end).replace(/[^\r\n]/g, ' ') + code.slice(end);
  });
  for (const [start, to] of commentRanges(code)) {
    const text = code.slice(start, to).trimEnd();
    const isBlock = text.startsWith('/*');
    const content = text.slice(2, isBlock ? -2 : undefined).trim();
    written.push({ text: content, start, end: start + text.length, isBlock });
  }
  written.sort((a, b) => a.start - b.start);

  /**
   * Tells whether a comment stands below another one, in the same block and with no code between.
   *
   * @param above - A comment
   * @param below - The next comment of the file
   * @returns `true` when SCSS has them as neighbours
   */
  const goesOn = (above: Written, below: Written | undefined): boolean => {
    if (!below) return false;
    if (!/^\s*$/.test(input.css.slice(above.end, below.start))) return false;
    if (above.node) return above.node === below.node || above.node.next() === below.node;
    if (!below.node) return true;
    // After a nested block, the comment belongs to a block around the one above.
    return !(below.node.prev() as { nodes?: unknown[] } | undefined)?.nodes;
  };

  const position = (offset: number) => {
    const { line, col } = input.fromOffset(offset)!;
    return { offset, line, column: col };
  };
  for (let from = 0, to = 1; from < written.length; from = to++) {
    while (goesOn(written[to - 1]!, written[to])) to++;
    const group = withRest(written.slice(from, to));
    if (!group.some(({ text }) => COMMAND.test(text))) continue;
    // Stylelint reads a comment on one line from the tree.
    if (group.length === 1 && group[0]!.node?.text === group[0]!.text) continue;
    const nodes = group.map(({ text, start, end, isBlock, node }) => {
      if (node) replaced.add(node);
      const comment = sass.parse('//').first as unknown as Comment;
      comment.parent = undefined;
      comment.text = text;
      // The mark of postcss-scss for `//`. Stylelint joins the comments that carry it.
      if (!isBlock) Object.assign(comment.raws, { inline: true });
      comment.source = { input, start: position(start), end: position(end) };
      return comment;
    });
    nodes.forEach((comment, index) => (comment.next = () => nodes[index + 1]));
    comments.push(...nodes);
  }
  return { comments, replaced };
}

/**
 * Puts the disable comments of a `<style>` block in the tree, each after the statement or in the
 * block that it follows, as SCSS has them. postcss-html walks from the file to the statements of
 * the block and leaves out the `walk` of its root, so {@link showDisableComments} has no effect
 * there.
 *
 * @param root - The root of the sass-parser tree of the block
 * @returns The same root
 *
 * @example
 * ```ts
 * // color: #ggg // stylelint-disable-line color-no-invalid-hex
 * insertDisableComments(root).nodes.map((node) => node.type); // ['decl', 'comment']
 * ```
 */
export function insertDisableComments(root: Root): Root {
  const { comments, replaced } = findComments(root);
  if (comments.length === 0) return root;
  const statements: PostcssNode[] = [];
  root.walk((node) => void statements.push(node as unknown as PostcssNode));
  // An `@else` has the place of its `@if`. The range of its header is read here, because the rules
  // read it later and a comment between the two would end the chain.
  const starts = statements.map((node) => {
    const { start } = placeOf(node);
    if (node.type !== 'atrule' || node.name !== 'else') return start;
    return start + clauseRange(node as never).index;
  });
  let above: PostcssNode | undefined;
  let next = 0;
  for (const comment of comments) {
    const { offset } = comment.source!.start!;
    // Stylelint finds a comment that shares its line with code by the text before it.
    comment.raws.before = /\s*$/.exec(root.source!.input.css.slice(0, offset))![0];
    while (next < starts.length && starts[next]! <= offset) {
      above = statements[next++];
    }
    if (!above) {
      (root as unknown as Container).prepend(comment);
    } else if ('nodes' in above && above.nodes?.length) {
      above.prepend(comment);
    } else {
      above.after(comment);
    }
    above = comment;
  }
  for (const node of replaced) (node as Comment).remove();
  return root;
}

/**
 * Lets `root.walk()` pass each disable comment that follows code on its line, and each one in a
 * group of `//` lines.
 *
 * @param root - The root of the sass-parser tree
 * @returns The same root
 *
 * @example
 * ```ts
 * // color: #ggg // stylelint-disable-line color-no-invalid-hex
 * showDisableComments(root).walk((node) => node.type); // 'decl', then 'comment'
 * ```
 */
export function showDisableComments(root: Root): Root {
  const { comments, replaced } = findComments(root);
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
      if (passBefore(node.source?.start ? placeOf(node).start : -1) === false) return false;
      return replaced.has(node) ? undefined : callback(node, index);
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
