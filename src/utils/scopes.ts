/**
 * The names that each scope of a stylesheet declares. A scope is the root or a block.
 */
import type { Node } from 'postcss';

/** Remembers the names of each scope, in source order. */
export class Scopes {
  /** The names that each scope holds so far. */
  readonly #names = new Map<Node, Set<string>>();

  /** `true` when a name of an outer scope counts too. */
  readonly #nested: boolean;

  /**
   * Starts with no name.
   *
   * @param nested - `true` to compare a name with the scopes around it too
   */
  constructor(nested = false) {
    this.#nested = nested;
  }

  /**
   * Adds a name to a scope.
   *
   * @param name - The name of a variable or a mixin
   * @param scope - The root or the block that holds it
   * @returns `true` when the scope, or with `nested` a scope around it, holds the name already
   *
   * @example
   * ```ts
   * const scopes = new Scopes(false);
   * scopes.declare('$a', root); // false
   * scopes.declare('$a', root); // true
   * ```
   */
  declare(name: string, scope: Node): boolean {
    let known = false;
    for (let around: Node | undefined = scope; around && !known; around = around.parent) {
      known = this.#names.get(around)?.has(name) ?? false;
      if (!this.#nested) break;
    }
    const names = this.#names.get(scope) ?? new Set();
    this.#names.set(scope, names.add(name));
    return known;
  }
}
