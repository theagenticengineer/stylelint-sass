/**
 * The private members of a file and their uses. A member is a variable, a function, a mixin or a
 * placeholder, and a name that starts with `-` or `_` is private.
 *
 * The uses come from the source text of each statement, with its comments hidden. A name in a place
 * that a rule does not know is a use too, so a doubt gives no report.
 */
import type { AtRule, ChildNode, Node, Root, Rule } from 'postcss';
import { isAtRule, isDeclaration, isRule } from './ast.js';
import { clauseRange } from './clauses.js';
import { isCssFunction } from './css-functions.js';
import { interpolationEnd } from './interpolation.js';
import { hasSassImport, sassName } from './modules.js';
import { unescapeIdentifier } from './patterns.js';
import { hasRawValue, hideQuoted } from './raw-text.js';
import { commentRanges, nodeText, ownText, textBeforeChildren } from './source.js';

/** The kinds of members that a file can define. */
type Kind = 'variable' | 'function' | 'mixin' | 'placeholder';

/** A private member, at its first definition. */
export interface PrivateMember {
  /** The statement that defines it. */
  node: ChildNode;
  /** The name as the author wrote it, with the `$` or the `%`. */
  written: string;
  /** The index of the name in the text of the statement. */
  index: number;
}

/**
 * An escape, past its backslash. The digits have one reading alone, because a pattern that can share
 * them with the letters of a name takes a time that grows with each escape.
 */
const ESCAPED = String.raw`(?:(?:[\da-fA-F]{6}|[\da-fA-F]{1,5}(?![\da-fA-F]))\s?|[^\n\r\f\da-fA-F])`;

/** The first character of a private name: a hyphen or an underscore, also as an escape. */
const FIRST = String.raw`(?:\\?[-_]|\\(?:0{4}(?:2[dD]|5[fF])|0{0,3}(?:2[dD]|5[fF])(?![\da-fA-F]))\s?)`;

/** A private name: its first character, then letters, digits and escapes. */
const NAME = String.raw`${FIRST}(?:[\w-]|[^\0-\x7f]|\\${ESCAPED})*`;

/** A private variable. */
const VARIABLE = new RegExp(String.raw`\$(${NAME})`, 'g');

/** The name of a private variable, at the start of its declaration. */
const OWN_NAME = new RegExp(String.raw`^\$${NAME}`);

/** The name `$_`, which takes the result of a call that runs for its effect. */
const DISCARD = /^\$[-_]+$/;

/** A call of a private function. Sass reads `a-f(1)` as one longer name. */
const CALL = new RegExp(String.raw`(?<![\w\\-]|[^\0-\x7f])(${NAME})\(`, 'g');

/** A private placeholder. */
const PLACEHOLDER = new RegExp(`%(${NAME})`, 'g');

/** A string that holds a private name and nothing else. */
const NAME_IN_STRING = new RegExp(String.raw`(["'])(${NAME})\1`, 'g');

/** The header of a private function or a private mixin. */
const DEFINITION = new RegExp(String.raw`^(?:@(?:function|mixin)\s+|=\s*)(${NAME})`);

/** The header of an include of a private mixin. */
const INCLUDE = new RegExp(String.raw`^(?:@include\s+|\+)(${NAME})`);

/** A call of a Sass function that takes the name of a member, up to its first argument. */
const TAKES_NAME =
  /(?<![\w\\-]|[^\0-\x7f])(call|(?:get|(?:global-)?variable|function|mixin)[-_](?:exists|function|mixin))\(\s*(?:\$(?:name|function)\s*:\s*)?/g;

/** A first argument that is a whole name, with or without quotes. */
const WHOLE_NAME = /(?:"[\w-]*"|'[\w-]*'|([-\w]+))\s*[,)]/y;

