/**
 * What a statement does with the variables of a file: the ones that it reads, and the ones that it
 * sets. A rule can then tell whether two statements can change their places.
 *
 * A name in a place that is not sure, such as a string, counts as read.
 */
import type { AtRule, ChildNode, Container, Declaration, Node, Root } from 'postcss';
import type {
  AnyExpression,
  ForwardRule,
  IncludeRule,
  ParameterList,
  UseRule,
  VariableDeclaration,
} from 'sass-parser';
import type stylelint from 'stylelint';
import { writtenCalls, type WrittenCall } from './calls.js';
import { withoutParentheses } from './expressions.js';
import { isCssFunction, unknownToCss } from './css-functions.js';
import { isGlobalFunction, loadedModules, sassImports, sassName } from './modules.js';
import { hasRawValue } from './raw-text.js';
import { nodeText, ownText, textBeforeChildren, withoutCommentText } from './source.js';

/** The at-rules whose block shares the variables of the block around it. */
const FLOW_CONTROL = /^(?:if|else|each|for|while)$/;

/** The functions and the mixins of Sass that take a member or a module by its name or as a value. */
const TAKES_MEMBER =
  /^(?:call|apply|(?:function|mixin|(?:global-)?variable)-exists|get-(?:function|mixin)|module-(?:functions|mixins|variables))$/;

/** The mixin and the function of Sass that run another file. */
const RUNS_FILE = /^load(?:-css)?$/;

/**
 * A variable or a call whose name has an escape, such as `$\61`, which is `$a`. One space after hex
 * digits belongs to the escape: `\66 oo()` is `foo()`.
 */
