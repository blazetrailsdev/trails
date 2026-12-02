import { pack } from "@blazetrails/ruby-compat/array";
import { Zlib } from "@blazetrails/ruby-compat/zlib";
import { ChunkyPNG } from "./namespaces.js";

export interface ChunkIO {
  append(str: string | Uint8Array): unknown;
}

export abstract class Base {
  declare type: string;

  constructor(type: string, attributes: Record<string, unknown> = {}) {
    this.type = type;
    for (const [k, v] of Object.entries(attributes)) (this as Record<string, unknown>)[k] = v;
  }

  abstract get content(): string | Uint8Array | null;

  writeWithCrc(io: ChunkIO, content: string | Uint8Array): void {
    io.append(pack([content.length], "N"));
    io.append(this.type);
    io.append(content);
    io.append(pack([Zlib.crc32(content, Zlib.crc32(this.type))], "N"));
  }

  write(io: ChunkIO): void {
    this.writeWithCrc(io, this.content ?? "");
  }
}

export class Generic extends Base {
  declare content: string | Uint8Array;

  constructor(type: string, content: string | Uint8Array = "") {
    super(type, { content });
  }
}

export interface HeaderAttributes {
  width?: number;
  height?: number;
  depth?: number;
  color?: number;
  compression?: number;
  filtering?: number;
  interlace?: number;
}

export class Header extends Base {
  declare width: number;
  declare height: number;
  declare depth: number;
  declare color: number;
  declare compression: number;
  declare filtering: number;
  declare interlace: number;

  constructor(attrs: HeaderAttributes = {}) {
    super("IHDR", attrs as Record<string, unknown>);
    this.depth ??= 8;
    this.color ??= ChunkyPNG.COLOR_TRUECOLOR;
    this.compression ??= ChunkyPNG.COMPRESSION_DEFAULT;
    this.filtering ??= ChunkyPNG.FILTERING_DEFAULT;
    this.interlace ??= ChunkyPNG.INTERLACING_NONE;
  }

  get content(): Uint8Array {
    return pack(
      [
        this.width,
        this.height,
        this.depth,
        this.color,
        this.compression,
        this.filtering,
        this.interlace,
      ],
      "NNC5",
    );
  }
}

export class End extends Base {
  constructor() {
    super("IEND");
  }

  get content(): Uint8Array {
    return new Uint8Array(0);
  }
}

export class Palette extends Generic {}

export class Transparency extends Generic {}

export class ImageData extends Generic {
  static splitInChunks(
    data: Uint8Array,
    level: number = Zlib.DEFAULT_COMPRESSION,
    _chunkSize = 2147483647,
  ): ImageData[] {
    const streamdata = Zlib.Deflate.deflate(data, level);
    return [new ImageData("IDAT", streamdata)];
  }
}

export class Text extends Base {
  declare keyword: string;
  declare value: string;

  constructor(keyword: string, value: string) {
    super("tEXt");
    this.keyword = keyword;
    this.value = value;
  }

  get content(): Uint8Array {
    return pack([this.keyword, this.value], "Z*a*");
  }
}

export class CompressedText extends Base {
  declare keyword: string;
  declare value: string;

  constructor(keyword: string, value: string) {
    super("zTXt");
    this.keyword = keyword;
    this.value = value;
  }

  get content(): Uint8Array {
    return pack(
      [this.keyword, ChunkyPNG.COMPRESSION_DEFAULT, Zlib.Deflate.deflate(this.value)],
      "Z*Ca*",
    );
  }
}
