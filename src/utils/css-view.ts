/**
 * The CSS view: a plain PostCSS tree built from a sass-parser tree, for rules that check
 * properties and values with the core Stylelint rules.
 *
 * The view holds what CSS has and leaves out what Sass alone has:
 *
 * - A child of a nested property carries its full name: `size` under `font:` is `font-size`.
 * - A nested property parent with a value stays, and one with children alone goes.
 * - The value is the source text, so `color: red` stays `red`. A comment and a line break inside
 *   the value are spaces of the same length, so an index in the value is an index in the source.
 * - `!important` is read from the source and set on the declaration.
 * - A Sass variable stays out. A declaration with an interpolated name leaves a mark with a name
 *   of its own, so the declarations around it stay apart for a rule that reads neighbors.
 * - Each rule and each CSS at-rule with a block is mirrored, so a block keeps its own declarations.
 * - A Sass at-rule with a block, such as `@mixin`, `@include`, `@if` or `@each`, becomes a rule
 *   with the selector `&`. A core rule reads a declaration under an at-rule that it does not know
 *   as a descriptor, and skips it. Inside a nested property, such a block keeps the name of the
 *   property: `family` under `@if` under `font:` is `font-family`.
 * - The view has a source text of its own: one line for each declaration, `name:value`. So the
 *   line of a core report names the declaration, and its column is an index in that line. A
 *   block spans the lines of its declarations.
 * - A declaration in a mixin body or in the content block of an include is marked, because it
 *   can land in `@font-face`, `@page` or another at-rule that takes descriptors.
 * - Such a declaration also carries each name that it takes inside a nested property, when the
 *   file includes its mixin there: `family` in a mixin that `font:` includes is `font-family`.
 *   The view holds the first of its names that is a property. A mixin that the file includes only
 *   inside nested properties gives the joined names first.
 */
import type { AtRule, ChildNode, Container, Declaration, Input, Result, Root, Rule } from 'postcss';
import stylelint from 'stylelint';
import { isProperty } from './descriptors.js';
import { declarationText, type DeclarationText } from './source.js';

/** Where a declaration of the view comes from. */
export interface Origin {
  /** The declaration in the sass-parser tree. */
  declaration: Declaration;
  /** The full property name that the view holds, such as `font-size`. */
  name: string;
  /** The name, the value and `!important` as the author wrote them. */
  text: DeclarationText;
  /**
   * `true` in a mixin body and in the content block of an include, with no style rule and no CSS
   * at-rule between. The including place decides whether the name is a property or a descriptor.
   */
  descriptorPlace: boolean;
  /**
   * Each full name that the declaration can take. The names that it takes in the file come first,
   * and the name in its own block is always one of them. `family` in a mixin that the file
   * includes under `font:` has `font-family` and `family`.
   */
  names: string[];
}

/**
 * The block that holds a declaration, as far as Sass can move it to another place:
 *
 * - `plain`: a style rule, a CSS at-rule or the root. The declaration stays there.
 * - `mixin`: the body of a mixin of the file. It lands where the mixin is included.
 * - `content`: the content block of an include. It lands where the mixin has `@content`.
 */
type Scope =
  | { kind: 'plain' }
  | { kind: 'mixin'; name: string }
  | { kind: 'content'; of: string; outer: Scope };

/** The scope of a declaration that stays where it is written. */
const PLAIN: Scope = { kind: 'plain' };

/**
 * Drops each repeated prefix, and keeps the first 16. Mixins that include each other can make
 * more prefixes than a file has lines.
 *
 * @param prefixes - The prefixes of a mixin body or of a content block
 * @returns The different prefixes, in the same order
 */
const distinct = (prefixes: string[]): string[] => [...new Set(prefixes)].slice(0, 16);

/**
 * Reads the name of a mixin from the params of `@mixin` or `@include`. Sass reads `_` as `-`.
 *
 * @param params - The params, such as `m($a)` or `lib.m using ($slide)`
 * @returns The name, such as `m` or `lib.m`
 */