const ESCAPED = /\$[\w\u0080-\uFFFF-]*\\|\\(?:[\da-f]{1,6}\s)?[\w\u0080-\uFFFF-]*[(.]/i;

/** A variable of a module, such as `config.$gap`. */
const MODULE_VARIABLE = /(?<![\w\u0080-\uFFFF-])([\w\u0080-\uFFFF-]+)\.\$/g;

/** A function of CSS beside `url()` that Sass 1 reads as text: `url-prefix(http://a)`, `-o-url(//a)`. */
const RAW_URL = /url-prefix\(|(?<![\w-])-[a-z\d]+-url\(/i;

/** The functions of Sass that give another result in each call. */
const COUNTS = /^(?:random|unique-id)$/;

/** The expressions that hold a value as it is written, so Sass cannot stop on them. */
const PLAIN = new Set(['boolean', 'color', 'list', 'null', 'number', 'string']);

/** An at-rule of Sass that names variables: parameters, `using ( )` or the variables of a loop. */
interface Binder extends AtRule {
  parameters?: { nodes: { name: string }[] };
  using?: { nodes: { name: string }[] };
  variables?: string[];
  variable?: string;
}

/** The effects of a statement with everything that it runs. */
interface Effects {
  /** The variables that the statement names, with hyphens and with no `$`. */
  reads: Set<string>;
  /** The variables that it sets. */
  writes: Set<string>;
  /** The variables of the root that a mixin or a function of the file reads for it. */
  rootReads: Set<string>;
  /** The same for the variables that they set. */
  rootWrites: Set<string>;
  /** The functions, the mixins and the modules that it uses. */
  uses: Set<string>;
  /** The functions, the mixins and the modules that it defines or loads. */
  defines: Set<string>;
  /** Whether it reads the state of another file. */
  readsOther: boolean;
  /** Whether it can change the state of another file. */
  writesOther: boolean;
  /** Whether it calls a function that gives another result in each call. */
  counts: boolean;
  /** Whether it can leave a function. */
  returns: boolean;
  /** Whether it can stop Sass with a message of the author. */
  fails: boolean;
  /** Whether it uses a file that can read and set the variables of the root. */
  sharesRoot: boolean;
  /** Whether it is a `@content`, which runs what the caller writes. */
  holdsContent: boolean;
  /** Whether the file does not show what it runs. */
  isUnknown: boolean;
  /** The mixins and the functions of the file that it calls. */
  calls: Set<AtRule>;
}

/** The effects of a body that reach the statement which calls it. */
const SHARED_SETS = ['reads', 'writes', 'rootReads', 'rootWrites'] as const;
const SHARED_FLAGS = [
  'readsOther',
  'writesOther',
  'counts',
  'fails',
  'sharesRoot',
  'isUnknown',
] as const;

/**
 * Lists the variables that a text names. `config.$gap` is a variable of a module, so it does not
 * count.
 *
 * @param text - The text of a statement
 * @returns The names with hyphens and with no `$`
 *
 * @example
 * ```ts
 * variablesIn('$my_gap + config.$gap'); // ['my-gap']
 * ```
 */
export function variablesIn(text: string): string[] {
  const names = text.matchAll(/(?<![\w\u0080-\uFFFF-]\.)\$([\w\u0080-\uFFFF-]+)/g);
  return [...names].map(([, name]) => sassName(name!));
}

/**
 * Lists the variables that an at-rule names: its parameters, or the variables of a loop.
 *
 * @param node - A node of the tree
 * @returns The names with hyphens and with no `$`, and nothing for a node of another kind
 *
 * @example
 * ```ts
 * boundNames(root.first!); // ['my-gap'] for `=card($my_gap)`
 * ```
 */
export function boundNames(node: Node): string[] {
  if (node.type !== 'atrule') return [];
  const { parameters, using, variables = [], variable } = node as Binder;
  const names = [...(parameters?.nodes ?? []), ...(using?.nodes ?? [])].map(({ name }) => name);
  return [...names, ...variables, ...(variable ? [variable] : [])].map(sassName);
}

/**
 * Tells whether an at-rule defines a mixin or a function of Sass.
 *
 * @param node - A statement
 * @returns `false` for a function of CSS, which Sass writes to the CSS at its place
 */
function isDefinition(node: ChildNode): node is AtRule {
  return node.type === 'atrule' && /^(?:function|mixin)$/.test(node.name) && !isCssFunction(node);
}

/**
 * Gives the text of a statement with no statement below it.
 *
 * @param node - A statement
 * @returns The text, with spaces in the place of the comments that Sass leaves out. `//` is a part of
 * a raw value, of `@-moz-document` and of `url-prefix(http://a)`, so those texts hide nothing
 */
function headText(node: ChildNode): string {
  if (node.type === 'comment') {
    return (node as { sassType?: string }).sassType === 'sass-comment' ? '' : nodeText(node);
  }
  const text = node.type === 'decl' ? ownText(node) : textBeforeChildren(node);
  const isRaw =
    (node.type === 'decl' && hasRawValue(node)) ||
    (node.type === 'atrule' && node.name === '-moz-document') ||
    RAW_URL.test(text);
  return isRaw ? text : withoutCommentText(text);
}

/**
 * Tells whether a declaration sets a variable of the file.
 *
 * @param node - A statement
 * @returns `true` for `$gap: 1px`, and `false` for `config.$gap: 1px`
 *
 * @example
 * ```ts
 * isOwnVariable(root.first!); // true for `$gap: 1px`
 * ```
 */
export function isOwnVariable(node: Node): node is Declaration & VariableDeclaration {
  const { sassType, namespace } = node as unknown as VariableDeclaration;
  return sassType === 'variable-declaration' && !namespace;
}

/**
 * Lists the variables of the file around a mixin or a function that its defaults read.
 *
 * @param parameters - The list after the name of the mixin or the function
 * @returns The names with hyphens. A parameter hides its name from the defaults after it
 */
function readByDefaults({ nodes }: ParameterList): string[] {
  const hidden = new Set<string>();
  return nodes.flatMap(({ name, defaultValue }) => {
    const names = defaultValue ? variablesIn(String(defaultValue)) : [];
    const outer = names.filter((read) => !hidden.has(read));
    hidden.add(sassName(name));
    return outer;
  });
}

/**
 * Tells whether a variable can belong to the root of the file.
 *
 * @param decl - A variable declaration
 * @returns `true` at the root, in `@if` or a loop of the root, and with `!global`
 */
function isOfRoot(decl: VariableDeclaration): boolean {
  let block = (decl as unknown as Node).parent;
  while (block?.type === 'atrule' && FLOW_CONTROL.test((block as unknown as AtRule).name)) {
    block = block.parent as typeof block;
  }
  return decl.global || block?.type === 'root';
}

/**
 * Tells whether Sass can stop on a value.
 *
 * @param expression - A value
 * @param isSet - Tells whether the file sets a variable
 * @returns `false` for a value with no operation, no call, no interpolation and no unknown variable
 */
function canStop(expression: AnyExpression, isSet: (name: string) => boolean): boolean {
  const inner = withoutParentheses(expression);
  if (inner.sassType === 'variable') return !isSet(sassName(inner.variableName));
  if (!PLAIN.has(inner.sassType)) return true;
  const { nodes, text } = inner as unknown as {
    nodes?: AnyExpression[];
    text?: { nodes: unknown[] };
  };
  if (text) return text.nodes.some((part) => typeof part !== 'string');
  return Boolean(nodes?.some((node) => canStop(node, isSet)));
}

/**
 * Tells whether another file can set a variable of the root in a statement.
 *
 * @param effects - The effects of the statement
 * @returns `true` for a call of a member that shares the variables of the root
 */
function setsRoot({ sharesRoot, writesOther }: Effects): boolean {
  return sharesRoot && writesOther;
}

/**
 * Tells whether two sets share a name.
 *
 * @param some - A set
 * @param others - The other sets
 * @returns `true` for a name in `some` and in one of the others
 */
function meets(some: ReadonlySet<string>, ...others: ReadonlySet<string>[]): boolean {
  return [...some].some((name) => others.some((other) => other.has(name)));
}

/**
 * Prepares the question whether a variable can move above other statements of its block.
 *
 * @param root - The root of the sass-parser tree
 * @param result - The PostCSS result of the Stylelint run
 * @param ruleName - The name of the rule that asks
 * @returns A function that takes a variable and the statements above it, and tells whether the CSS
 * stays the same when the variable stands above them
 *
 * @example
 * ```ts
 * // .card
 * //   color: $ink
 * //   $gap: 1px
 * //   $ink: red
 * const canMoveAbove = await moveReader(root, result, 'sass/dollar-variable-first-in-block');
 * canMoveAbove(gap, [color]); // true
 * canMoveAbove(ink, [color]); // false
 * ```
 */
export async function moveReader(
  root: Root,
  result: stylelint.PostcssResult,
  ruleName: string,
): Promise<(decl: Declaration & VariableDeclaration, above: readonly ChildNode[]) => boolean> {
  const modules = loadedModules(root);
  const hasImport = sassImports(root).length > 0;
  const hasStar = modules.unnamespaced.some((url) => !url.startsWith('sass:'));

  const calls = new Map<Node, WrittenCall[]>();
  for (const call of writtenCalls(root)) {
    if (!call.isText) calls.set(call.node, [...(calls.get(call.node) ?? []), call]);
  }
  const definitions = new Map<string, AtRule[]>();
  const bodies = new Map<AtRule, Effects>();
  const givers = new Map<string, ChildNode[]>();
  root.walk((node) => {
    const names = isOwnVariable(node) ? [sassName(node.variableName)] : boundNames(node);
    names.forEach((name) => givers.set(name, [...(givers.get(name) ?? []), node]));
    if (!isDefinition(node)) return;
    const name = definedName(node);
    definitions.set(name, [...(definitions.get(name) ?? []), node]);
  });
  const known = new Map<ChildNode, Effects>();
  // A function that CSS does not have comes from another file.
  const names = [...calls.values()].flat().map(({ name }) => name);
  const plain = new Set(names.filter((name) => !name.includes('.')));
  const unknown = new Set([...(await unknownToCss(plain, result, ruleName))].map(sassName));

  /**
   * Adds the use of another file, which can read and set each variable of a module.
   *
   * @param effects - The effects of the statement
   */
  const useOther = (effects: Effects): void => {
    effects.readsOther = true;
    effects.writesOther = true;
    // With `as *`, a variable of the root can be one of the module.
    effects.sharesRoot ||= hasStar;
  };

  /**
   * Adds the use of a function or a mixin.
   *
   * @param effects - The effects of the statement
   * @param kind - The kind of the member
   * @param name - The name with hyphens and with no namespace
   * @param namespace - The namespace as the author writes it, when the use has one
   */
  const use = (
    effects: Effects,
    kind: 'function' | 'mixin',
    name: string,
    namespace: string | undefined,
  ): void => {
    const own = namespace ? undefined : definitions.get(`${kind} ${name}`);
    effects.uses.add(namespace ? `module ${namespace}` : `${kind} ${name}`);
    own?.forEach((rule) => effects.calls.add(rule));
    if (own) return;
    const isSass = namespace
      ? modules.namespaces.get(namespace)?.startsWith('sass:')
      : kind === 'function' &&
        !hasImport &&
        !hasStar &&
        (isGlobalFunction(name, modules) || !unknown.has(name));
    effects.isUnknown ||= (isSass || !namespace) && TAKES_MEMBER.test(name);
    effects.counts ||= COUNTS.test(name);
    if (isSass && !RUNS_FILE.test(name)) return;
    useOther(effects);
    // The member comes from `as *`, from `@import`, or from a file that loads this one.
    effects.sharesRoot ||= !namespace;
  };

  /**
   * Reads what the body of a mixin or of a function does for its caller. The bodies that it calls
   * stay in `calls`.
   *
   * @param rule - The `@mixin` or the `@function`
   * @returns The effects, with no parameter in `reads`
   */
  const bodyOf = (rule: AtRule): Effects => {
    const known = bodies.get(rule);
    if (known) return known;
    const body = effectsOf(rule.nodes!);
    addStatement(body, rule);
    const { parameters } = rule as AtRule & { parameters?: ParameterList };
    parameters?.nodes.forEach(({ name }) => body.reads.delete(sassName(name)));
    if (parameters) readByDefaults(parameters).forEach((name) => body.reads.add(name));
    // A body at the root sees the variables of the root alone.
    if (rule.parent === root) {
      body.reads.forEach((name) => body.rootReads.add(name));
      body.reads.clear();
      body.writes.clear();
    }
    bodies.set(rule, body);
    return body;
  };

  /**
   * Adds what the called bodies do, each one once.
   *
   * @param effects - The effects of the statement that runs the bodies
   */
  const addCalls = (effects: Effects): void => {
    // A set gives the members that the loop adds too.
    for (const rule of effects.calls) {
      const body = bodyOf(rule);
      for (const key of SHARED_SETS) body[key].forEach((name) => effects[key].add(name));
      for (const key of SHARED_FLAGS) effects[key] ||= body[key];
      // The caller writes what `@content` runs, so the statements below the caller hold it.
      body.calls.forEach((called) => effects.calls.add(called));
    }
  };

  /**
   * Adds what one statement does, with no statement below it.
   *
   * @param effects - The effects to fill
   * @param node - A statement
   */
  const addStatement = (effects: Effects, node: ChildNode): void => {
    const text = headText(node);
    const names = variablesIn(text);
    if (ESCAPED.test(text)) {
      effects.isUnknown = true;
      return;
    }
    for (const [, name] of text.matchAll(MODULE_VARIABLE)) {
      effects.readsOther = true;
      effects.sharesRoot ||= hasStar;
      effects.uses.add(`module ${name}`);
    }
    for (const { name } of calls.get(node) ?? []) {
      const [member, namespace] = name.split('.').reverse() as [string, string?];
      use(effects, 'function', sassName(member), namespace);
    }
    if (node.type === 'decl') {
      const { sassType, global, guarded } = node as Declaration & VariableDeclaration;
      if (isOwnVariable(node)) {
        const own = sassName(names.shift()!);
        effects.writes.add(own);
        if (global) effects.rootWrites.add(own);
        if (guarded) effects.reads.add(own);
      } else if (sassType === 'variable-declaration') effects.writesOther = true;
    }
    names.forEach((name) => effects.reads.add(name));
    if (node.type !== 'atrule') return;
    if (node.name === 'include') {
      const { includeName, namespace } = node as unknown as IncludeRule;
      use(effects, 'mixin', sassName(includeName), namespace);
    } else if (node.name === 'use') {
      const { namespace, useUrl } = node as unknown as UseRule;
      effects.defines.add(namespace === null ? 'every name' : `module ${namespace}`);
      if (!useUrl.startsWith('sass:')) useOther(effects);
    } else if (node.name === 'forward') {
      if (!(node as unknown as ForwardRule).forwardUrl.startsWith('sass:')) useOther(effects);
    } else if (node.name === 'return') effects.returns = true;
    else if (node.name === 'error') effects.fails = true;
    else if (node.name === 'content') effects.holdsContent = true;
    else if (node.name === 'import') effects.isUnknown ||= isSassImport(node);
  };
  const imports = new Set<Node>(sassImports(root));
  const isSassImport = (node: Node): boolean => imports.has(node);

  /**
   * Reads the effects of a list of statements.
   *
   * @param nodes - The statements
   * @returns What the statements read and set, with everything below them
   */
  const effectsOf = (nodes: readonly ChildNode[]): Effects => {
    const effects: Effects = {
      reads: new Set(),
      writes: new Set(),
      rootReads: new Set(),
      rootWrites: new Set(),
      uses: new Set(),
      defines: new Set(),
      readsOther: false,
      writesOther: false,
      counts: false,
      returns: false,
      fails: false,
      sharesRoot: false,
      holdsContent: false,
      isUnknown: false,
      calls: new Set(),
    };
    const visit = (node: ChildNode): void => {
      if (isDefinition(node)) {
        // A definition runs nothing. Its body counts where a statement calls it.
        effects.defines.add(definedName(node));
        return;
      }
      addStatement(effects, node);
      (node as Partial<Container>).nodes?.forEach((child) => visit(child as ChildNode));
    };
    nodes.forEach(visit);
    return effects;
  };
  const effectsOfOne = (node: ChildNode): Effects => {
    let effects = known.get(node);
    if (!effects) {
      effects = effectsOf([node]);
      addCalls(effects);
      known.set(node, effects);
    }
    return effects;
  };

  /**
   * Tells whether the file gives a value to a variable that a statement reads.
   *
   * @param name - The variable, with hyphens
   * @param reader - The statement
   * @returns `true` for a parameter, and for an assignment above in a block around the
   * statement
   */
  const isSet = (name: string, reader: Declaration): boolean =>
    (givers.get(name) ?? []).some((giver) => {
      const block = giver.type === 'atrule' ? giver : giver.parent;
      // A call can run before an assignment below the mixin or the function, so that one sets nothing.
      if (giver.source!.start!.offset >= reader.source!.start!.offset) return false;
      let around: Node | undefined = reader.parent;
      while (around && around !== block) around = around.parent;
      return Boolean(around);
    });

  return (decl, above) => {
    const name = sassName(decl.variableName);
    const isRoot = isOfRoot(decl);
    const value = effectsOfOne(decl);
    const stops = canStop(decl.expression, (read) => isSet(read, decl));
    if (value.isUnknown) return false;
    return above.every((node) => {
      const other = effectsOfOne(node);
      if (other.isUnknown || other.holdsContent) return false;
      if ((other.returns || other.fails) && (stops || decl.global)) return false;
      if (other.reads.has(name) || other.writes.has(name)) return false;
      if (isRoot && (other.rootReads.has(name) || other.rootWrites.has(name))) return false;
      if (meets(other.writes, value.reads, value.rootReads)) return false;
      if (meets(other.rootWrites, value.reads, value.rootReads)) return false;
      if (meets(value.rootWrites, other.rootReads, other.rootWrites, other.reads, other.writes))
        return false;
      if (meets(other.defines, value.uses)) return false;
      if (other.defines.has('every name') && value.uses.size + value.reads.size > 0) return false;
      if (other.counts && value.counts) return false;
      if (value.readsOther && other.writesOther) return false;
      if (value.writesOther && other.readsOther) return false;
      if (isRoot && other.sharesRoot) return false;
      if (value.sharesRoot && other.writes.size + other.rootWrites.size > 0) return false;
      if (setsRoot(value) && other.reads.size + other.rootReads.size > 0) return false;
      return !(setsRoot(other) && value.reads.size + value.rootReads.size > 0);
    });
  };
}

/**
 * Names the definition of a mixin or of a function.
 *
 * @param rule - The `@mixin` or the `@function`
 * @returns The kind and the name with hyphens, such as `mixin card`
 */
function definedName(rule: AtRule): string {
  // The tree of another parser has no names.
  const { functionName, mixinName } = rule as AtRule & Record<string, string | undefined>;
  return `${rule.name} ${sassName(functionName ?? mixinName ?? '')}`;
}
