/**
 * The two versions of Dart Sass that the tests compare with: the last release of the 1.x line and
 * a release of the 2.x line.
 */
import { createRequire } from 'node:module';
import type * as Sass1 from 'sass';
import type * as Sass2 from 'sass-2';

// sass-parser loads Dart Sass with `require()`. Vitest evaluates an `import` of a package a second
// time when `server.deps.inline` matches its path, as in a folder named `stylelint-sass`, and Dart
// Sass stops there.
const require = createRequire(import.meta.url);

/** The last release of Dart Sass 1. */
export const sass1 = require('sass') as typeof Sass1;

/** A release of Dart Sass 2. */
export const sass2 = require('sass-2') as typeof Sass2;

/** What Dart Sass makes of a stylesheet. */
export interface Compiled {
  /** The CSS, or an empty text when Dart Sass stops. */
  css: string;
  /** The message of the error that stops Dart Sass. */
  error?: string;
  /** The id of the deprecation behind each warning. */
  ids: string[];
  /** The text of each warning. */
  texts: string[];
}

/** The file behind each URL that a test loads, when the test gives no other. */
const MODULE = `$a: 1 !default
$-p: 1 !default
@function get-a()
  @return $a
=put-a
  a: get-a()
=put-b
  +put-a
`;

/**
 * Compiles a stylesheet.
 *
 * @param sass - The version of Dart Sass
 * @param source - The stylesheet
 * @param module - The stylesheet behind each URL that the source loads
 * @param syntax - The syntax of the source
 * @returns The CSS, the error and the warnings
 *
 * @example
 * ```ts
 * compile(sass2, 'a\n  top: red(blue)\n').css; // 'a {\n  top: red(blue);\n}'
 * ```
 */
export function compile(
  sass: typeof sass1 | typeof sass2,
  source: string,
  module = MODULE,
  syntax: Sass1.Syntax = 'indented',
): Compiled {
  const ids: string[] = [];
  const texts: string[] = [];
  const options: Sass1.StringOptions<'sync'> = {
    syntax,
    verbose: true,
    importers: [
      {
        canonicalize: (url) => new URL(url, 'test:/'),
        load: () => ({ contents: module, syntax: 'indented' }),
      },
    ],
    logger: {
      warn(message, details) {
        texts.push(message);
        if (details.deprecation) ids.push(details.deprecationType.id);
      },
    },
  };
  try {
    const { css } = (sass as typeof sass1).compileString(source, options);
    return { css, ids, texts };
  } catch (error) {
    return { css: '', error: (error as Error).message, ids, texts };
  }
}
