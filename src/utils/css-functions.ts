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
