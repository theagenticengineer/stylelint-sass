/**
 * The functions of `sass:color` that read one channel of a color. Dart Sass 2 stops at the first
 * eight, and warns on `color.alpha()` and `color.opacity()`.
 */

/** The color space of each channel. */
const SPACES = {
  rgb: ['red', 'green', 'blue'],
  hsl: ['hue', 'saturation', 'lightness'],
  hwb: ['whiteness', 'blackness'],
};

/**
 * The call that replaces each function of `sass:color`, as Dart Sass suggests it. Each color space
 * has the alpha channel, so its call names no space.
 *
 * @example
 * ```ts
 * CHANNEL_CALLS.get('red'); // 'color.channel($color, "red", $space: rgb)'
 * ```
 */
export const CHANNEL_CALLS: ReadonlyMap<string, string> = new Map([
  ...Object.entries(SPACES).flatMap(([space, channels]) =>
    channels.map((name) => [name, `color.channel($color, "${name}", $space: ${space})`] as const),
  ),
  ['alpha', 'color.channel($color, "alpha")'],
  ['opacity', 'color.channel($color, "alpha")'],
]);
