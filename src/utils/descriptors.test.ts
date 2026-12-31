import { describe, it, expect } from 'vitest';
import stylelint from 'stylelint';
import customSyntax from '../syntax.js';
import { fitsDescriptor, fitsProperty, isDescriptor, isProperty } from './descriptors.js';

/**
 * Runs a function with the PostCSS result of a Stylelint run.
 *
 * @param read - Reads the result
 * @param languageOptions - The language options of the run
 * @returns What the function returns
 */
async function withResult<T>(
  read: (result: stylelint.PostcssResult) => T,
  languageOptions?: stylelint.Config['languageOptions'],
): Promise<T> {
  let value: T | undefined;
  const probe = stylelint.createPlugin('test/probe', (() => (_root: unknown, result: unknown) => {
    value = read(result as stylelint.PostcssResult);
  }) as unknown as stylelint.Rule);
  await stylelint.lint({
    code: '.a\n  top: 0\n',
    config: { customSyntax, plugins: [probe], languageOptions, rules: { 'test/probe': true } },
  });
  return value as T;
}

describe('isDescriptor', () => {
  it.each(['src', 'font-display', 'unicode-range', 'size', 'marks', 'system', 'syntax', 'SRC'])(
    'knows %s',
    async (name) => {
      expect(await withResult((result) => isDescriptor(result, name))).toBe(true);
    },
  );

  it.each(['colr', 'toString', 'constructor', ''])('refuses %j', async (name) => {
    expect(await withResult((result) => isDescriptor(result, name))).toBe(false);
  });

  it('refuses every name when the result holds no lexer', () => {
    const result = { stylelint: {} } as unknown as stylelint.PostcssResult;
    expect(isDescriptor(result, 'src')).toBe(false);
    expect(fitsDescriptor(result, 'src', 'url(a)')).toBe(false);
  });
});

describe('fitsDescriptor', () => {
  it.each([
    ['font-weight', '100 900', true],
    ['font-weight', 'blok', false],
    ['src', 'url(a.woff)', true],
    ['size', 'A4', true],
    ['size', 'blok blok blok', false],
    ['colr', 'red', false],
  ])('%s: %s', async (name, value, fits) => {
    expect(await withResult((result) => fitsDescriptor(result, name, value))).toBe(fits);
  });
});

describe('isProperty', () => {
  it.each(['font-family', 'FONT-FAMILY', 'border-top-width', 'color'])(
    'takes the property %s',
    async (name) => {
      expect(await withResult((result) => isProperty(result, name))).toBe(true);
    },
  );

  it.each(['family', 'font-radius', 'font-famly', 'toString', ''])('refuses %j', async (name) => {
    expect(await withResult((result) => isProperty(result, name))).toBe(false);
  });
});

describe('fitsProperty', () => {
  it.each([
    ['tab-size', '4', true],
    ['TAB-SIZE', '4', true],
    ['border-top-width', 'thin', true],
    ['font-size', '4', false],
    ['size', '4', false],
    ['border-top-width', 'red', false],
  ])('%s: %s', async (name, value, fits) => {
    expect(await withResult((result) => fitsProperty(result, name, value))).toBe(fits);
  });
});
