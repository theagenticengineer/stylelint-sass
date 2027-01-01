import { describe, expect, it } from 'vitest';
import { compile, sass1, sass2 } from '../__tests__/dart-sass.js';
import { MIXIN_PARAMETERS, FUNCTION_PARAMETERS } from './parameters.js';

/**
 * Reads the parameters in the message of Dart Sass for a call with a name that no parameter has.
 *
 * @param sass - The version of Dart Sass
 * @param name - The name, with its module or alone
 * @param isMixin - `true` for a mixin
 * @returns The names before a rest parameter, with a space between them
 */
function declared(sass: typeof sass1 | typeof sass2, name: string, isMixin = false): string {
  const [module] = name.includes('.') ? name.split('.') : [];
  const call = isMixin ? `+${name}($zz: 1)` : `$v: ${name}($zz: 1)`;
  const { error } = compile(sass, `${module ? `@use "sass:${module}"\n` : ''}${call}\n`);
  const list = /(?:@function|@mixin) [\w-]+\((.*?)\)(?: \{|\n)/.exec(error!)![1]!;
  return [...list.matchAll(/\$([\w-]+)(?!\.\.\.|[\w-])/g)]
    .map(([, parameter]) => parameter)
    .join(' ');
}

/** The functions with two lists of parameters. The message of Dart Sass names one of them. */
const OVERLOADED: Record<string, { positional: string; named: string }> = {
  'color.alpha': { positional: 'color.alpha(red)', named: 'color.alpha($color: red)' },
  'map.merge': {
    positional: 'map.merge((a: 1), (b: 2))',
    named: 'map.merge($map1: (a: 1), $map2: (b: 2))',
  },
  'map-merge': {
    positional: 'map-merge((a: 1), (b: 2))',
    named: 'map-merge($map1: (a: 1), $map2: (b: 2))',
  },
  'map.remove': {
    positional: 'map.remove((a: 1, b: 2), b)',
    named: 'map.remove($map: (a: 1, b: 2), $key: b)',
  },
  'map-remove': {
    positional: 'map-remove((a: 1, b: 2), b)',
    named: 'map-remove($map: (a: 1, b: 2), $key: b)',
  },
  'map.set': {
    positional: 'map.set((a: 1), b, 2)',
    named: 'map.set($map: (a: 1), $key: b, $value: 2)',
  },
};

/**
 * The functions of the modules that the table leaves out. Most have a rest parameter alone or no
 * parameter, and Dart Sass stops at each call of `color.darken()` and the functions beside it.
 */
const LEFT_OUT =
  'color.adjust-hue color.darken color.desaturate color.fade-in color.fade-out color.hwb ' +
  'color.lighten color.opacify color.saturate color.transparentize list.slash list.zip ' +
  'math.hypot math.max math.min meta.content-exists selector.append selector.nest ' +
  'string.unique-id';

/** The global functions of Dart Sass 1 and 2 that fill a parameter by position. */
const GLOBALS =
  'adjust-color append call ceil change-color comparable complement floor function-exists ' +
  'get-function get-mixin get-module global-variable-exists ie-hex-str index inspect ' +
  'is-bracketed is-superselector join keywords length list-separator load map-get map-has-key ' +
  'map-keys map-merge map-remove map-values mix mixin-exists module-functions module-mixins ' +
  'module-variables nth percentage quote scale-color selector-extend selector-parse ' +
  'selector-replace selector-unify set-nth simple-selectors str-index str-insert str-length ' +
  'str-slice to-lower-case to-upper-case type-of unit unitless unquote variable-exists';

describe('FUNCTION_PARAMETERS', () => {
  const entries = [...FUNCTION_PARAMETERS].filter(([name]) => !(name in OVERLOADED));

  it.each(entries)('holds the parameters of %s', (name, parameters) => {
    for (const sass of [sass1, sass2]) expect(declared(sass, name)).toBe(parameters.join(' '));
  });

  it.each(Object.entries(OVERLOADED))('holds the parameters of %s', (name, calls) => {
    const names = [...calls.named.matchAll(/\$([\w-]+):/g)].map((match) => match[1]);
    expect(FUNCTION_PARAMETERS.get(name)).toEqual(names);
    for (const sass of [sass1, sass2]) {
      const [positional, named] = [calls.positional, calls.named].map((call) =>
        compile(
          sass,
          `@use "sass:color"\n@use "sass:map"\n@use "sass:meta"\na\n  b: meta.inspect(${call})\n`,
        ),
      );
      expect(positional!.error).toBeUndefined();
      expect(named!.css).toBe(positional!.css);
    }
  });

  it('holds each function of the modules, and the global functions', () => {
    const modules = ['color', 'list', 'map', 'math', 'meta', 'selector', 'string'];
    const members = modules.flatMap((module) => {
      const code = `@use "sass:map"\n@use "sass:meta"\n@use "sass:${module}" as m\n`;
      const { css } = compile(sass2, `${code}a\n  b: map.keys(meta.module-functions("m"))\n`);
      const names = /b: (.*);/.exec(css)![1]!.replaceAll('"', '').split(', ');
      return names.map((name) => `${module}.${name}`);
    });
    const names = [...FUNCTION_PARAMETERS.keys()];
    expect(members.filter((name) => !names.includes(name)).sort()).toEqual(LEFT_OUT.split(' '));
    expect(names.filter((name) => !name.includes('.')).sort()).toEqual(GLOBALS.split(' '));
  });
});

describe('MIXIN_PARAMETERS', () => {
  it.each([...MIXIN_PARAMETERS])('holds the parameters of %s', (name, parameters) => {
    for (const sass of [sass1, sass2]) {
      expect(declared(sass, name, true)).toBe(parameters.join(' '));
    }
  });
});
