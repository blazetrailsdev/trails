import { unpack } from "@blazetrails/ruby-compat/array";
import { eachSlice } from "@blazetrails/ruby-compat/enumerable";
import { rbObjRespondTo } from "@blazetrails/ruby-compat/object";
import { rbStrPlus } from "@blazetrails/ruby-compat/string/method-table";
import type { Canvas } from "../canvas.js";
import { Color } from "../color.js";
import { Datastream } from "../datastream.js";
import { Palette } from "../palette.js";
import { ChunkyPNG } from "../namespaces.js";

declare module "../canvas.js" {
  namespace Canvas {
    let fromBlob: (typeof PNGDecoding)["fromBlob"];
    let fromString: (typeof PNGDecoding)["fromString"];
    let fromFile: (typeof PNGDecoding)["fromFile"];
    let fromIo: (typeof PNGDecoding)["fromIo"];
    let fromStream: (typeof PNGDecoding)["fromStream"];
    let fromDatastream: (typeof PNGDecoding)["fromDatastream"];
    let decodePngPixelstream: (typeof PNGDecoding)["decodePngPixelstream"];
    let decodePngWithoutInterlacing: (typeof PNGDecoding)["decodePngWithoutInterlacing"];
    let decodePngWithAdam7Interlacing: (typeof PNGDecoding)["decodePngWithAdam7Interlacing"];
    let decodePngExtract4bitValue: (typeof PNGDecoding)["decodePngExtract4bitValue"];
    let decodePngExtract2bitValue: (typeof PNGDecoding)["decodePngExtract2bitValue"];
    let decodePngExtract1bitValue: (typeof PNGDecoding)["decodePngExtract1bitValue"];
    let decodePngResample16bitValue: (typeof PNGDecoding)["decodePngResample16bitValue"];
    let decodePngResample8bitValue: (typeof PNGDecoding)["decodePngResample8bitValue"];
    let decodePngResample4bitValue: (typeof PNGDecoding)["decodePngResample4bitValue"];
    let decodePngResample2bitValue: (typeof PNGDecoding)["decodePngResample2bitValue"];
    let decodePngResample1bitValue: (typeof PNGDecoding)["decodePngResample1bitValue"];
    let decodePngPixelsFromScanlineIndexed1bit: (typeof PNGDecoding)["decodePngPixelsFromScanlineIndexed1bit"];
    let decodePngPixelsFromScanlineIndexed2bit: (typeof PNGDecoding)["decodePngPixelsFromScanlineIndexed2bit"];
    let decodePngPixelsFromScanlineIndexed4bit: (typeof PNGDecoding)["decodePngPixelsFromScanlineIndexed4bit"];
    let decodePngPixelsFromScanlineIndexed8bit: (typeof PNGDecoding)["decodePngPixelsFromScanlineIndexed8bit"];
    let decodePngPixelsFromScanlineTruecolorAlpha8bit: (typeof PNGDecoding)["decodePngPixelsFromScanlineTruecolorAlpha8bit"];
    let decodePngPixelsFromScanlineTruecolorAlpha16bit: (typeof PNGDecoding)["decodePngPixelsFromScanlineTruecolorAlpha16bit"];
    let decodePngPixelsFromScanlineTruecolor8bit: (typeof PNGDecoding)["decodePngPixelsFromScanlineTruecolor8bit"];
    let decodePngPixelsFromScanlineTruecolor16bit: (typeof PNGDecoding)["decodePngPixelsFromScanlineTruecolor16bit"];
    let decodePngPixelsFromScanlineGrayscaleAlpha8bit: (typeof PNGDecoding)["decodePngPixelsFromScanlineGrayscaleAlpha8bit"];
    let decodePngPixelsFromScanlineGrayscaleAlpha16bit: (typeof PNGDecoding)["decodePngPixelsFromScanlineGrayscaleAlpha16bit"];
    let decodePngPixelsFromScanlineGrayscale1bit: (typeof PNGDecoding)["decodePngPixelsFromScanlineGrayscale1bit"];
    let decodePngPixelsFromScanlineGrayscale2bit: (typeof PNGDecoding)["decodePngPixelsFromScanlineGrayscale2bit"];
    let decodePngPixelsFromScanlineGrayscale4bit: (typeof PNGDecoding)["decodePngPixelsFromScanlineGrayscale4bit"];
    let decodePngPixelsFromScanlineGrayscale8bit: (typeof PNGDecoding)["decodePngPixelsFromScanlineGrayscale8bit"];
    let decodePngPixelsFromScanlineGrayscale16bit: (typeof PNGDecoding)["decodePngPixelsFromScanlineGrayscale16bit"];
    let decodePngPixelsFromScanlineMethod: (typeof PNGDecoding)["decodePngPixelsFromScanlineMethod"];
    let decodePngImagePass: (typeof PNGDecoding)["decodePngImagePass"];
    let decodePngStrScanline: (typeof PNGDecoding)["decodePngStrScanline"];
    let decodePngStrScanlineSubNone: (typeof PNGDecoding)["decodePngStrScanlineSubNone"];
    let decodePngStrScanlineSub: (typeof PNGDecoding)["decodePngStrScanlineSub"];
    let decodePngStrScanlineUp: (typeof PNGDecoding)["decodePngStrScanlineUp"];
    let decodePngStrScanlineAverage: (typeof PNGDecoding)["decodePngStrScanlineAverage"];
    let decodePngStrScanlinePaeth: (typeof PNGDecoding)["decodePngStrScanlinePaeth"];
  }
}

