import { sass } from 'sass-parser';
import customSyntax from '../syntax.js';

/**
 * The `/syntax` entry with sass-parser's own stringifier, for the tests of a fix callback.
 *
 * With `fix` on, Stylelint stringifies the whole root, and the `/syntax` entry stops there
 * (#146). This syntax lets the run finish, so a test reads the fixed tree. Its text output is
 * SCSS, which no test reads.
 *
 * @example
 * ```ts
 * await stylelint.lint({ code, fix: true, config: { ...config, customSyntax: fixSyntax } });
 * ```
 */
export const fixSyntax = {
  parse: customSyntax.parse,
  stringify: sass.stringify.bind(sass),
};
