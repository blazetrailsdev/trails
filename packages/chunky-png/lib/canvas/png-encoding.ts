import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { pack } from "@blazetrails/ruby-compat/array";
import { File } from "@blazetrails/ruby-compat/file";
import { rbInspect, rbObjRespondTo } from "@blazetrails/ruby-compat/object";
import { Zlib } from "@blazetrails/ruby-compat/zlib";
import type { Canvas } from "../canvas.js";
import { End, Header, ImageData, type ChunkIO } from "../chunk.js";
import { Color } from "../color.js";
import { Datastream } from "../datastream.js";
import type { Palette } from "../palette.js";
import { ChunkyPNG } from "../namespaces.js";

declare module "../canvas.js" {
  interface Canvas {
    encodingPalette: Palette | null;
    write: (typeof PNGEncoding)["write"];
    save: (typeof PNGEncoding)["save"];
    toBlob: (typeof PNGEncoding)["toBlob"];
    toString: (typeof PNGEncoding)["toString"];
    toDatastream(constraints?: EncodingConstraints | EncodingPreset): Datastream;
    determinePngEncoding: (typeof PNGEncoding)["determinePngEncoding"];
    encodePngPixelstream: (typeof PNGEncoding)["encodePngPixelstream"];
    encodePngImageWithoutInterlacing: (typeof PNGEncoding)["encodePngImageWithoutInterlacing"];
    encodePngImageWithInterlacing: (typeof PNGEncoding)["encodePngImageWithInterlacing"];
    encodePngImagePassToStream: (typeof PNGEncoding)["encodePngImagePassToStream"];
    encodePngPixelsToScanlineMethod: (typeof PNGEncoding)["encodePngPixelsToScanlineMethod"];
    encodePngStrScanlineNone: (typeof PNGEncoding)["encodePngStrScanlineNone"];
    encodePngStrScanlineSub: (typeof PNGEncoding)["encodePngStrScanlineSub"];
    encodePngStrScanlineUp: (typeof PNGEncoding)["encodePngStrScanlineUp"];
    encodePngStrScanlineAverage: (typeof PNGEncoding)["encodePngStrScanlineAverage"];
    encodePngStrScanlinePaeth: (typeof PNGEncoding)["encodePngStrScanlinePaeth"];
  }
}

export interface EncodingConstraints {
  colorMode?: number | null;
  bitDepth?: number | null;
  interlace?: boolean | number | null;
  compression?: number | null;
  filtering?: number | null;
}

export type EncodingPreset =
  | "fastRgb"
  | "fastRgba"
  | "bestCompression"
  | "goodCompression"
  | "noCompression"
  | "blackAndWhite";

interface Encoding {
  colorMode: number;
  bitDepth: number;
  interlace: number;
  compression: number;
  filtering: number;
}

type ScanlineEncoder = (this: Canvas, pixels: (number | undefined)[]) => Uint8Array;

type ScanlineFilter = (
  this: Canvas,
  stream: number[],
  pos: number,
  prevPos: number | null,
  lineWidth: number,
  pixelSize: number,
) => void;

