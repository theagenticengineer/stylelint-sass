/**
 * Tells a plain CSS value from a value that Sass evaluates.
 *
 * A core Stylelint rule checks a value against the CSS grammar. A Sass expression, such as
 * `$gap * 2` or `math.div(9px, 3)`, compiles to valid CSS and breaks that grammar, so a rule
 * that runs a core rule on the CSS view leaves such a value alone.
 */

/** CSS math functions. An operator inside one of them is CSS. */
const MATH_FUNCTIONS: ReadonlySet<string> = new Set(
  (
    'calc clamp min max round mod rem sin cos tan asin acos atan atan2 pow sqrt hypot log exp ' +
    'abs sign'
  ).split(' '),
);

/**
 * CSS functions. A call of any other name counts as a Sass function: a built-in one, such as
 * `map-get()`, or one that the stylesheet defines. Dart Sass 2 writes `darken()` to the CSS as text,
 * and `sass/no-global-function-names` reports it.
 */
const CSS_FUNCTIONS: ReadonlySet<string> = new Set([
  ...MATH_FUNCTIONS,
  ...(
    'var env attr url image-set cross-fade element paint image src counter counters ' +
    'rgb rgba hsl hsla hwb lab lch oklab oklch color color-mix light-dark device-cmyk ' +
    'contrast-color linear-gradient radial-gradient conic-gradient repeating-linear-gradient ' +
    'repeating-radial-gradient repeating-conic-gradient ' +
    'blur brightness contrast drop-shadow grayscale hue-rotate invert opacity saturate sepia ' +
    'matrix matrix3d perspective rotate rotate3d rotatex rotatey rotatez scale scale3d scalex ' +
    'scaley scalez skew skewx skewy translate translate3d translatex translatey translatez ' +
    'cubic-bezier steps linear minmax repeat fit-content circle ellipse inset polygon path ' +
    'rect xywh shape ray symbols format local leader target-counter target-counters ' +
    'target-text anchor anchor-size scroll view'
  ).split(' '),
]);

/**
 * CSS filter functions that Sass also defines on a color: `invert(red)`. The CSS call takes a
 * number or a percentage.
 */
const SASS_ON_COLOR_FUNCTIONS: ReadonlySet<string> = new Set([
  'invert',
  'grayscale',
  'saturate',
  'opacity',
  'alpha',
]);

/** Sass words that are no CSS value. */
const SASS_KEYWORDS: ReadonlySet<string> = new Set(['and', 'or', 'not', 'true', 'false', 'null']);

