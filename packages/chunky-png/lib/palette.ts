import { pack, unpack } from "@blazetrails/ruby-compat/array";
import { eachSlice } from "@blazetrails/ruby-compat/enumerable";
import { Palette as PaletteChunk, Transparency } from "./chunk.js";
import { Color } from "./color.js";
import { ChunkyPNG } from "./namespaces.js";

export class Palette extends Set<number> {
  protected _decodingMap: number[] | null = null;

  protected _encodingMap: Map<number, number>;

  constructor(enumerable: Iterable<number>, decodingMap: number[] | null = null) {
    super(Object.freeze([...enumerable].sort((x, y) => x - y)));
    if (decodingMap) this._decodingMap = decodingMap;
    this._encodingMap = new Map();
    Object.freeze(this);
  }

  static fromChunks(
    paletteChunk: PaletteChunk | null,
    transparencyChunk: Transparency | null = null,
  ): Palette | null {
    if (paletteChunk == null) return null;

    const decodingMap: number[] = [];
    let index = 0;

    const palatteBytes = unpack(paletteChunk.content, "C*") as number[];
    const alphaChannel = transparencyChunk
      ? (unpack(transparencyChunk.content, "C*") as number[])
      : [];

    index = 0;
    eachSlice(palatteBytes, 3, (bytes) => {
      bytes.push(index < alphaChannel.length ? alphaChannel[index] : Color.MAX);
      decodingMap.push(Color.rgba(...(bytes as [number, number, number, number])));
      index += 1;
    });

    return new this(decodingMap, decodingMap);
  }

  static fromCanvas(canvas: { pixels: number[] }): Palette {
    return new this([...new Set(canvas.pixels)].sort((x, y) => x - y));
  }

  static fromPixels(pixels: Iterable<number>): Palette {
    return new this(pixels);
  }

  isIndexable(): boolean {
    return this.size <= 256;
  }

  isOpaque(): boolean {
    return [...this].every((color) => Color.isOpaque(color));
  }

  isGrayscale(): boolean {
    return [...this].every((color) => Color.isGrayscale(color));
  }

  isBlackAndWhite(): boolean {
    const entries = [...this];
    return entries.length === 2 && entries[0] === Color.BLACK && entries[1] === Color.WHITE;
  }

  opaquePalette(): Palette {
    return new (this.constructor as typeof Palette)([...this].map((c) => Color.opaqueBang(c)));
  }

  isCanDecode(): boolean {
    return this._decodingMap != null;
  }

  isCanEncode(): boolean {
    return this._encodingMap.size !== 0;
  }

  get(index: number): number | undefined {
    return this._decodingMap![index];
  }

  index(color: number | null | undefined): number {
    return color == null ? 0 : this._encodingMap.get(color)!;
  }

  toTrnsChunk(): Transparency {
    return new Transparency(
      "tRNS",
      pack(
        [...this].map((c) => Color.a(c)),
        "C*",
      ),
    );
  }

  toPlteChunk(): PaletteChunk {
    this._encodingMap.clear();
    let colors: number[] = [];

    [...this].forEach((color, index) => {
      this._encodingMap.set(color, index);
      colors = colors.concat(Color.toTruecolorBytes(color));
    });

    return new PaletteChunk("PLTE", pack(colors, "C*"));
  }

  bestColorSettings(): [number, number] {
    if (this.isBlackAndWhite()) {
      return [ChunkyPNG.COLOR_GRAYSCALE, 1];
    } else if (this.isGrayscale()) {
      if (this.isOpaque()) {
        return [ChunkyPNG.COLOR_GRAYSCALE, 8];
      } else {
        return [ChunkyPNG.COLOR_GRAYSCALE_ALPHA, 8];
      }
    } else if (this.isIndexable()) {
      return [ChunkyPNG.COLOR_INDEXED, this.determineBitDepth()!];
    } else if (this.isOpaque()) {
      return [ChunkyPNG.COLOR_TRUECOLOR, 8];
    } else {
      return [ChunkyPNG.COLOR_TRUECOLOR_ALPHA, 8];
    }
  }

  determineBitDepth(): number | null {
    const size = this.size;
    if (size >= 1 && size <= 2) return 1;
    if (size >= 3 && size <= 4) return 2;
    if (size >= 5 && size <= 16) return 4;
    if (size >= 17 && size <= 256) return 8;
    return null;
  }
}