export const PNGEncoding = {
  get encodingPalette(): Palette | null {
    return null;
  },
  set encodingPalette(value: Palette | null) {
    Object.defineProperty(this, "encodingPalette", {
      value,
      writable: true,
      enumerable: true,
      configurable: true,
    });
  },
  write(this: Canvas, io: ChunkIO, constraints: EncodingConstraints | EncodingPreset = {}): void {
    this.toDatastream(constraints).write(io);
  },

  save(
    this: Canvas,
    filename: string,
    constraints: EncodingConstraints | EncodingPreset = {},
  ): void {
    File.open(filename, "wb", (io) => this.write(io, constraints));
  },

  toBlob(this: Canvas, constraints: EncodingConstraints | EncodingPreset = {}): Uint8Array {
    return this.toDatastream(constraints).toBlob();
  },

  toString(this: Canvas, constraints: EncodingConstraints | EncodingPreset = {}): Uint8Array {
    return this.toBlob(constraints);
  },

  toDatastream(this: Canvas, constraints: EncodingConstraints | EncodingPreset = {}): Datastream {
    const encoding = this.determinePngEncoding(constraints);

    const ds = new Datastream();
    ds.headerChunk = new Header({
      width: this.width,
      height: this.height,
      color: encoding.colorMode,
      depth: encoding.bitDepth,
      interlace: encoding.interlace,
    });

    if (encoding.colorMode === ChunkyPNG.COLOR_INDEXED) {
      ds.paletteChunk = this.encodingPalette!.toPlteChunk();
      if (!this.encodingPalette!.isOpaque()) {
        ds.transparencyChunk = this.encodingPalette!.toTrnsChunk();
      }
    }
    const data = this.encodePngPixelstream(
      encoding.colorMode,
      encoding.bitDepth,
      encoding.interlace,
      encoding.filtering,
    );
    ds.dataChunks = ImageData.splitInChunks(data, encoding.compression);
    ds.endChunk = new End();
    return ds;
  },

  /** @internal */
  determinePngEncoding(
    this: Canvas,
    constraints: EncodingConstraints | EncodingPreset = {},
  ): Encoding {
    let encoding: EncodingConstraints;
    switch (constraints) {
      case "fastRgb":
        encoding = { colorMode: ChunkyPNG.COLOR_TRUECOLOR, compression: Zlib.BEST_SPEED };
        break;
      case "fastRgba":
        encoding = { colorMode: ChunkyPNG.COLOR_TRUECOLOR_ALPHA, compression: Zlib.BEST_SPEED };
        break;
      case "bestCompression":
        encoding = { compression: Zlib.BEST_COMPRESSION, filtering: ChunkyPNG.FILTER_PAETH };
        break;
      case "goodCompression":
        encoding = { compression: Zlib.BEST_COMPRESSION, filtering: ChunkyPNG.FILTER_NONE };
        break;
      case "noCompression":
        encoding = { compression: Zlib.NO_COMPRESSION };
        break;
      case "blackAndWhite":
        encoding = { colorMode: ChunkyPNG.COLOR_GRAYSCALE, bitDepth: 1 };
        break;
      default:
        if (typeof constraints === "object" && constraints !== null) {
          encoding = constraints;
        } else {
          throw new ChunkyPNG.Exception(`Unknown encoding preset: ${rbInspect(constraints)}`);
        }
    }

    if (encoding.colorMode != null) {
      if (encoding.colorMode === ChunkyPNG.COLOR_INDEXED) {
        this.encodingPalette = this.palette();
        encoding.bitDepth ??= this.encodingPalette.determineBitDepth();
      } else {
        encoding.bitDepth ??= 8;
      }
    } else {
      this.encodingPalette = this.palette();
      const [suggestedColorMode, suggestedBitDepth] = this.encodingPalette.bestColorSettings();
      encoding.colorMode ??= suggestedColorMode;
      encoding.bitDepth ??= suggestedBitDepth;
    }

    encoding.compression ??= Zlib.DEFAULT_COMPRESSION;

    switch (encoding.interlace) {
      case null:
      case undefined:
      case false:
        encoding.interlace = ChunkyPNG.INTERLACING_NONE;
        break;
      case true:
        encoding.interlace = ChunkyPNG.INTERLACING_ADAM7;
        break;
    }

    if (encoding.filtering == null) {
      const compression = encoding.compression;
      if (compression === Zlib.BEST_COMPRESSION) {
        encoding.filtering = ChunkyPNG.FILTER_PAETH;
      } else if (compression >= Zlib.NO_COMPRESSION && compression <= Zlib.BEST_SPEED) {
        encoding.filtering = ChunkyPNG.FILTER_NONE;
      } else {
        encoding.filtering = ChunkyPNG.FILTER_UP;
      }
    }
    return encoding as Encoding;
  },

  /** @internal */
  encodePngPixelstream(
    this: Canvas,
    colorMode = ChunkyPNG.COLOR_TRUECOLOR,
    bitDepth = 8,
    interlace = ChunkyPNG.INTERLACING_NONE,
    filtering = ChunkyPNG.FILTER_NONE,
  ): Uint8Array {
    if (colorMode === ChunkyPNG.COLOR_INDEXED) {
      if (this.encodingPalette == null || !this.encodingPalette.isCanEncode()) {
        throw new ChunkyPNG.ExpectationFailed("This palette is not suitable for encoding!");
      }
      if (this.encodingPalette.size > 1 << bitDepth) {
        throw new ChunkyPNG.ExpectationFailed("This palette has too many colors!");
      }
    }

    switch (interlace) {
      case ChunkyPNG.INTERLACING_NONE:
        return this.encodePngImageWithoutInterlacing(colorMode, bitDepth, filtering);
      case ChunkyPNG.INTERLACING_ADAM7:
        return this.encodePngImageWithInterlacing(colorMode, bitDepth, filtering);
      default:
        throw new ChunkyPNG.NotSupported(`Unknown interlacing method: ${interlace}!`);
    }
  },

  /** @internal */
  encodePngImageWithoutInterlacing(
    this: Canvas,
    colorMode: number,
    bitDepth = 8,
    filtering = ChunkyPNG.FILTER_NONE,
  ): Uint8Array {
    const stream: number[] = [];
    this.encodePngImagePassToStream(stream, colorMode, bitDepth, filtering);
    return Uint8Array.from(stream);
  },

  /** @internal */
  encodePngImageWithInterlacing(
    this: Canvas,
    colorMode: number,
    bitDepth = 8,
    filtering = ChunkyPNG.FILTER_NONE,
  ): Uint8Array {
    const stream: number[] = [];
    for (let pass = 0; pass <= 6; pass++) {
      const subcanvas = (this.constructor as typeof Canvas).adam7ExtractPass(pass, this);
      subcanvas.encodingPalette = this.encodingPalette;
      subcanvas.encodePngImagePassToStream(stream, colorMode, bitDepth, filtering);
    }
    return Uint8Array.from(stream);
  },

  /** @internal */
  encodePngImagePassToStream(
    this: Canvas,
    stream: number[],
    colorMode: number,
    bitDepth: number,
    filtering: number,
  ): void {
    const startPos = stream.length;
    const pixelSize = Color.pixelBytesize(colorMode);
    const lineWidth = Color.scanlineBytesize(colorMode, bitDepth, this.width);

    const encodeMethod = this.encodePngPixelsToScanlineMethod(colorMode, bitDepth);
    let filterMethod: ScanlineFilter | null;
    switch (filtering) {
      case ChunkyPNG.FILTER_NONE:
        filterMethod = null;
        break;
      case ChunkyPNG.FILTER_SUB:
        filterMethod = this.encodePngStrScanlineSub;
        break;
      case ChunkyPNG.FILTER_UP:
        filterMethod = this.encodePngStrScanlineUp;
        break;
      case ChunkyPNG.FILTER_AVERAGE:
        filterMethod = this.encodePngStrScanlineAverage;
        break;
      case ChunkyPNG.FILTER_PAETH:
        filterMethod = this.encodePngStrScanlinePaeth;
        break;
      default:
        throw new ArgumentError(`Filtering method ${filtering} is not supported`);
    }

    const encoder = (this as unknown as Record<string, ScanlineEncoder>)[encodeMethod];
    for (let y = 0; y <= this.height - 1; y++) {
      for (const byte of encoder.call(this, this.row(y))) stream.push(byte);
    }

    if (filterMethod) {
      for (let y = this.height - 1; y >= 0; y--) {
        const pos = startPos + y * (lineWidth + 1);
        const prevPos = y === 0 ? null : pos - (lineWidth + 1);
        filterMethod.call(this, stream, pos, prevPos, lineWidth, pixelSize);
      }
    }
  },

  /** @internal */
  encodePngPixelsToScanlineTruecolor8bit(this: Canvas, pixels: number[]): Uint8Array {
    return pack(pixels, `x${"NX".repeat(this.width)}`);
  },

  /** @internal */
  encodePngPixelsToScanlineTruecolorAlpha8bit(this: Canvas, pixels: number[]): Uint8Array {
    return pack(pixels, `xN${this.width}`);
  },

  /** @internal */
  encodePngPixelsToScanlineIndexed1bit(this: Canvas, pixels: number[]): Uint8Array {
    const chars: number[] = [];
    const p = this.encodingPalette!;
    for (let i = 0; i < pixels.length; i += 8) {
      chars.push(
        (p.index(pixels[i]) << 7) |
          (p.index(pixels[i + 1]) << 6) |
          (p.index(pixels[i + 2]) << 5) |
          (p.index(pixels[i + 3]) << 4) |
          (p.index(pixels[i + 4]) << 3) |
          (p.index(pixels[i + 5]) << 2) |
          (p.index(pixels[i + 6]) << 1) |
          p.index(pixels[i + 7]),
      );
    }
    return pack(chars, "xC*");
  },

  /** @internal */
  encodePngPixelsToScanlineIndexed2bit(this: Canvas, pixels: number[]): Uint8Array {
    const chars: number[] = [];
    const p = this.encodingPalette!;
    for (let i = 0; i < pixels.length; i += 4) {
      chars.push(
        (p.index(pixels[i]) << 6) |
          (p.index(pixels[i + 1]) << 4) |
          (p.index(pixels[i + 2]) << 2) |
          p.index(pixels[i + 3]),
      );
    }
    return pack(chars, "xC*");
  },

  /** @internal */
  encodePngPixelsToScanlineIndexed4bit(this: Canvas, pixels: number[]): Uint8Array {
    const chars: number[] = [];
    const p = this.encodingPalette!;
    for (let i = 0; i < pixels.length; i += 2) {
      chars.push((p.index(pixels[i]) << 4) | p.index(pixels[i + 1]));
    }
    return pack(chars, "xC*");
  },

  /** @internal */
  encodePngPixelsToScanlineIndexed8bit(this: Canvas, pixels: number[]): Uint8Array {
    return pack(
      pixels.map((p) => this.encodingPalette!.index(p)),
      `xC${this.width}`,
    );
  },

  /** @internal */
  encodePngPixelsToScanlineGrayscale1bit(this: Canvas, pixels: number[]): Uint8Array {
    const chars: number[] = [];
    const bit = (p: number | undefined, shift: number): number =>
      p == null ? 0 : ((p & 0x0000ffff) >> 15) << shift;
    for (let i = 0; i < pixels.length; i += 8) {
      chars.push(
        bit(pixels[i], 7) |
          bit(pixels[i + 1], 6) |
          bit(pixels[i + 2], 5) |
          bit(pixels[i + 3], 4) |
          bit(pixels[i + 4], 3) |
          bit(pixels[i + 5], 2) |
          bit(pixels[i + 6], 1) |
          bit(pixels[i + 7], 0),
      );
    }
    return pack(chars, "xC*");
  },

  /** @internal */
  encodePngPixelsToScanlineGrayscale2bit(this: Canvas, pixels: number[]): Uint8Array {
    const chars: number[] = [];
    const bits = (p: number | undefined, shift: number): number =>
      p == null ? 0 : ((p & 0x0000ffff) >> 14) << shift;
    for (let i = 0; i < pixels.length; i += 4) {
      chars.push(
        bits(pixels[i], 6) |
          bits(pixels[i + 1], 4) |
          bits(pixels[i + 2], 2) |
          bits(pixels[i + 3], 0),
      );
    }
    return pack(chars, "xC*");
  },

  /** @internal */
  encodePngPixelsToScanlineGrayscale4bit(this: Canvas, pixels: number[]): Uint8Array {
    const chars: number[] = [];
    for (let i = 0; i < pixels.length; i += 2) {
      const p1 = pixels[i];
      const p2 = pixels[i + 1];
      chars.push(
        (p1 == null ? 0 : ((p1 & 0x0000ffff) >> 12) << 4) |
          (p2 == null ? 0 : (p2 & 0x0000ffff) >> 12),
      );
    }
    return pack(chars, "xC*");
  },

  /** @internal */
  encodePngPixelsToScanlineGrayscale8bit(this: Canvas, pixels: number[]): Uint8Array {
    return pack(
      pixels.map((p) => p >>> 8),
      `xC${this.width}`,
    );
  },

  /** @internal */
  encodePngPixelsToScanlineGrayscaleAlpha8bit(this: Canvas, pixels: number[]): Uint8Array {
    return pack(pixels, `xn${this.width}`);
  },

  /** @internal */
  encodePngPixelsToScanlineMethod(this: Canvas, colorMode: number, depth: number): string {
    let encoderMethod: string | undefined;
    switch (colorMode) {
      case ChunkyPNG.COLOR_TRUECOLOR:
        encoderMethod = `encodePngPixelsToScanlineTruecolor${depth}bit`;
        break;
      case ChunkyPNG.COLOR_TRUECOLOR_ALPHA:
        encoderMethod = `encodePngPixelsToScanlineTruecolorAlpha${depth}bit`;
        break;
      case ChunkyPNG.COLOR_INDEXED:
        encoderMethod = `encodePngPixelsToScanlineIndexed${depth}bit`;
        break;
      case ChunkyPNG.COLOR_GRAYSCALE:
        encoderMethod = `encodePngPixelsToScanlineGrayscale${depth}bit`;
        break;
      case ChunkyPNG.COLOR_GRAYSCALE_ALPHA:
        encoderMethod = `encodePngPixelsToScanlineGrayscaleAlpha${depth}bit`;
        break;
    }

    if (encoderMethod === undefined || !rbObjRespondTo(this, encoderMethod)) {
      throw new ChunkyPNG.NotSupported(
        `No encoder found for color mode ${colorMode} and ${depth}-bit depth!`,
      );
    }
    return encoderMethod;
  },

  /** @internal */
  encodePngStrScanlineNone(
    this: Canvas,
    _stream: number[],
    _pos: number,
    _prevPos: number | null,
    _lineWidth: number,
    _pixelSize: number,
  ): void {},

  /** @internal */
  encodePngStrScanlineSub(
    this: Canvas,
    stream: number[],
    pos: number,
    _prevPos: number | null,
    lineWidth: number,
    pixelSize: number,
  ): void {
    for (let i = lineWidth; i >= 1; i--) {
      const a = i > pixelSize ? stream[pos + i - pixelSize] : 0;
      stream[pos + i] = (stream[pos + i] - a) & 0xff;
    }
    stream[pos] = ChunkyPNG.FILTER_SUB;
  },

  /** @internal */
  encodePngStrScanlineUp(
    this: Canvas,
    stream: number[],
    pos: number,
    prevPos: number | null,
    lineWidth: number,
    _pixelSize: number,
  ): void {
    for (let i = lineWidth; i >= 1; i--) {
      const b = prevPos != null ? stream[prevPos + i] : 0;
      stream[pos + i] = (stream[pos + i] - b) & 0xff;
    }
    stream[pos] = ChunkyPNG.FILTER_UP;
  },

  /** @internal */
  encodePngStrScanlineAverage(
    this: Canvas,
    stream: number[],
    pos: number,
    prevPos: number | null,
    lineWidth: number,
    pixelSize: number,
  ): void {
    for (let i = lineWidth; i >= 1; i--) {
      const a = i > pixelSize ? stream[pos + i - pixelSize] : 0;
      const b = prevPos != null ? stream[prevPos + i] : 0;
      stream[pos + i] = (stream[pos + i] - ((a + b) >> 1)) & 0xff;
    }
    stream[pos] = ChunkyPNG.FILTER_AVERAGE;
  },

  /** @internal */
  encodePngStrScanlinePaeth(
    this: Canvas,
    stream: number[],
    pos: number,
    prevPos: number | null,
    lineWidth: number,
    pixelSize: number,
  ): void {
    for (let i = lineWidth; i >= 1; i--) {
      const a = i > pixelSize ? stream[pos + i - pixelSize] : 0;
      const b = prevPos != null ? stream[prevPos + i] : 0;
      const c = prevPos != null && i > pixelSize ? stream[prevPos + i - pixelSize] : 0;
      const p = a + b - c;
      const pa = Math.abs(p - a);
      const pb = Math.abs(p - b);
      const pc = Math.abs(p - c);
      let pr: number;
      if (pa <= pb && pa <= pc) {
        pr = a;
      } else {
        pr = pb <= pc ? b : c;
      }

      stream[pos + i] = (stream[pos + i] - pr) & 0xff;
    }
    stream[pos] = ChunkyPNG.FILTER_PAETH;
  },
};
