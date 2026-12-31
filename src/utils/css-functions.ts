/**
 * The functions of CSS: the names that Stylelint knows late, and the ones that a file defines.
 */
import type { AtRule, Declaration, Node } from 'postcss';
import { isNestedProperty } from './source.js';

/**
 * The CSS functions that Stylelint 18 knows and the function list of Stylelint 17 lacks. So a
 * function such as `tech()` in `@font-face` is known on each supported Stylelint.
 *
 * The list can go when the package supports Stylelint 18 and later alone.
 */
export const RECENT_CSS_FUNCTIONS: ReadonlySet<string> = new Set(
  (
    'add at-rule calc-interpolate calc-mix change child click color-hdr color-interpolate ' +
    'color-layers control-value cross-origin cycle dblclick domain fade first-valid ' +
    'focusin focusout font-format font-tech generic ictcp ident inherit input integrity ' +
    'interpolate jzazbz jzczhz keypress media-document named-feature param pointer ' +
    'pointerdown pointerenter pointerleave pointerup random-item referrer-policy regexp ' +
    'scope scroll-state snap-block snap-inline snapinterval snaplist src stretch stripes ' +
    'tech transform-interpolate transform-mix url-pattern url-prefix url-set wcag2'
  ).split(' '),
);

/**
 * Tells whether an at-rule defines a function of CSS, such as `@function --gap()`. CSS asks for the
 * two hyphens, and Sass writes the function to the CSS.
 *
 * sass-parser gives the name of the Sass function `__gap` as `--gap` too, on a `function-rule`.
 *
 * @param atRule - Any at-rule of a stylesheet
 * @returns `true` for a function of CSS
 *
 * @example
 * ```ts
 * isCssFunction(atRule); // true for '@function --gap()', false for '@function __gap()'
 * ```
 */
export function isCssFunction(atRule: AtRule): boolean {
  const { name, params, sassType } = atRule as AtRule & { sassType?: string };
  return /^function$/i.test(name) && sassType !== 'function-rule' && params.startsWith('--');
}

/**
 * Tells whether a declaration belongs to the body of a function of CSS. Dart Sass decides it by the
 * place in the file, also inside `@media`, `@if` and the content block of an include. A nested
 * property belongs to the property around it: `result` under `font:` is `font-result`.
 *
 * @param decl - A declaration of a stylesheet
 * @returns `true` in the body of a function of CSS
 *
 * @example
 * ```ts
 * // @function --gap()
 * //   result: 1px
 * inCssFunction(decl); // true
 * ```
 */
export function inCssFunction(decl: Declaration): boolean {
  for (let around = decl.parent as Node | undefined; around; around = around.parent) {
    if (around.type === 'decl' || isNestedProperty(around)) return false;
    if (around.type === 'atrule' && isCssFunction(around as AtRule)) return true;
  }
  return false;
}