const mixinName = (params: string): string =>
  (/^[^\s(]+/.exec(params.trim())?.[0] ?? '').replace(/_/g, '-');

/**
 * Joins two parts of a property name.
 *
 * @param prefix - The first part, or `''`
 * @param name - The second part, or `''`
 * @returns The parts with a `-` between them, or the part that is not empty
 */
const join = (prefix: string, name: string): string =>
  prefix && name ? `${prefix}-${name}` : prefix || name;

/**
 * Finds the mixin whose body holds a scope, also through the content block of an include.
 *
 * @param scope - A scope
 * @returns The name of the mixin, or `undefined` outside every mixin
 */
function mixinOf(scope: Scope): string | undefined {
  if (scope.kind === 'content') return mixinOf(scope.outer);
  return scope.kind === 'mixin' ? scope.name : undefined;
}

/** A place that gives prefixes to a mixin: an `@include` of it, or an `@content` in its body. */
interface Place {
  /** The name of the mixin. */
  mixin: string;
  /** The block that holds the place. */
  scope: Scope;
  /** The full name of the nested property around the place, or `''`. */
  prefix: string;
}

/** For each mixin that has a place, the prefixes that its places give. */
type Found = Map<string, string[]>;

/**
 * Reads places until no mixin gains a prefix.
 *
 * Mixins can include each other, in every order. So a place is read again when a mixin that it
 * depends on gains a prefix. A mixin holds 16 prefixes at most, so the search ends.
 *
 * @param places - The places
 * @param mixinsOf - Lists the mixins that the prefixes of a scope depend on
 * @param read - Lists the prefixes of a scope, from the prefixes found so far
 * @returns For each mixin that has a place, its prefixes
 */
function settle(
  places: Place[],
  mixinsOf: (scope: Scope) => string[],
  read: (scope: Scope, found: Found) => string[],
): Found {
  const found: Found = new Map(places.map(({ mixin }) => [mixin, []]));
  const readers = new Map<string, Place[]>();
  for (const place of places) {
    for (const mixin of new Set(mixinsOf(place.scope))) {
      const list = readers.get(mixin);
      if (list) list.push(place);
      else readers.set(mixin, [place]);
    }
  }
  // A `Set` in a loop gives an entry that the loop adds again.
  const queue = new Set(places);
  for (const place of queue) {
    queue.delete(place);
    const before = found.get(place.mixin)!;
    const own = read(place.scope, found).map((outer) => join(outer, place.prefix));
    const after = distinct([...before, ...own]);
    if (after.length === before.length) continue;
    found.set(place.mixin, after);
    for (const reader of readers.get(place.mixin) ?? []) queue.add(reader);
  }
  return found;
}

/**
 * Finds the prefixes that the declarations of a mixin body or of a content block take.
 *
 * @param includes - Each include of a mixin by its plain name
 * @param contents - Each `@content` in the body of a mixin
 * @param open - `true` adds the place outside every nested property to each mixin and to each
 * content block, because another file can put it there
 * @returns A function that lists the prefixes of a scope, with `''` first when the scope has it
 */
function landings(includes: Place[], contents: Place[], open: boolean): (scope: Scope) => string[] {
  /**
   * Lists the prefixes of a mixin. A mixin with no place in the file takes none.
   *
   * @param mixin - The name of the mixin
   * @param found - The prefixes found so far
   * @returns The prefixes, with `''` first when the mixin has it
   */
  const ofMixin = (mixin: string, found: Found): string[] => {
    const prefixes = found.get(mixin);
    return open || !prefixes || prefixes.includes('')
      ? distinct(['', ...(prefixes ?? [])])
      : prefixes;
  };
  /**
   * Lists the prefixes of a scope inside the body of the mixin that holds it.
   *
   * @param scope - A scope
   * @param found - The prefixes of each `@content` found so far
   * @returns The prefixes
   */
  const inside = (scope: Scope, found: Found): string[] =>
    scope.kind === 'content'
      ? distinct(
          inside(scope.outer, found).flatMap((outer) =>
            ofMixin(scope.of, found).map((own) => join(outer, own)),
          ),
        )
      : [''];
  const receivers = (scope: Scope): string[] =>
    scope.kind === 'content' ? [scope.of, ...receivers(scope.outer)] : [];
  const contentPrefixes = settle(contents, receivers, inside);

  const landing = (scope: Scope, found: Found): string[] => {
    const mixin = mixinOf(scope);
    const outside = mixin === undefined ? [''] : ofMixin(mixin, found);
    const own = inside(scope, contentPrefixes);
    return distinct(outside.flatMap((outer) => own.map((prefix) => join(outer, prefix))));
  };
  const mixinPrefixes = settle(includes, (scope) => [mixinOf(scope) ?? []].flat(), landing);
  return (scope) => landing(scope, mixinPrefixes);
}

/** A CSS view of a `.sass` file. */
export interface CssView {
  /** The plain PostCSS tree. */
  root: Root;
  /**
   * Finds the source of a node of the view.
   *
   * @param node - A node that a core rule reported
   * @returns The origin, or `undefined` for a node that is no declaration of this view
   */
  origin(node: unknown): Origin | undefined;
  /**
   * Finds the source of the declaration on a line of the view text.
   *
   * @param line - A line of a core report
   * @returns The origin of the declaration on that line, or `undefined`
   */
  originAtLine(line: number | undefined): Origin | undefined;
}

/** A report of a core rule on a declaration of the view. */
export interface CoreReport {
  /** The message of the core rule, with the name of the core rule at its end. */
  text: string;
  /**
   * The index in the value where the report starts. The value of the view and the value of the
   * source have the same length, so it is an index in `origin.text.value` too. `undefined` when
   * the report sits outside the value.
   */
  valueStart?: number;
  /** The index in the value where the report ends, when the core rule gives one. */
  valueEnd?: number;
}

/**
 * The Sass at-rules that hold style declarations. Each one becomes a `&` rule in the view.
 */
export const SASS_BLOCK_AT_RULES: ReadonlySet<string> = new Set([
  'mixin',
  'include',
  'content',
  'if',
  'else',
  'each',
  'for',
  'while',
  'at-root',
]);

/** The Sass at-rules that keep the place of the block around them. */
const CONTROL_AT_RULES: ReadonlySet<string> = new Set(['if', 'else', 'each', 'for', 'while']);

/** A sass-parser node, which names its Sass kind. */
type SassNode = ChildNode & { sassType?: string };

/**
 * Builds the CSS view of a sass-parser tree.
 *
 * The nodes are made with the PostCSS copy that Stylelint runs on, taken from the result. A
 * consumer can hold two copies of PostCSS, and a core rule reads nodes of its own copy.
 *
 * @param root - The root of the sass-parser tree
 * @param result - The PostCSS result of the Stylelint run
 * @param readValue - Gives the text of each value in the view, of the same length as the source
 * @returns The view, with a way back from each of its declarations to the source
 *
 * @example
 * ```ts
 * const view = buildCssView(root, result);
 * view.root.first; // the plain PostCSS rule of the first Sass rule
 * ```
 */
export function buildCssView(
  root: Root,
  result: Result,
  readValue: (value: string, name: string) => string = (value) => value,
): CssView {
  // A new processor of the same PostCSS copy, with no plugin: the processor of the result can
  // hold Stylelint itself, when Stylelint runs as a PostCSS plugin.
  const Processor = result.processor.constructor as new () => Result['processor'];
  const template = new Processor().process('a{b:c}@d{}', { from: undefined }).root;
  const [ruleTemplate, atRuleTemplate] = template.nodes as [Rule, AtRule];
  const declarationTemplate = ruleTemplate.first as Declaration;
  const origins = new WeakMap<object, Origin>();
  const declarations: Declaration[] = [];
  /** The number of declarations with an interpolated name. */
  let marks = 0;
  /** Each declaration that Sass can move, with its scope. */
  const movable: { declaration: Declaration; scope: Scope }[] = [];
  /** Each include of a mixin by its plain name. */
  const includes: Place[] = [];
  /** Each `@content` in the body of a mixin. */
  const contents: Place[] = [];
  const view = template.clone({ nodes: [] });

  /**
   * Makes a block of the view. Its place comes later, from the lines of its declarations.
   *
   * @param node - The new node
   * @returns The same node, with no source yet
   */
  function placeless<T extends Rule | AtRule>(node: T): T {
    node.source = undefined;
    return node;
  }

  /**
   * Copies the children of a block into a block of the view.
   *
   * @param from - A block of the sass-parser tree
   * @param to - The block of the view that receives the copies
   * @param prefix - The full name of the nested property that holds the children, or `''`
   * @param scope - The block that Sass can move, with the declarations of `from`
   */
  function copy(from: Container, to: Container, prefix: string, scope: Scope): void {
    from.each((child: SassNode) => {
      if (child.type === 'decl') {
        if (child.sassType !== 'decl') return;
        const text = declarationText(child);
        if (!text) {
          marks++;
          to.append(declarationTemplate.clone({ prop: `-sass-mark-${marks}`, value: '0' }));
          return;
        }
        const name = join(prefix, text.name);
        const children = (child as Declaration & { nodes?: ChildNode[] }).nodes;
        if (!children || text.value !== '') {
          const declaration = declarationTemplate.clone({
            prop: name,
            // One space for each character of a line break keeps every index of the source.
            value: readValue(text.value, name).replace(/[\r\n]/g, ' '),
            important: text.important,
          });
          const descriptorPlace = scope !== PLAIN;
          origins.set(declaration, {
            declaration: child,
            name,
            text,
            descriptorPlace,
            names: [name],
          });
          if (descriptorPlace) movable.push({ declaration, scope });
          declarations.push(declaration);
          to.append(declaration);
        }
        if (children) copy(child as unknown as Container, to, name, scope);
      } else if (child.type === 'rule') {
        const rule = placeless(ruleTemplate.clone({ selector: child.selector, nodes: [] }));
        to.append(rule);
        copy(child, rule, '', PLAIN);
      } else if (child.type === 'atrule') {
        const included = child.name === 'include' ? mixinName(child.params) : '';
        if (included) includes.push({ mixin: included, scope, prefix });
        const mixin = child.name === 'content' ? mixinOf(scope) : undefined;
        if (mixin) contents.push({ mixin, scope, prefix });
        if (!child.nodes) return;
        if (SASS_BLOCK_AT_RULES.has(child.name)) {
          const block = placeless(ruleTemplate.clone({ selector: '&', nodes: [] }));
          to.append(block);
          let inner: Scope = PLAIN;
          if (child.name === 'mixin') inner = { kind: 'mixin', name: mixinName(child.params) };
          else if (included) inner = { kind: 'content', of: included, outer: scope };
          else if (CONTROL_AT_RULES.has(child.name)) inner = scope;
          // Inside a nested property, Sass gives the declarations of the block its name.
          copy(child, block, prefix, inner);
          return;
        }
        const atRule = placeless(
          atRuleTemplate.clone({ name: child.name, params: child.params, nodes: [] }),
        );
        to.append(atRule);
        copy(child, atRule, '', PLAIN);
      }
    });
  }

  copy(root, view, '', PLAIN);

  const inFile = landings(includes, contents, false);
  const anywhere = landings(includes, contents, true);
  for (const { declaration, scope } of movable) {
    const origin = origins.get(declaration)!;
    const prefixes = new Set([...inFile(scope), ...anywhere(scope)]);
    origin.names = [...prefixes].map((prefix) => join(prefix, origin.name));
    origin.name = origin.names.find((name) => isProperty(result, name)) ?? origin.name;
    declaration.prop = origin.name;
  }

  // The view text: one line for each declaration, as PostCSS writes it.
  const lines = declarations.map((declaration) => declaration.toString());
  const InputClass = template.source!.input.constructor as new (css: string) => Input;
  const input = new InputClass(lines.join('\n'));
  let offset = 0;
  declarations.forEach((declaration, index) => {
    const { length } = lines[index]!;
    declaration.source = {
      input,
      start: { offset, line: index + 1, column: 1 },
      // PostCSS counts the end offset past the last character, and the end column on it.
      end: { offset: offset + length, line: index + 1, column: length },
    };
    offset += length + 1;
  });
  view.source = { input, start: { offset: 0, line: 1, column: 1 } };

  /**
   * Gives each block the range of its declarations in the view text. A block with no
   * declaration, and a mark, sit where the next declaration starts, with no length.
   *
   * @param block - A block of the view
   * @param next - The number of declarations before the block
   * @returns The number of declarations before the end of the block
   */
  function place(block: Container, next: number): number {
    let count = next;
    block.each((child) => {
      if (origins.has(child)) {
        count++;
        return;
      }
      const first = count;
      if (child.type !== 'decl') count = place(child as Container, count);
      const start = declarations[first]?.source?.start ?? {
        offset: input.css.length,
        line: declarations.length + 1,
        column: 1,
      };
      const end = count > first ? declarations[count - 1]!.source!.end : start;
      child.source = { input, start, end };
    });
    return count;
  }
  place(view, 0);

  return {
    root: view,
    origin: (node) => origins.get(node as object),
    originAtLine: (line) => {
      const declaration = line === undefined ? undefined : declarations[line - 1];
      return declaration && origins.get(declaration);
    },
  };
}

/** The views of the roots that the rules of one pass read. */
const views = new WeakMap<Root, CssView>();

/**
 * Returns the CSS view of a root, and builds it once for the rules of one pass.
 *
 * Stylelint starts every rule of a file in one synchronous loop, so the rules that ask in that
 * loop share one view. The view is dropped when the loop ends. A later pass on the same root,
 * after a plugin changed the tree, builds a new view.
 *
 * @param root - The root of the sass-parser tree
 * @param result - The PostCSS result of the Stylelint run
 * @returns The view of the root as it is now
 *
 * @example
 * ```ts
 * cssView(root, result) === cssView(root, result); // true, inside one synchronous run
 * ```
 */
export function cssView(root: Root, result: Result): CssView {
  let view = views.get(root);
  if (!view) {
    view = buildCssView(root, result);
    views.set(root, view);
    queueMicrotask(() => views.delete(root));
  }
  return view;
}

/** A run of a core rule on a CSS view, for a rule of the plugin. */
export interface CoreCheck {
  /** The CSS view of the file. */
  view: CssView;
  /** The name of the core rule. */
  coreRule: string;
  /** The settings of the core rule: `true`, or `[true, secondaryOptions]`. */
  settings: stylelint.ConfigRuleSettings<unknown, object>;
  /** The PostCSS result of the Stylelint run. */
  result: stylelint.PostcssResult;
  /** The name of the rule of the plugin that reports, such as `sass/property-no-unknown`. */
  ruleName: string;
}

/**
 * Runs a core Stylelint rule on a plain PostCSS tree, and hands each of its reports to a
 * callback.
 *
 * The core rule reports into a result of its own, with neutral reporting state: no error flag,
 * no quiet mode, no disable comment, no severity, no custom message and no fix. So the core run
 * writes nothing into the real result, and rules that run at the same time share nothing with
 * it. The caller reports with `utils.report`, which applies the severity, the quiet mode and
 * the disable comments once, under the name of the rule of the plugin.
 *
 * A setting that the core rule refuses reaches the user as an invalid option of the rule of the
 * plugin, and marks the file as failed, as `validateOptions` does.
 *
 * @param run - The tree, the core rule with its settings, the result and the reporting rule
 * @param callback - Called with each report of the core rule, after the core rule ends
 *
 * @example
 * ```ts
 * const run = { root: plain, coreRule: 'selector-no-invalid', settings: true, result, ruleName };
 * await runCoreRule(run, (warning) => {
 *   warning.text; // 'Invalid selector "c::before d", ... (selector-no-invalid)'
 * });
 * ```
 */
export async function runCoreRule(
  run: Omit<CoreCheck, 'view'> & { root: Root },
  callback: (warning: stylelint.Warning & { node?: unknown }) => void,
): Promise<void> {
  const { root, coreRule, settings, result, ruleName } = run;
  const data = result.stylelint;
  const isolated = {
    stylelint: {
      ...data,
      stylelintError: false,
      stylelintWarning: false,
      quiet: false,
      disabledRanges: {},
      disabledWarnings: undefined,
      ruleSeverities: {},
      customMessages: {},
      customUrls: {},
      ruleMetadata: {},
      fixersData: {},
      rangesOfComputedEditInfos: [],
      config: { ...data.config, fix: false, computeEditInfo: false },
    },
  } as unknown as stylelint.PostcssResult;
  const found: (stylelint.Warning & { node?: unknown })[] = [];
  const refused: string[] = [];
  await stylelint.utils.checkAgainstRule(
    { ruleName: coreRule, ruleSettings: settings, root, result: isolated },
    (warning) => {
      if ((warning as { stylelintType?: string }).stylelintType === 'invalidOption') {
        refused.push(warning.text);
      } else {
        found.push(warning as unknown as stylelint.Warning & { node?: unknown });
      }
    },
  );
  for (const text of refused) {
    result.warn(text.replace(`"${coreRule}"`, `"${ruleName}"`), {
      stylelintType: 'invalidOption',
    });
    data.stylelintError = true;
  }
  for (const warning of found) callback(warning);
}

/**
 * Runs a core Stylelint rule on a CSS view, and hands each of its reports to a callback.
 *
 * The core rule runs through {@link runCoreRule}, so it writes nothing into the real result.
 * The callback reports with `utils.report`, under the name of the rule of the plugin.
 *
 * @param check - The view, the core rule with its settings, the result and the reporting rule
 * @param callback - Called with the origin of each reported declaration, and the core report.
 * For a report on a block, the origin is the last declaration of the reported range
 *
 * @example
 * ```ts
 * const check = { view, coreRule: 'property-no-unknown', settings: true, result, ruleName };
 * await checkCssView(check, (origin) => {
 *   utils.report({ node: origin.declaration, message, result, ruleName });
 * });
 * ```
 */
export async function checkCssView(
  check: CoreCheck,
  callback: (origin: Origin, report: CoreReport) => void,
): Promise<void> {
  const { view, ...run } = check;
  await runCoreRule({ ...run, root: view.root }, (warning) => {
    // A report on a declaration names it. A report on a block ends with a declaration. A mark
    // has no origin, and no report.
    const mark = (warning.node as ChildNode | undefined)?.type === 'decl';
    const origin =
      view.origin(warning.node) ?? (mark ? undefined : view.originAtLine(warning.endLine));
    if (!origin) return;
    const report: CoreReport = { text: warning.text };
    if (view.origin(warning.node)) {
      // The line of the view text is `name:value`.
      const start = warning.column - 1 - (origin.name.length + 1);
      const { length } = origin.text.value;
      if (start >= 0 && start < length) {
        report.valueStart = start;
        if (warning.endLine === warning.line && warning.endColumn !== undefined) {
          report.valueEnd = Math.min(length, warning.endColumn - 1 - (origin.name.length + 1));
        }
      }
    }
    callback(origin, report);
  });
}