type CanvasClass = typeof Canvas;

type DatastreamIO = Parameters<typeof Datastream.fromIo>[0];

type PixelDecoder = (
  stream: Uint8Array,
  pos: number,
  width: number,
  decodingPalette: Palette | null,
) => number[];

export const PNGDecoding = {
  fromBlob(this: CanvasClass, str: Uint8Array): Canvas {
    return this.fromDatastream(Datastream.fromBlob(str));
  },

  fromString(this: CanvasClass, str: Uint8Array): Canvas {
    return this.fromBlob(str);
  },

  async fromFile(this: CanvasClass, filename: string): Promise<Canvas> {
    return this.fromDatastream(await Datastream.fromFile(filename));
  },

  fromIo(this: CanvasClass, io: DatastreamIO): Canvas {
    return this.fromDatastream(Datastream.fromIo(io));
  },

  fromStream(this: CanvasClass, io: DatastreamIO): Canvas {
    return this.fromIo(io);
  },

  fromDatastream(this: CanvasClass, ds: Datastream): Canvas {
    const width = ds.headerChunk.width;
    const height = ds.headerChunk.height;
    const colorMode = ds.headerChunk.color;
    const interlace = ds.headerChunk.interlace;
    const depth = ds.headerChunk.depth;

    if (width === 0 || height === 0) {
      throw new ChunkyPNG.ExpectationFailed(
        `Invalid image size, width: ${width}, height: ${height}`,
      );
    }

    let decodingPalette: Palette | null = null;
    let transparentColor: number | null = null;
    switch (colorMode) {
      case ChunkyPNG.COLOR_INDEXED:
        decodingPalette = Palette.fromChunks(ds.paletteChunk, ds.transparencyChunk);
        break;
      case ChunkyPNG.COLOR_TRUECOLOR:
        if (ds.transparencyChunk) transparentColor = ds.transparencyChunk.truecolorEntry(depth);
        break;
      case ChunkyPNG.COLOR_GRAYSCALE:
        if (ds.transparencyChunk) transparentColor = ds.transparencyChunk.grayscaleEntry(depth);
        break;
    }

    return this.decodePngPixelstream(
      ds.imagedata(),
      width,
      height,
      colorMode,
      depth,
      interlace,
      decodingPalette,
      transparentColor,
    );
  },

  decodePngPixelstream(
    this: CanvasClass,
    stream: Uint8Array,
    width: number,
    height: number,
    colorMode: number,
    depth: number,
    interlace: number,
    decodingPalette: Palette | null,
    transparentColor: number | null,
  ): Canvas {
    if (decodingPalette && !decodingPalette.isCanDecode()) {
      throw new ChunkyPNG.ExpectationFailed("This palette is not suitable for decoding!");
    }

    let image: Canvas;
    switch (interlace) {
      case ChunkyPNG.INTERLACING_NONE:
        image = this.decodePngWithoutInterlacing(
          stream,
          width,
          height,
          colorMode,
          depth,
          decodingPalette,
        );
        break;
      case ChunkyPNG.INTERLACING_ADAM7:
        image = this.decodePngWithAdam7Interlacing(
          stream,
          width,
          height,
          colorMode,
          depth,
          decodingPalette,
        );
        break;
      default:
        throw new ChunkyPNG.NotSupported(
          `Don't know how the handle interlacing method ${interlace}!`,
        );
    }

    if (transparentColor != null) {
      image.pixels.forEach((c, i) => {
        image.pixels[i] = c === transparentColor ? Color.TRANSPARENT : c;
      });
    }
    return image;
  },

  /** @internal */
  decodePngWithoutInterlacing(
    this: CanvasClass,
    stream: Uint8Array,
    width: number,
    height: number,
    colorMode: number,
    depth: number,
    decodingPalette: Palette | null,
  ): Canvas {
    return this.decodePngImagePass(stream, width, height, colorMode, depth, 0, decodingPalette);
  },

  /** @internal */
  decodePngWithAdam7Interlacing(
    this: CanvasClass,
    stream: Uint8Array,
    width: number,
    height: number,
    colorMode: number,
    depth: number,
    decodingPalette: Palette | null,
  ): Canvas {
    const canvas = new this(width, height);
    let startPos = 0;
    for (let pass = 0; pass < 7; pass++) {
      const [smWidth, smHeight] = this.adam7PassSize(pass, width, height);
      const sm = this.decodePngImagePass(
        stream,
        smWidth,
        smHeight,
        colorMode,
        depth,
        startPos,
        decodingPalette,
      );
      this.adam7MergePass(pass, canvas, sm);
      startPos += Color.passBytesize(colorMode, depth, smWidth, smHeight);
    }
    return canvas;
  },

  /** @internal */
  decodePngExtract4bitValue(byte: number, index: number): number {
    return (index & 0x01) === 0 ? (byte & 0xf0) >> 4 : byte & 0x0f;
  },

  /** @internal */
  decodePngExtract2bitValue(byte: number, index: number): number {
    const bitshift = 6 - ((index & 0x03) << 1);
    return (byte & (0x03 << bitshift)) >> bitshift;
  },

  /** @internal */
  decodePngExtract1bitValue(byte: number, index: number): number {
    const bitshift = 7 - (index & 0x07);
    return (byte & (0x01 << bitshift)) >> bitshift;
  },

  /** @internal */
  decodePngResample16bitValue(value: number): number {
    return value >> 8;
  },

  /** @internal */
  decodePngResample8bitValue(value: number): number {
    return value;
  },

  /** @internal */
  decodePngResample4bitValue(value: number): number {
    return (value << 4) | value;
  },

  /** @internal */
  decodePngResample2bitValue(value: number): number {
    return (value << 6) | (value << 4) | (value << 2) | value;
  },

  /** @internal */
  decodePngResample1bitValue(value: number): number {
    return value === 0x01 ? 0xff : 0x00;
  },

  /** @internal */
  decodePngPixelsFromScanlineIndexed1bit(
    this: CanvasClass,
    stream: Uint8Array,
    pos: number,
    width: number,
    decodingPalette: Palette,
  ): number[] {
    return Array.from({ length: width }, (_, index) => {
      const palettePos = this.decodePngExtract1bitValue(stream[pos + 1 + (index >> 3)], index);
      return decodingPalette.get(palettePos)!;
    });
  },

  /** @internal */
  decodePngPixelsFromScanlineIndexed2bit(
    this: CanvasClass,
    stream: Uint8Array,
    pos: number,
    width: number,
    decodingPalette: Palette,
  ): number[] {
    return Array.from({ length: width }, (_, index) => {
      const palettePos = this.decodePngExtract2bitValue(stream[pos + 1 + (index >> 2)], index);
      return decodingPalette.get(palettePos)!;
    });
  },

  /** @internal */
  decodePngPixelsFromScanlineIndexed4bit(
    this: CanvasClass,
    stream: Uint8Array,
    pos: number,
    width: number,
    decodingPalette: Palette,
  ): number[] {
    return Array.from({ length: width }, (_, index) => {
      const palettePos = this.decodePngExtract4bitValue(stream[pos + 1 + (index >> 1)], index);
      return decodingPalette.get(palettePos)!;
    });
  },

  /** @internal */
  decodePngPixelsFromScanlineIndexed8bit(
    stream: Uint8Array,
    pos: number,
    width: number,
    decodingPalette: Palette,
  ): number[] {
    const pixels: number[] = [];
    for (let i = 1; i <= width; i++) pixels.push(decodingPalette.get(stream[pos + i])!);
    return pixels;
  },

  /** @internal */
  decodePngPixelsFromScanlineTruecolorAlpha8bit(
    stream: Uint8Array,
    pos: number,
    width: number,
    _decodingPalette: Palette | null,
  ): number[] {
    return unpack(stream, `@${pos + 1}N${width}`) as number[];
  },

  /** @internal */
  decodePngPixelsFromScanlineTruecolorAlpha16bit(
    this: CanvasClass,
    stream: Uint8Array,
    pos: number,
    width: number,
    _decodingPalette: Palette | null,
  ): number[] {
    const pixels: number[] = [];
    eachSlice<number, number[]>(
      unpack(stream, `@${pos + 1}n${width * 4}`) as number[],
      4,
      ([r, g, b, a]) => {
        pixels.push(
          Color.rgba(
            this.decodePngResample16bitValue(r),
            this.decodePngResample16bitValue(g),
            this.decodePngResample16bitValue(b),
            this.decodePngResample16bitValue(a),
          ),
        );
      },
    );
    return pixels;
  },

  /** @internal */
  decodePngPixelsFromScanlineTruecolor8bit(
    stream: Uint8Array,
    pos: number,
    width: number,
    _decodingPalette: Palette | null,
  ): number[] {
    return (unpack(stream, `@${pos + 1}${"NX".repeat(width)}`) as number[]).map(
      (c) => (c | 0x000000ff) >>> 0,
    );
  },

  /** @internal */
  decodePngPixelsFromScanlineTruecolor16bit(
    this: CanvasClass,
    stream: Uint8Array,
    pos: number,
    width: number,
    _decodingPalette: Palette | null,
  ): number[] {
    const pixels: number[] = [];
    eachSlice<number, number[]>(
      unpack(stream, `@${pos + 1}n${width * 3}`) as number[],
      3,
      ([r, g, b]) => {
        pixels.push(
          Color.rgb(
            this.decodePngResample16bitValue(r),
            this.decodePngResample16bitValue(g),
            this.decodePngResample16bitValue(b),
          ),
        );
      },
    );
    return pixels;
  },

  /** @internal */
  decodePngPixelsFromScanlineGrayscaleAlpha8bit(
    stream: Uint8Array,
    pos: number,
    width: number,
    _decodingPalette: Palette | null,
  ): number[] {
    return Array.from({ length: width }, (_, i) =>
      Color.grayscaleAlpha(stream[pos + i * 2 + 1], stream[pos + i * 2 + 2]),
    );
  },

  /** @internal */
  decodePngPixelsFromScanlineGrayscaleAlpha16bit(
    this: CanvasClass,
    stream: Uint8Array,
    pos: number,
    width: number,
    _decodingPalette: Palette | null,
  ): number[] {
    const pixels: number[] = [];
    eachSlice<number, number[]>(
      unpack(stream, `@${pos + 1}n${width * 2}`) as number[],
      2,
      ([g, a]) => {
        pixels.push(
          Color.grayscaleAlpha(
            this.decodePngResample16bitValue(g),
            this.decodePngResample16bitValue(a),
          ),
        );
      },
    );
    return pixels;
  },

  /** @internal */
  decodePngPixelsFromScanlineGrayscale1bit(
    this: CanvasClass,
    stream: Uint8Array,
    pos: number,
    width: number,
    _decodingPalette: Palette | null,
  ): number[] {
    return Array.from({ length: width }, (_, index) => {
      const value = this.decodePngExtract1bitValue(stream[pos + 1 + (index >> 3)], index);
      return value === 1 ? Color.WHITE : Color.BLACK;
    });
  },

  /** @internal */
  decodePngPixelsFromScanlineGrayscale2bit(
    this: CanvasClass,
    stream: Uint8Array,
    pos: number,
    width: number,
    _decodingPalette: Palette | null,
  ): number[] {
    return Array.from({ length: width }, (_, index) => {
      const value = this.decodePngExtract2bitValue(stream[pos + 1 + (index >> 2)], index);
      return Color.grayscale(this.decodePngResample2bitValue(value));
    });
  },

  /** @internal */
  decodePngPixelsFromScanlineGrayscale4bit(
    this: CanvasClass,
    stream: Uint8Array,
    pos: number,
    width: number,
    _decodingPalette: Palette | null,
  ): number[] {
    return Array.from({ length: width }, (_, index) => {
      const value = this.decodePngExtract4bitValue(stream[pos + 1 + (index >> 1)], index);
      return Color.grayscale(this.decodePngResample4bitValue(value));
    });
  },

  /** @internal */
  decodePngPixelsFromScanlineGrayscale8bit(
    stream: Uint8Array,
    pos: number,
    width: number,
    _decodingPalette: Palette | null,
  ): number[] {
    const pixels: number[] = [];
    for (let i = 1; i <= width; i++) pixels.push(Color.grayscale(stream[pos + i]));
    return pixels;
  },

  /** @internal */
  decodePngPixelsFromScanlineGrayscale16bit(
    this: CanvasClass,
    stream: Uint8Array,
    pos: number,
    width: number,
    _decodingPalette: Palette | null,
  ): number[] {
    const values = unpack(stream, `@${pos + 1}n${width}`) as number[];
    return values.map((value) => Color.grayscale(this.decodePngResample16bitValue(value)));
  },

  /** @internal */
  decodePngPixelsFromScanlineMethod(this: CanvasClass, colorMode: number, depth: number): string {
    let decoderMethod: string | undefined;
    switch (colorMode) {
      case ChunkyPNG.COLOR_TRUECOLOR:
        decoderMethod = `decodePngPixelsFromScanlineTruecolor${depth}bit`;
        break;
      case ChunkyPNG.COLOR_TRUECOLOR_ALPHA:
        decoderMethod = `decodePngPixelsFromScanlineTruecolorAlpha${depth}bit`;
        break;
      case ChunkyPNG.COLOR_INDEXED:
        decoderMethod = `decodePngPixelsFromScanlineIndexed${depth}bit`;
        break;
      case ChunkyPNG.COLOR_GRAYSCALE:
        decoderMethod = `decodePngPixelsFromScanlineGrayscale${depth}bit`;
        break;
      case ChunkyPNG.COLOR_GRAYSCALE_ALPHA:
        decoderMethod = `decodePngPixelsFromScanlineGrayscaleAlpha${depth}bit`;
        break;
    }

    if (decoderMethod === undefined || !rbObjRespondTo(this, decoderMethod)) {
      throw new ChunkyPNG.NotSupported(
        `No decoder found for color mode ${colorMode} and ${depth}-bit depth!`,
      );
    }
    return decoderMethod;
  },

  /** @internal */
  decodePngImagePass(
    this: CanvasClass,
    stream: Uint8Array,
    width: number,
    height: number,
    colorMode: number,
    depth: number,
    startPos: number,
    decodingPalette: Palette | null,
  ): Canvas {
    const pixels: number[] = [];
    if (width > 0 && height > 0) {
      if (colorMode === ChunkyPNG.COLOR_TRUECOLOR) {
        stream = rbStrPlus(stream, ChunkyPNG.EXTRA_BYTE) as Uint8Array;
      }
      const pixelDecoder = this.decodePngPixelsFromScanlineMethod(colorMode, depth);
      const lineLength = Color.scanlineBytesize(colorMode, depth, width);
      const pixelSize = Color.pixelBytesize(colorMode, depth);

      if (!(stream.length - startPos >= Color.passBytesize(colorMode, depth, width, height))) {
        throw new ChunkyPNG.ExpectationFailed("Invalid stream length!");
      }
      let pos = startPos;
      let prevPos: number | null = null;
      for (let _ = 0; _ < height; _++) {
        this.decodePngStrScanline(stream, pos, prevPos, lineLength, pixelSize);
        pixels.push(
          ...(this as unknown as Record<string, PixelDecoder>)[pixelDecoder].call(
            this,
            stream,
            pos,
            width,
            decodingPalette,
          ),
        );

        prevPos = pos;
        pos += lineLength + 1;
      }
    }
    return new this(width, height, pixels);
  },

  /** @internal */
  decodePngStrScanline(
    this: CanvasClass,
    stream: Uint8Array,
    pos: number,
    prevPos: number | null,
    lineLength: number,
    pixelSize: number,
  ): void {
    switch (stream[pos]) {
      case ChunkyPNG.FILTER_NONE:
        break;
      case ChunkyPNG.FILTER_SUB:
        this.decodePngStrScanlineSub(stream, pos, prevPos, lineLength, pixelSize);
        break;
      case ChunkyPNG.FILTER_UP:
        this.decodePngStrScanlineUp(stream, pos, prevPos, lineLength, pixelSize);
        break;
      case ChunkyPNG.FILTER_AVERAGE:
        this.decodePngStrScanlineAverage(stream, pos, prevPos, lineLength, pixelSize);
        break;
      case ChunkyPNG.FILTER_PAETH:
        this.decodePngStrScanlinePaeth(stream, pos, prevPos, lineLength, pixelSize);
        break;
      default:
        throw new ChunkyPNG.NotSupported(`Unknown filter type: ${stream[pos]}!`);
    }
  },

  /** @internal */
  decodePngStrScanlineSubNone(
    _stream: Uint8Array,
    _pos: number,
    _prevPos: number | null,
    _lineLength: number,
    _pixelSize: number,
  ): void {},

  /** @internal */
  decodePngStrScanlineSub(
    stream: Uint8Array,
    pos: number,
    _prevPos: number | null,
    lineLength: number,
    pixelSize: number,
  ): void {
    for (let i = 1; i <= lineLength; i++) {
      stream[pos + i] =
        (stream[pos + i] + (i > pixelSize ? stream[pos + i - pixelSize] : 0)) & 0xff;
    }
  },

  /** @internal */
  decodePngStrScanlineUp(
    stream: Uint8Array,
    pos: number,
    prevPos: number | null,
    lineLength: number,
    _pixelSize: number,
  ): void {
    for (let i = 1; i <= lineLength; i++) {
      const up = prevPos != null ? stream[prevPos + i] : 0;
      stream[pos + i] = (stream[pos + i] + up) & 0xff;
    }
  },

  /** @internal */
  decodePngStrScanlineAverage(
    stream: Uint8Array,
    pos: number,
    prevPos: number | null,
    lineLength: number,
    pixelSize: number,
  ): void {
    for (let i = 1; i <= lineLength; i++) {
      const a = i > pixelSize ? stream[pos + i - pixelSize] : 0;
      const b = prevPos != null ? stream[prevPos + i] : 0;
      stream[pos + i] = (stream[pos + i] + ((a + b) >> 1)) & 0xff;
    }
  },

  /** @internal */
  decodePngStrScanlinePaeth(
    stream: Uint8Array,
    pos: number,
    prevPos: number | null,
    lineLength: number,
    pixelSize: number,
  ): void {
    for (let i = 1; i <= lineLength; i++) {
      const curPos = pos + i;
      const a = i > pixelSize ? stream[curPos - pixelSize] : 0;
      const b = prevPos != null ? stream[prevPos + i] : 0;
      const c = prevPos != null && i > pixelSize ? stream[prevPos + i - pixelSize] : 0;
      const p = a + b - c;
      const pa = Math.abs(p - a);
      const pb = Math.abs(p - b);
      const pc = Math.abs(p - c);
      const pr = pa <= pb ? (pa <= pc ? a : c) : pb <= pc ? b : c;
      stream[curPos] = (stream[curPos] + pr) & 0xff;
    }
  },
};