/** A call of `get-function()`, at the start of a value. */
const GET_FUNCTION = /(?:[\w-]+\.)?get[-_]function\(/y;

/** A variable of the file, at the start of an argument. */
const ONE_VARIABLE = /\$([\w-]+)/y;

/** The name and the colon of a variable. */
const ASSIGNMENT = /^\$([\w-]+)\s*:\s*/;

/** A nested selector that adds a suffix to the one around it, such as `&-icon` or `#{&}__icon`. */
const SUFFIX = /&(?:\s*\})?(?:[\w\\-]|[^\0-\x7f]|#\{)/;

/**
 * Tells whether an interpolation computes a selector from `&`, such as `#{& + "-icon"}`. The `&` can
 * stand in an inner interpolation, as in `#{"#{&}" + "-icon"}`.
 *
 * @param text - The text of a statement
 * @returns `true` for an interpolation that holds `&` and something else
 */
function computesSuffix(text: string): boolean {
  for (let open = text.indexOf('#{'); open !== -1; ) {
    const close = interpolationEnd(text, open);
    const content = text.slice(open + 2, close - 1).trim();
    if (content !== '&' && content.includes('&')) return true;
    open = text.indexOf('#{', close);
  }
  return false;
}

/**
 * Hides the comments of a statement. Every index stays the same. Sass evaluates an interpolation in
 * a `/* *\/` comment that it writes to the CSS, so the interpolation stays.
 *
 * @param text - The source text of a statement
 * @returns The text with spaces in place of the comments
 */
function evaluatedText(text: string): string {
  let evaluated = '';
  for (const [start, end] of commentRanges(text)) {
    evaluated += text.slice(evaluated.length, start);
    const comment = text.slice(start, end);
    for (let at = 0; at < comment.length; at = evaluated.length - start) {
      const open = comment.startsWith('/*') ? comment.indexOf('#{', at) : -1;
      const close = open === -1 ? comment.length : interpolationEnd(comment, open);
      evaluated += ' '.repeat((open === -1 ? close : open) - at);
      if (open !== -1) evaluated += comment.slice(open, close);
    }
  }
  return evaluated + text.slice(evaluated.length);
}

/**
 * Reads what Sass evaluates in a statement, without the statements of its block.
 *
 * @param node - A statement or a comment
 * @returns The text, with spaces in place of the comments
 */
function statementText(node: ChildNode): string {
  // `//` is a part of a raw value and of `url-prefix(http://a)`, so those texts hide nothing.
  if (isDeclaration(node)) {
    const text = ownText(node);
    return hasRawValue(node) ? text : evaluatedText(text);
  }
  if (isAtRule(node) && /^-moz-document$/i.test(node.name)) return textBeforeChildren(node);
  if (isAtRule(node) && /^(?:if|else)$/.test(node.name)) {
    // sass-parser gives the text of the whole chain to each clause.
    const { index, endIndex } = clauseRange(node);
    return evaluatedText(nodeText(node).slice(index, endIndex));
  }
  if (isRule(node) || isAtRule(node)) return evaluatedText(textBeforeChildren(node));
  const comment = nodeText(node);
  // A `//` comment goes on in each deeper line, with no mark there.
  return comment.startsWith('//') ? '' : evaluatedText(comment);
}

/**
 * Builds the key of a member. Sass reads `-` and `_` as one character, except in a placeholder.
 *
 * @param kind - The kind of the member
 * @param name - The name, without `$` or `%`
 * @returns One text for all the spellings of the name
 */
function keyOf(kind: Kind, name: string): string {
  const plain = unescapeIdentifier(name);
  return `${kind} ${kind === 'placeholder' ? plain : sassName(plain)}`;
}

/** Reads the private members of one file, and the names that the file uses. */
class Symbols {
  /** The members by key, in source order. */
  readonly #defined = new Map<string, PrivateMember>();

  /** The key of each name with a use. */
  readonly #used = new Set<string>();

  /** The kinds that a computed name can reach. */
  readonly #open = new Set<Kind>();

  /** The key of each statement that defines a variable, a function or a mixin. */
  readonly #owners = new WeakMap<Node, string>();

  /** The placeholders that the file extends, without their `%`. */
  readonly #extended = new Set<string>();

  /** `true` when a nested selector adds a suffix to the one around it, or can add one. */
  #hasSuffix = false;

  /** The variables that `call()` runs, and the ones that hold something else than a function. */
  readonly #called = new Set<string>();
  readonly #unclear = new Set<string>();

  /** The variables that hold the result of `get-function()`. */
  readonly #functions = new Set<string>();

  /**
   * Adds the definition of a member. The first place stays.
   *
   * @param kind - The kind of the member
   * @param name - The name, without `$` or `%`
   * @param member - The place of the definition
   */
  #define(kind: Kind, name: string, member: PrivateMember): void {
    const key = keyOf(kind, name);
    if (!this.#defined.has(key)) this.#defined.set(key, member);
    if (kind !== 'placeholder') this.#owners.set(member.node, key);
  }

  /**
   * Adds a use of a member. A use inside the definition of the member is none.
   *
   * @param kind - The kind of the member
   * @param name - The name, without `$` or `%`
   * @param node - The statement that holds the name
   */
  #use(kind: Kind, name: string, node: Node): void {
    const key = keyOf(kind, name);
    if (this.#used.has(key)) return;
    for (let around: Node | undefined = node; around; around = around.parent) {
      if (this.#owners.get(around) === key) return;
    }
    this.#used.add(key);
  }

  /**
   * Reads the placeholders of a selector. One in a string, an interpolation or a pseudo-class is a
   * use, and one with an interpolated name has an unknown name.
   *
   * @param rule - A rule
   * @param text - Its selector
   */
  #readSelector(rule: Rule, text: string): void {
    const hidden = hideQuoted(text);
    let depth = 0;
    let at = 0;
    for (const { 0: written, 1: name, index } of text.matchAll(PLACEHOLDER)) {
      for (; at < index; at++) depth += Number(hidden[at] === '(') - Number(hidden[at] === ')');
      if (hidden[index] !== '%' || depth > 0) this.#use('placeholder', name!, rule);
      else if (!text.startsWith('#{', index + written.length)) {
        this.#define('placeholder', name!, { node: rule, written, index });
      }
    }
  }

  /**
   * Reads the member that the header of an at-rule defines or uses.
   *
   * @param atRule - The statement of the header
   * @param text - The name of the at-rule and its parameters
   */
  #readHeader(atRule: AtRule, text: string): void {
    const { name: kind } = atRule;
    // A parameter and the variable of a loop take any value.
    const bound = /^(?:function|mixin|each)$/.test(kind)
      ? text
      : /(?<![\w-])using\s*\(.*/s.exec(text)?.[0];
    for (const [, name] of bound?.matchAll(/\$([\w-]+)/g) ?? []) this.#unclear.add(sassName(name!));
    if (kind === 'function' || kind === 'mixin') {
      const match = DEFINITION.exec(text);
      if (!match || isCssFunction(atRule)) return;
      const written = match[1]!;
      this.#define(kind, written, {
        node: atRule,
        written,
        index: match[0].length - written.length,
      });
    } else if (kind === 'include') {
      const name = INCLUDE.exec(text)?.[1];
      if (name) this.#use('mixin', name, atRule);
    } else if (kind === 'extend') {
      if (text.includes('#{')) this.#open.add('placeholder');
      for (const [, name] of text.matchAll(PLACEHOLDER)) {
        this.#extended.add(unescapeIdentifier(name!));
      }
    }
  }

  /**
   * Reads the calls of the Sass functions that take the name of a member as a string.
   *
   * @param node - The statement that holds the text
   * @param text - The text of the statement
   */
  #readNames(node: ChildNode, text: string): void {
    for (const [, , name] of text.matchAll(NAME_IN_STRING)) {
      for (const kind of ['variable', 'function', 'mixin'] as const) this.#use(kind, name!, node);
    }
    for (const { 0: call, 1: caller, index } of text.matchAll(TAKES_NAME)) {
      const kind = (/variable|mixin/.exec(caller!)?.[0] ?? 'function') as Kind;
      for (const pattern of [WHOLE_NAME, ONE_VARIABLE, GET_FUNCTION]) {
        pattern.lastIndex = index + call.length;
      }
      const argument = WHOLE_NAME.exec(text);
      if (argument?.[1]) this.#use(kind, argument[1], node);
      if (argument) continue;
      const variable = caller === 'call' ? ONE_VARIABLE.exec(text)?.[1] : undefined;
      if (variable) this.#called.add(sassName(variable));
      else if (caller !== 'call' || !GET_FUNCTION.test(text)) this.#open.add(kind);
    }
  }

  /**
   * Reads what a variable holds: a function value, or anything else.
   *
   * @param text - The text of a declaration
   */
  #readAssignment(text: string): void {
    const match = ASSIGNMENT.exec(text);
    if (!match) return;
    GET_FUNCTION.lastIndex = match[0].length;
    const names = GET_FUNCTION.test(text) ? this.#functions : this.#unclear;
    names.add(sassName(match[1]!));
  }

  /**
   * Tells whether a use can reach a member through a name that Sass computes.
   *
   * @param key - The key of the member
   * @returns `true` when the file leaves a doubt
   */
  #isReachable(key: string): boolean {
    const [kind, name] = key.split(' ') as [Kind, string];
    if (this.#open.has(kind)) return true;
    if (kind === 'function') {
      // `call()` of Dart Sass 1 takes the name of a function too.
      return [...this.#called].some(
        (variable) => this.#unclear.has(variable) || !this.#functions.has(variable),
      );
    }
    // `&-icon` inside `%-card` makes the placeholder `%-card-icon`, and so does a name from `&`.
    return (
      kind === 'placeholder' &&
      this.#hasSuffix &&
      [...this.#extended].some((extended) => extended.startsWith(name))
    );
  }

  /**
   * Tells whether a statement can add a suffix to the selector around it. A value or an argument
   * hands `&` on, and another statement can add the suffix, as in `$self: &` and `#{$self}-icon`.
   *
   * @param node - A statement or a comment
   * @param text - Its text
   * @returns `true` for a selector with a suffix, and for `&` in an expression
   */
  #addsSuffix(node: ChildNode, text: string): boolean {
    if (!isRule(node) && !(isAtRule(node) && node.name === 'at-root')) return text.includes('&');
    // Sass joins a suffix after a comment: `&/* title */-title`. After an interpolation the comment
    // is a space: `#{&}/* title */-title`.
    let joined = textBeforeChildren(node);
    for (const [start, end] of [...commentRanges(joined)].reverse()) {
      joined = joined.slice(0, start) + (joined[start - 1] === '}' ? ' ' : '') + joined.slice(end);
    }
    return SUFFIX.test(joined) || computesSuffix(joined);
  }

  /**
   * Reads one statement.
   *
   * @param node - The next statement or comment of the file
   */
  read(node: ChildNode): void {
    const text = statementText(node);
    const own = isDeclaration(node) ? OWN_NAME.exec(text)?.[0] : undefined;
    if (own && !DISCARD.test(own)) {
      this.#define('variable', own.slice(1), { node, written: own, index: 0 });
    }
    if (isDeclaration(node)) this.#readAssignment(text);
    this.#hasSuffix ||= this.#addsSuffix(node, text);
    if (isRule(node)) this.#readSelector(node, text);
    else for (const [, name] of text.matchAll(PLACEHOLDER)) this.#use('placeholder', name!, node);
    if (isAtRule(node)) this.#readHeader(node, text);
    for (const [, name] of text.matchAll(VARIABLE)) this.#use('variable', name!, node);
    for (const [, name] of text.matchAll(CALL)) this.#use('function', name!, node);
    this.#readNames(node, text);
  }

  /**
   * Lists the members with no use.
   *
   * @returns The members, in source order
   */
  unused(): PrivateMember[] {
    return [...this.#defined]
      .filter(([key]) => !this.#used.has(key) && !this.#isReachable(key))
      .map(([, member]) => member);
  }
}

/**
 * Finds the private members that a file defines and never uses. A file with an `@import` of a Sass
 * file shares its private members, so the answer is empty there.
 *
 * @param root - The root of the tree
 * @returns Each member at its first definition, in source order
 *
 * @example
 * ```ts
 * // $-gap: 8px
 * unusedPrivateMembers(root); // [{ node, written: '$-gap', index: 0 }]
 * ```
 */
export function unusedPrivateMembers(root: Root): PrivateMember[] {
  if (hasSassImport(root)) return [];
  const symbols = new Symbols();
  root.walk((node) => symbols.read(node));
  return symbols.unused();
}
