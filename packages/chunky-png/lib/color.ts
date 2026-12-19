import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { unpack } from "@blazetrails/ruby-compat/array";
import { round } from "@blazetrails/ruby-compat/numeric";
import { rbInspect } from "@blazetrails/ruby-compat/object";
import { ChunkyPNG } from "./namespaces.js";

export function Color(...args: unknown[]): number {
  switch (args.length) {
    case 1:
      return Color.parse(args[0] as number | string);
    case 2:
      return ((Color.parse(args[0] as number | string) & 0xffffff00) | Number(args[1])) >>> 0;
    case 3:
      return Color.rgb(...(args as [number, number, number]));
    case 4:
      return Color.rgba(...(args as [number, number, number, number]));
    default:
      throw new ArgumentError(`Don't know how to create a color from ${rbInspect(args)}!`);
  }
}

// eslint-disable-next-line @typescript-eslint/no-namespace -- `ChunkyPNG.Color` and the `ChunkyPNG::Color` module share one name (`chunky_png/color.rb:33,57`); a function merged with a namespace keeps both.
export namespace Color {
  export const MAX = 0xff;

  export const HEX3_COLOR_REGEXP = /^(?:#|0x)?([0-9a-f]{3})$/i;

  export const HEX6_COLOR_REGEXP = /^(?:#|0x)?([0-9a-f]{6})([0-9a-f]{2})?$/i;

  export const HTML_COLOR_REGEXP = /^([a-z][a-z_ ]+[a-z])(?: ?@ ?(1\.0|0\.\d+))?$/im;

  export function parse(source: number | string): number {
    if (typeof source === "number") return source;
    const str = String(source);
    if (/^\d+$/m.test(str)) return parseInt(str, 10);
    if (HEX3_COLOR_REGEXP.test(str) || HEX6_COLOR_REGEXP.test(str)) return fromHex(str);
    if (HTML_COLOR_REGEXP.test(str)) return htmlColor(str);
    throw new ArgumentError(`Don't know how to create a color from ${rbInspect(source)}!`);
  }
  export function rgba(r: number, g: number, b: number, a: number): number {
    return ((r << 24) | (g << 16) | (b << 8) | a) >>> 0;
  }

  export function rgb(r: number, g: number, b: number): number {
    return ((r << 24) | (g << 16) | (b << 8) | 0xff) >>> 0;
  }

  export function grayscale(teint: number): number {
    return ((teint << 24) | (teint << 16) | (teint << 8) | 0xff) >>> 0;
  }

  export function grayscaleAlpha(teint: number, a: number): number {
    return ((teint << 24) | (teint << 16) | (teint << 8) | a) >>> 0;
  }

  export function fromRgbStream(stream: string | Uint8Array, pos = 0): number {
    return rgb(...(unpack(stream, `@${pos}C3`) as [number, number, number]));
  }

  export function fromRgbaStream(stream: string | Uint8Array, pos = 0): number {
    return rgba(...(unpack(stream, `@${pos}C4`) as [number, number, number, number]));
  }

  export function fromHex(hexValue: string, opacity: number | null = null): number {
    let baseColor: number;
    let m: RegExpExecArray | null;
    if ((m = HEX3_COLOR_REGEXP.exec(hexValue))) {
      baseColor = (parseInt(m[1].replace(/([0-9a-f])/gi, "$1$1"), 16) << 8) >>> 0;
    } else if ((m = HEX6_COLOR_REGEXP.exec(hexValue))) {
      baseColor = (parseInt(m[1], 16) << 8) >>> 0;
    } else {
      throw new ArgumentError(`Not a valid hex color notation: ${rbInspect(hexValue)}!`);
    }
    opacity ??= m[2] != null ? parseInt(m[2], 16) : 0xff;
    return (baseColor | opacity) >>> 0;
  }

  export function fromHsv(hue: number, saturation: number, value: number, alpha = 255): number {
    if (!(hue >= 0 && hue <= 360)) throw new ArgumentError("Hue must be between 0 and 360");
    if (!(saturation >= 0 && saturation <= 1)) {
      throw new ArgumentError("Saturation must be between 0 and 1");
    }
    if (!(value >= 0 && value <= 1)) {
      throw new ArgumentError("Value/brightness must be between 0 and 1");
    }

    const chroma = value * saturation;
    const rgb = cylindricalToCubic(hue, saturation, value, chroma)!;
    for (let i = 0; i < rgb.length; i++) rgb[i] = Math.trunc((rgb[i] + value - chroma) * 255);
    rgb.push(alpha);
    return rgba(...(rgb as [number, number, number, number]));
  }

  export const fromHsb = fromHsv;

  export function fromHsl(hue: number, saturation: number, lightness: number, alpha = 255): number {
    if (!(hue >= 0 && hue <= 360)) {
      throw new ArgumentError(`Hue ${hue} was not between 0 and 360`);
    }
    if (!(saturation >= 0 && saturation <= 1)) {
      throw new ArgumentError(`Saturation ${saturation} was not between 0 and 1`);
    }
    if (!(lightness >= 0 && lightness <= 1)) {
      throw new ArgumentError(`Lightness ${lightness} was not between 0 and 1`);
    }

    const chroma = (1 - Math.abs(2 * lightness - 1)) * saturation;
    const rgb = cylindricalToCubic(hue, saturation, lightness, chroma)!;
    for (let i = 0; i < rgb.length; i++) {
      rgb[i] = Math.trunc((rgb[i] + lightness - 0.5 * chroma) * 255);
    }
    rgb.push(alpha);
    return rgba(...(rgb as [number, number, number, number]));
  }

  /** @internal */
  export function cylindricalToCubic(
    hue: number,
    _saturation: number,
    _yComponent: number,
    chroma: number,
  ): number[] | null {
    const huePrime = hue / 60;
    const x = chroma * (1 - Math.abs((huePrime % 2) - 1));

    if (huePrime >= 0 && huePrime < 1) return [chroma, x, 0];
    if (huePrime >= 1 && huePrime < 2) return [x, chroma, 0];
    if (huePrime >= 2 && huePrime < 3) return [0, chroma, x];
    if (huePrime >= 3 && huePrime < 4) return [0, x, chroma];
    if (huePrime >= 4 && huePrime < 5) return [x, 0, chroma];
    if (huePrime >= 5 && huePrime <= 6) return [chroma, 0, x];
    return null;
  }

  export function r(value: number): number {
    return (value & 0xff000000) >>> 24;
  }

  export function g(value: number): number {
    return (value & 0x00ff0000) >>> 16;
  }

  export function b(value: number): number {
    return (value & 0x0000ff00) >>> 8;
  }

  export function a(value: number): number {
    return value & 0x000000ff;
  }

  export function isOpaque(value: number): boolean {
    return a(value) === 0x000000ff;
  }

  export function opaqueBang(value: number): number {
    return (value | 0x000000ff) >>> 0;
  }

  export function isGrayscale(value: number): boolean {
    return r(value) === b(value) && b(value) === g(value);
  }

  export function isFullyTransparent(value: number): boolean {
    return a(value) === 0x00000000;
  }

  export function int8Mult(a: number, b: number): number {
    const t = a * b + 0x80;
    return ((t >> 8) + t) >> 8;
  }

  export function composeQuick(fg: number, bg: number): number {
    if (isOpaque(fg) || isFullyTransparent(bg)) return fg;
    if (isFullyTransparent(fg)) return bg;

    const aCom = int8Mult(0xff - a(fg), a(bg));
    const newR = int8Mult(a(fg), r(fg)) + int8Mult(aCom, r(bg));
    const newG = int8Mult(a(fg), g(fg)) + int8Mult(aCom, g(bg));
    const newB = int8Mult(a(fg), b(fg)) + int8Mult(aCom, b(bg));
    const newA = a(fg) + aCom;
    return rgba(newR, newG, newB, newA);
  }

  export function composePrecise(fg: number, bg: number): number {
    if (isOpaque(fg) || isFullyTransparent(bg)) return fg;
    if (isFullyTransparent(fg)) return bg;

    const fgA = a(fg) / MAX;
    const bgA = a(bg) / MAX;
    const aCom = (1.0 - fgA) * bgA;

    const newR = Math.round(fgA * r(fg) + aCom * r(bg));
    const newG = Math.round(fgA * g(fg) + aCom * g(bg));
    const newB = Math.round(fgA * b(fg) + aCom * b(bg));
    const newA = Math.round((fgA + aCom) * MAX);
    return rgba(newR, newG, newB, newA);
  }

  export const compose = composeQuick;

  export function blend(fg: number, bg: number): number {
    return Math.floor((fg + bg) / 2);
  }

  export function interpolateQuick(fg: number, bg: number, alpha: number): number {
    if (alpha >= 255) return fg;
    if (alpha <= 0) return bg;

    const alphaCom = 255 - alpha;
    const newR = int8Mult(alpha, r(fg)) + int8Mult(alphaCom, r(bg));
    const newG = int8Mult(alpha, g(fg)) + int8Mult(alphaCom, g(bg));
    const newB = int8Mult(alpha, b(fg)) + int8Mult(alphaCom, b(bg));
    const newA = int8Mult(alpha, a(fg)) + int8Mult(alphaCom, a(bg));

    return rgba(newR, newG, newB, newA);
  }

  export function grayscaleTeint(color: number): number {
    return Math.round(r(color) * 0.3 + g(color) * 0.59 + b(color) * 0.11);
  }

  export function toGrayscale(color: number): number {
    return grayscaleAlpha(grayscaleTeint(color), a(color));
  }

  export function fade(color: number, factor: number): number {
    const newAlpha = int8Mult(a(color), factor);
    return ((color & 0xffffff00) | newAlpha) >>> 0;
  }

  export function decomposeColor(color: number, mask: number, bg: number, tolerance = 1): number {
    if (isAlphaDecomposable(color, mask, bg, tolerance)) {
      return ((mask & 0xffffff00) | decomposeAlpha(color, mask, bg)) >>> 0;
    } else {
      return (mask & 0xffffff00) >>> 0;
    }
  }

  export function isAlphaDecomposable(
    color: number,
    mask: number,
    bg: number,
    tolerance = 1,
  ): boolean {
    const components = decomposeAlphaComponents(color, mask, bg);
    const sum = components.reduce((a, b) => a + b, 0);
    const max = Math.max(...components) * 3;
    return (
      Math.max(...components) <= 255 && Math.min(...components) >= 0 && sum + tolerance * 3 >= max
    );
  }

  export function decomposeAlpha(color: number, mask: number, bg: number): number {
    const components = decomposeAlphaComponents(color, mask, bg);
    return Math.round(components.reduce((a, b) => a + b, 0) / 3.0);
  }

  export function decomposeAlphaComponent(
    channel: "r" | "g" | "b" | "a",
    color: number,
    mask: number,
    bg: number,
  ): number {
    const [cc, mc, bc] = [Color[channel](color), Color[channel](mask), Color[channel](bg)];

    if (bc === cc) return 0x00;
    if (bc === mc) return 0xff;
    if (cc === mc) return 0xff;

    // eslint-disable-next-line blazetrails/ruby-compat-native-required -- the value can be a negative half, which Ruby rounds away from zero
    return round(((bc - cc) / (bc - mc)) * MAX);
  }

  export function decomposeAlphaComponents(color: number, mask: number, bg: number): number[] {
    return [
      decomposeAlphaComponent("r", color, mask, bg),
      decomposeAlphaComponent("g", color, mask, bg),
      decomposeAlphaComponent("b", color, mask, bg),
    ];
  }

  export function toHex(color: number, includeAlpha = true): string {
    return includeAlpha
      ? `#${(color >>> 0).toString(16).padStart(8, "0")}`
      : `#${(color >>> 8).toString(16).padStart(6, "0")}`;
  }

  export function toHsv(color: number, includeAlpha = false): number[] {
    const [hue, chroma, max] = hueAndChroma(color);
    const value = max;
    const saturation = chroma === 0 ? 0.0 : chroma / value;
    return includeAlpha ? [hue, saturation, value, a(color)] : [hue, saturation, value];
  }

  export const toHsb = toHsv;

  export function toHsl(color: number, includeAlpha = false): number[] {
    const [hue, chroma, max, min] = hueAndChroma(color);
    const lightness = 0.5 * (max + min);
    const saturation = chroma === 0 ? 0.0 : chroma / (1 - Math.abs(2 * lightness - 1));
    return includeAlpha ? [hue, saturation, lightness, a(color)] : [hue, saturation, lightness];
  }

  /** @internal */
  export function hueAndChroma(color: number): [number, number, number, number] {
    const scaledRgb = toTruecolorBytes(color);
    for (let i = 0; i < scaledRgb.length; i++) scaledRgb[i] = scaledRgb[i] / 255;

    const [min, max] = [Math.min(...scaledRgb), Math.max(...scaledRgb)];
    const chroma = max - min;

    const [r, g, b] = scaledRgb;
    let huePrime: number;
    if (chroma === 0) huePrime = 0;
    else if (max === r) huePrime = (g - b) / chroma;
    else if (max === g) huePrime = (b - r) / chroma + 2;
    else if (max === b) huePrime = (r - g) / chroma + 4;
    else huePrime = 0;

    const hue = 60 * huePrime;

    // eslint-disable-next-line blazetrails/ruby-compat-native-required -- the value can be a negative half, which Ruby rounds away from zero
    return [round(hue), chroma, max, min];
  }

  export function toTruecolorAlphaBytes(color: number): number[] {
    return [r(color), g(color), b(color), a(color)];
  }

  export function toTruecolorBytes(color: number): number[] {
    return [r(color), g(color), b(color)];
  }

  export function toGrayscaleBytes(color: number): number[] {
    return [b(color)];
  }

  export function toGrayscaleAlphaBytes(color: number): number[] {
    return [b(color), a(color)];
  }

  export function euclideanDistanceRgba(pixelAfter: number, pixelBefore: number): number {
    if (pixelAfter === pixelBefore) return 0.0;

    return Math.sqrt(
      (r(pixelAfter) - r(pixelBefore)) ** 2 +
        (g(pixelAfter) - g(pixelBefore)) ** 2 +
        (b(pixelAfter) - b(pixelBefore)) ** 2 +
        (a(pixelAfter) - a(pixelBefore)) ** 2,
    );
  }

  export const MAX_EUCLIDEAN_DISTANCE_RGBA = Math.sqrt(MAX ** 2 * 4);

  export const PREDEFINED_COLORS: Readonly<Record<string, number>> = {
    aliceblue: 0xf0f8ff00,
    antiquewhite: 0xfaebd700,
    aqua: 0x00ffff00,
    aquamarine: 0x7fffd400,
    azure: 0xf0ffff00,
    beige: 0xf5f5dc00,
    bisque: 0xffe4c400,
    black: 0x00000000,
    blanchedalmond: 0xffebcd00,
    blue: 0x0000ff00,
    blueviolet: 0x8a2be200,
    brown: 0xa52a2a00,
    burlywood: 0xdeb88700,
    cadetblue: 0x5f9ea000,
    chartreuse: 0x7fff0000,
    chocolate: 0xd2691e00,
    coral: 0xff7f5000,
    cornflowerblue: 0x6495ed00,
    cornsilk: 0xfff8dc00,
    crimson: 0xdc143c00,
    cyan: 0x00ffff00,
    darkblue: 0x00008b00,
    darkcyan: 0x008b8b00,
    darkgoldenrod: 0xb8860b00,
    darkgray: 0xa9a9a900,
    darkgrey: 0xa9a9a900,
    darkgreen: 0x00640000,
    darkkhaki: 0xbdb76b00,
    darkmagenta: 0x8b008b00,
    darkolivegreen: 0x556b2f00,
    darkorange: 0xff8c0000,
    darkorchid: 0x9932cc00,
    darkred: 0x8b000000,
    darksalmon: 0xe9967a00,
    darkseagreen: 0x8fbc8f00,
    darkslateblue: 0x483d8b00,
    darkslategray: 0x2f4f4f00,
    darkslategrey: 0x2f4f4f00,
    darkturquoise: 0x00ced100,
    darkviolet: 0x9400d300,
    deeppink: 0xff149300,
    deepskyblue: 0x00bfff00,
    dimgray: 0x69696900,
    dimgrey: 0x69696900,
    dodgerblue: 0x1e90ff00,
    firebrick: 0xb2222200,
    floralwhite: 0xfffaf000,
    forestgreen: 0x228b2200,
    fuchsia: 0xff00ff00,
    gainsboro: 0xdcdcdc00,
    ghostwhite: 0xf8f8ff00,
    gold: 0xffd70000,
    goldenrod: 0xdaa52000,
    gray: 0x80808000,
    grey: 0x80808000,
    green: 0x00800000,
    greenyellow: 0xadff2f00,
    honeydew: 0xf0fff000,
    hotpink: 0xff69b400,
    indianred: 0xcd5c5c00,
    indigo: 0x4b008200,
    ivory: 0xfffff000,
    khaki: 0xf0e68c00,
    lavender: 0xe6e6fa00,
    lavenderblush: 0xfff0f500,
    lawngreen: 0x7cfc0000,
    lemonchiffon: 0xfffacd00,
    lightblue: 0xadd8e600,
    lightcoral: 0xf0808000,
    lightcyan: 0xe0ffff00,
    lightgoldenrodyellow: 0xfafad200,
    lightgray: 0xd3d3d300,
    lightgrey: 0xd3d3d300,
    lightgreen: 0x90ee9000,
    lightpink: 0xffb6c100,
    lightsalmon: 0xffa07a00,
    lightseagreen: 0x20b2aa00,
    lightskyblue: 0x87cefa00,
    lightslategray: 0x77889900,
    lightslategrey: 0x77889900,
    lightsteelblue: 0xb0c4de00,
    lightyellow: 0xffffe000,
    lime: 0x00ff0000,
    limegreen: 0x32cd3200,
    linen: 0xfaf0e600,
    magenta: 0xff00ff00,
    maroon: 0x80000000,
    mediumaquamarine: 0x66cdaa00,
    mediumblue: 0x0000cd00,
    mediumorchid: 0xba55d300,
    mediumpurple: 0x9370d800,
    mediumseagreen: 0x3cb37100,
    mediumslateblue: 0x7b68ee00,
    mediumspringgreen: 0x00fa9a00,
    mediumturquoise: 0x48d1cc00,
    mediumvioletred: 0xc7158500,
    midnightblue: 0x19197000,
    mintcream: 0xf5fffa00,
    mistyrose: 0xffe4e100,
    moccasin: 0xffe4b500,
    navajowhite: 0xffdead00,
    navy: 0x00008000,
    oldlace: 0xfdf5e600,
    olive: 0x80800000,
    olivedrab: 0x6b8e2300,
    orange: 0xffa50000,
    orangered: 0xff450000,
    orchid: 0xda70d600,
    palegoldenrod: 0xeee8aa00,
    palegreen: 0x98fb9800,
    paleturquoise: 0xafeeee00,
    palevioletred: 0xd8709300,
    papayawhip: 0xffefd500,
    peachpuff: 0xffdab900,
    peru: 0xcd853f00,
    pink: 0xffc0cb00,
    plum: 0xdda0dd00,
    powderblue: 0xb0e0e600,
    purple: 0x80008000,
    red: 0xff000000,
    rosybrown: 0xbc8f8f00,
    royalblue: 0x4169e100,
    saddlebrown: 0x8b451300,
    salmon: 0xfa807200,
    sandybrown: 0xf4a46000,
    seagreen: 0x2e8b5700,
    seashell: 0xfff5ee00,
    sienna: 0xa0522d00,
    silver: 0xc0c0c000,
    skyblue: 0x87ceeb00,
    slateblue: 0x6a5acd00,
    slategray: 0x70809000,
    slategrey: 0x70809000,
    snow: 0xfffafa00,
    springgreen: 0x00ff7f00,
    steelblue: 0x4682b400,
    tan: 0xd2b48c00,
    teal: 0x00808000,
    thistle: 0xd8bfd800,
    tomato: 0xff634700,
    turquoise: 0x40e0d000,
    violet: 0xee82ee00,
    wheat: 0xf5deb300,
    white: 0xffffff00,
    whitesmoke: 0xf5f5f500,
    yellow: 0xffff0000,
    yellowgreen: 0x9acd3200,
  };

  export function htmlColor(colorName: string, opacity: number | null = null): number {
    const m = HTML_COLOR_REGEXP.exec(String(colorName));
    if (m) {
      opacity ??= m[2] != null ? Math.round(parseFloat(m[2]) * 255.0) : 0xff;
      const baseColorName = m[1].replace(/[^a-z]+/gi, "").toLowerCase();
      if (Object.hasOwn(PREDEFINED_COLORS, baseColorName)) {
        return (PREDEFINED_COLORS[baseColorName] | opacity) >>> 0;
      }
    }
    throw new ArgumentError(`Unknown color name ${colorName}!`);
  }

  export const BLACK = rgb(0, 0, 0);

  export const WHITE = rgb(255, 255, 255);

  export const TRANSPARENT = rgba(0, 0, 0, 0);

  export function samplesPerPixel(colorMode: number): number {
    switch (colorMode) {
      case ChunkyPNG.COLOR_INDEXED:
        return 1;
      case ChunkyPNG.COLOR_TRUECOLOR:
        return 3;
      case ChunkyPNG.COLOR_TRUECOLOR_ALPHA:
        return 4;
      case ChunkyPNG.COLOR_GRAYSCALE:
        return 1;
      case ChunkyPNG.COLOR_GRAYSCALE_ALPHA:
        return 2;
      default:
        throw new ChunkyPNG.NotSupported(
          `Don't know the number of samples for this colormode: ${colorMode}!`,
        );
    }
  }

  export function pixelBytesize(colorMode: number, depth = 8): number {
    if (depth < 8) return 1;
    return (pixelBitsize(colorMode, depth) + 7) >> 3;
  }

  export function pixelBitsize(colorMode: number, depth = 8): number {
    return samplesPerPixel(colorMode) * depth;
  }

  export function scanlineBytesize(colorMode: number, depth: number, width: number): number {
    return (pixelBitsize(colorMode, depth) * width + 7) >> 3;
  }

  export function passBytesize(
    colorMode: number,
    depth: number,
    width: number,
    height: number,
  ): number {
    if (width === 0 || height === 0) return 0;
    return (scanlineBytesize(colorMode, depth, width) + 1) * height;
  }
}