const NUMBER = /(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?(?:%|[a-zA-Z]+)?/y;
const IDENTIFIER = /-{0,2}[a-zA-Z_][\w-]*/y;
const HASH = /#[\w-]+/y;

/**
 * Finds the index after the string that opens at an index.
 *
 * @param value - The value text
 * @param open - The index of the opening quote
 * @returns The index after the closing quote, or the length of the text
 */
function afterString(value: string, open: number): number {
  const quote = value[open];
  for (let i = open + 1; i < value.length; i++) {
    if (value[i] === '\\') i++;
    else if (value[i] === quote) return i + 1;
  }
  return value.length;
}

/**
 * Reads the arguments of a function call.
 *
 * @param value - The value text
 * @param open - The index of the opening parenthesis
 * @returns The text between the parentheses, and how many commas sit at its top level
 */
function readArguments(value: string, open: number): { text: string; commas: number } {
  let depth = 0;
  let commas = 0;
  for (let i = open; i < value.length; i++) {
    const char = value[i];
    if (char === '"' || char === "'") i = afterString(value, i) - 1;
    else if (char === '(') depth++;
    else if (char === ',' && depth === 1) commas++;
    else if (char === ')' && --depth === 0) return { text: value.slice(open + 1, i), commas };
  }
  return { text: value.slice(open + 1), commas };
}

/**
 * Tells whether a declaration value holds a Sass expression.
 *
 * The answer is `true` for a variable, interpolation, the parent selector, a namespaced member,
 * a function that CSS does not define, a Sass call of a CSS filter name on a color
 * (`invert(red)`), an operator outside a CSS math function,
 * parentheses outside a function, and the words `and`, `or`, `not`, `true`, `false` and `null`.
 * A string hides its content.
 *
 * A legacy color call with commas, such as `rgba(red, 0.5)`, is no Sass expression for the rest
 * of the value: Sass writes a color in its place. {@link plainColorCalls} gives the value with
 * that color.
 *
 * Outside a CSS math function:
 *
 * - `/` is no CSS slash when one side is a call of a math function: `min(10px, 5px)/2`. Dart Sass 1
 *   divides there. Between two plain values it is the CSS slash: `12px/1.5`, `1 / 2`.
 * - `+` and `-` before a space, a function or another sign are Sass signs: `- 2px`,
 *   `+calc(2px)`, `-+2px`. A sign that touches a number is part of the number: `-2px`.
 *
 * A `-` with no space around it is a subtraction when it follows a number or `)` and comes
 * before a digit, `.`, `$` or `(`: `10px-2px`, `calc(10px)-2px`. `10px -2px` is a list, and
 * `red-blue` is one word.
 *
 * @param value - The value text as the author wrote it, without `!important`
 * @param functions - The names of the `@function` rules of the file, with `-` for each `_`. A
 * call of one of them is a Sass call, also under a CSS function name such as `color`
 * @returns `true` when Sass evaluates a part of the value
 *
 * @example
 * ```ts
 * hasSassExpression('1px solid $color'); // true
 * hasSassExpression('calc(100% - 2px)'); // false
 * hasSassExpression('color(primary)', new Set(['color'])); // true
 * ```
 */
export function hasSassExpression(value: string, functions?: ReadonlySet<string>): boolean {
  if (value.includes('#{')) return true;
  /** One entry per open parenthesis: `true` inside a CSS math function. */
  const math: boolean[] = [];
  /** `true` when the token before the index is a value, so a `+` after it is an operator. */
  let afterOperand = false;
  /** The index after the last number or `)`, where a `-` can be a subtraction. */
  let afterNumber = -1;
  /** `true` when the token before the index is a call of a CSS math function. */
  let afterMathCall = false;

  /**
   * Tells whether a call of a CSS math function starts at an index, after white space.
   *
   * @param from - The index to read from
   * @returns `true` for `min(`, `calc(` and the other math functions
   */
  const mathCallAt = (from: number): boolean => {
    const call = /^\s*([a-zA-Z][\w-]*)\(/.exec(value.slice(from));
    return call !== null && MATH_FUNCTIONS.has(call[1]!.toLowerCase());
  };

  for (let i = 0; i < value.length; ) {
    const char = value[i]!;
    const inMath = math.at(-1) === true;

    if (char === '"' || char === "'") {
      i = afterString(value, i);
      afterOperand = true;
      continue;
    }
    if (/\s/.test(char)) {
      i++;
      continue;
    }
    const wasMathCall = afterMathCall;
    afterMathCall = false;

    NUMBER.lastIndex = i;
    const number = NUMBER.exec(value);
    if (number) {
      i += number[0].length;
      afterOperand = true;
      afterNumber = i;
      continue;
    }

    IDENTIFIER.lastIndex = i;
    const identifier = IDENTIFIER.exec(value);
    if (identifier) {
      const word = identifier[0];
      i += word.length;
      afterOperand = true;
      if (value[i] === '(') {
        const name = word.toLowerCase();
        if (!CSS_FUNCTIONS.has(name) || functions?.has(word.replaceAll('_', '-'))) return true;
        const { text } = readArguments(value, i);
        if (SASS_ON_COLOR_FUNCTIONS.has(name) && !/^\s*(?:[\d.+-]|var\(|calc\(|$)/i.test(text)) {
          return true;
        }
        if (name === 'url' || name === 'src') {
          if (!/^\s*["']/.test(text)) {
            if (text.includes('$')) return true;
            i += text.length + 2;
            continue;
          }
        }
        math.push(MATH_FUNCTIONS.has(name));
        afterOperand = false;
        i++;
      } else if (value[i] === '.' && /[a-zA-Z_$]/.test(value[i + 1] ?? '')) {
        return true;
      } else if (SASS_KEYWORDS.has(word)) {
        return true;
      }
      continue;
    }

    HASH.lastIndex = i;
    const hash = HASH.exec(value);
    if (hash) {
      i += hash[0].length;
      afterOperand = true;
      continue;
    }

    if (char === '$' || char === '&') return true;
    if (char === '(') {
      if (!inMath) return true;
      math.push(true);
      afterOperand = false;
    } else if (char === ')') {
      // A math call that closes outside every other math function is an operand of Sass.
      afterMathCall = math.pop() === true && math.at(-1) !== true;
      afterOperand = true;
      afterNumber = i + 1;
    } else if (char === '/') {
      if (!inMath && (wasMathCall || mathCallAt(i + 1))) return true;
      afterOperand = false;
    } else if (char === '+') {
      if (!inMath && afterOperand) return true;
      // A sign that touches a number is part of the number.
      if (!inMath && !/[\d.]/.test(value[i + 1] ?? '')) return true;
      afterOperand = false;
    } else if (char === '-') {
      const spaced = /\s/.test(value[i - 1] ?? '') && /\s/.test(value[i + 1] ?? '');
      const joined = afterNumber === i && /[\d.$(]/.test(value[i + 1] ?? '');
      if (!inMath && afterOperand && (spaced || joined)) return true;
      if (!inMath && !afterOperand && /\s/.test(value[i + 1] ?? ' ')) return true;
      // A sign before another sign is a Sass sign: `-+2px`, `--2px`.
      if (!inMath && /[+-]/.test(value[i + 1] ?? '')) return true;
      afterOperand = false;
    } else if ('*%=<>!'.includes(char)) {
      if (!inMath) return true;
      afterOperand = false;
    } else {
      afterOperand = false;
    }
    i++;
  }
  return false;
}

/**
 * Color functions that Sass evaluates in the legacy form, with commas. Sass takes a color and
 * an alpha (`rgba(red, 0.5)`), repairs channels (Dart Sass 1 reads `hsl(120, 50, 50)` as
 * `hsl(120, 50%, 50%)`), and stops with an error on a call that it cannot read. So such a call is a
 * color in the CSS, and {@link plainColorCalls} writes it as one.
 *
 * The pattern is the start of such a call: the name with no word character before it, and `(`.
 * Sass knows the lower-case names alone, and writes `RGBA(#fff, .5)` as it is.
 */
const LEGACY_COLOR_CALL = /(?<![\w-])(rgba?|hsla?)\(/y;

/** An argument that the browser reads. Sass writes a call that holds one as it is. */
const KEPT_AS_WRITTEN = /(?<![\w-])(?:var|env)\(/i;

/**
 * Finds each legacy color call with commas in a value. Sass evaluates such a call and writes a
 * valid color. A string and the content of `url()` hold no call, and Sass leaves a call with
 * `var()` or `env()` as it is.
 *
 * @param value - The value text as the author wrote it
 * @returns The start and the end index of each call, outermost calls alone
 *
 * @example
 * ```ts
 * legacyColorCalls('1px solid rgba(red, .5)'); // [{ start: 10, end: 23 }]
 * legacyColorCalls('rgb(0 0 0 / 50%)'); // []
 * ```
 */
export function legacyColorCalls(value: string): { start: number; end: number }[] {
  const calls: { start: number; end: number }[] = [];
  for (let i = 0; i < value.length; ) {
    const char = value[i]!;
    if (char === '"' || char === "'") {
      i = afterString(value, i);
      continue;
    }
    if (/^url\(/i.test(value.slice(i, i + 4)) && !/[\w-]/.test(value[i - 1] ?? '')) {
      i = Math.min(value.length, i + 3 + readArguments(value, i + 3).text.length + 2);
      continue;
    }
    LEGACY_COLOR_CALL.lastIndex = i;
    const call = LEGACY_COLOR_CALL.exec(value);
    if (call) {
      const open = i + call[1]!.length;
      const { text, commas } = readArguments(value, open);
      if (commas > 0 && !KEPT_AS_WRITTEN.test(text)) {
        const end = Math.min(value.length, open + text.length + 2);
        calls.push({ start: i, end });
        i = end;
        continue;
      }
    }
    i++;
  }
  return calls;
}

/**
 * Writes each legacy color call with commas as the plain color `red`, with spaces up to the
 * length of the call. So each index of the value stays the same.
 *
 * A rule that checks the value against the CSS grammar reads a color there, as the CSS holds
 * one, and still checks every other part of the value.
 *
 * @param value - The value text as the author wrote it
 * @returns The value with a plain color for each legacy color call
 *
 * @example
 * ```ts
 * plainColorCalls('1px solid rgba(red, .5)'); // '1px solid red          '
 * plainColorCalls('rgb(0 0 0 / 50%)'); // 'rgb(0 0 0 / 50%)'
 * ```
 */
export function plainColorCalls(value: string): string {
  let plain = value;
  for (const { start, end } of legacyColorCalls(value)) {
    plain = plain.slice(0, start) + 'red'.padEnd(end - start) + plain.slice(end);
  }
  return plain;
}
