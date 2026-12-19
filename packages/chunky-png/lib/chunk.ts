import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { pack, unpack } from "@blazetrails/ruby-compat/array";
import { fetch } from "@blazetrails/ruby-compat/hash";
import { binaryString } from "@blazetrails/ruby-compat/io";
import { rbInspect } from "@blazetrails/ruby-compat/object";
import { strNew } from "@blazetrails/ruby-compat/string/bytes";
import { forceEncoding, isValidEncoding } from "@blazetrails/ruby-compat/string/force-encoding";
import { Zlib } from "@blazetrails/ruby-compat/zlib";
import { ChunkyPNG } from "./namespaces.js";

export interface ChunkIO {
  append(str: string | Uint8Array): unknown;
}

export interface ChunkReadIO {
  read(length: number): string | Uint8Array | null;
}

export function read(io: ChunkReadIO): Base {
  const [length, type] = unpack(readBytes(io, 8), "Na4") as [number, Uint8Array];
  const content = readBytes(io, length);
  const crc = unpack(readBytes(io, 4), "N")[0] as number;

  verifyCrcBang(type, content, crc);

  return fetch<(typeof CHUNK_TYPES)[string]>(CHUNK_TYPES, binaryString(type), Generic).read(
    binaryString(type),
    content,
  );
}

export function readBytes(io: ChunkReadIO, length: number): string | Uint8Array {
  const data = io.read(length);
  if (data == null || data.length !== length) {
    throw new ChunkyPNG.ExpectationFailed(`Couldn't read ${length} bytes from IO stream.`);
  }
  return data;
}

export function verifyCrcBang(
  type: string | Uint8Array,
  content: string | Uint8Array,
  foundCrc: number,
): void {
  const expectedCrc = Zlib.crc32(content, Zlib.crc32(type));
  if (foundCrc !== expectedCrc) throw new ChunkyPNG.CRCMismatch("Chuck CRC mismatch!");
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

  static read(type: string, content: string | Uint8Array): Base {
    return new this(type, content);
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

  static read(type: string, content: string | Uint8Array): Header {
    const fields = unpack(content, "NNC5") as number[];
    return new Header({
      width: fields[0],
      height: fields[1],
      depth: fields[2],
      color: fields[3],
      compression: fields[4],
      filtering: fields[5],
      interlace: fields[6],
    });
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

  static read(type: string, content: string | Uint8Array): End {
    if (content.length > 0) {
      throw new ChunkyPNG.ExpectationFailed("The IEND chunk should be empty!");
    }
    return new End();
  }

  get content(): Uint8Array {
    return new Uint8Array(0);
  }
}

export class Palette extends Generic {}

export class Transparency extends Generic {
  paletteAlphaChannel(): number[] {
    return unpack(this.content, "C*") as number[];
  }

  truecolorEntry(bitDepth: number): number {
    const decodeMethodName = `decodePngResample${bitDepth}bitValue` as const;
    const values = (unpack(this.content, "nnn") as number[]).map((c) =>
      (
        ChunkyPNG.Canvas[decodeMethodName as keyof typeof ChunkyPNG.Canvas] as (v: number) => number
      )(c),
    );
    return ChunkyPNG.Color.rgb(...(values as [number, number, number]));
  }

  grayscaleEntry(bitDepth: number): number {
    const value = (
      ChunkyPNG.Canvas[`decodePngResample${bitDepth}bitValue` as keyof typeof ChunkyPNG.Canvas] as (
        v: number,
      ) => number
    )(unpack(this.content, "n")[0] as number);
    return ChunkyPNG.Color.grayscale(value);
  }
}

export class ImageData extends Generic {
  static combineChunks(dataChunks: ImageData[]): Uint8Array {
    const zstream = new Zlib.Inflate();
    const parts: Uint8Array[] = [];
    dataChunks.forEach((c) => parts.push(zstream.inflate(c.content)));
    parts.push(zstream.finish());
    zstream.close();
    const inflated = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
    let offset = 0;
    for (const p of parts) {
      inflated.set(p, offset);
      offset += p.length;
    }
    return inflated;
  }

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

  static read(type: string, content: string | Uint8Array): Text {
    const [keyword, value] = unpack(content, "Z*a*") as Uint8Array[];
    return new Text(strNew(keyword), strNew(value));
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

  static read(type: string, content: string | Uint8Array): CompressedText {
    const [keyword, compression, value] = unpack(content, "Z*Ca*") as [
      Uint8Array,
      number,
      Uint8Array,
    ];
    if (compression !== ChunkyPNG.COMPRESSION_DEFAULT) {
      throw new ChunkyPNG.NotSupported(
        `Compression method ${rbInspect(compression)} not supported!`,
      );
    }
    return new CompressedText(strNew(keyword), strNew(Zlib.Inflate.inflate(value)));
  }

  get content(): Uint8Array {
    return pack(
      [this.keyword, ChunkyPNG.COMPRESSION_DEFAULT, Zlib.Deflate.deflate(this.value)],
      "Z*Ca*",
    );
  }
}

export class Physical extends Base {
  declare ppux: number;
  declare ppuy: number;
  declare unit: "meters" | "unknown";

  constructor(ppux: number, ppuy: number, unit: "meters" | "unknown" = "unknown") {
    if (!["meters", "unknown"].includes(unit)) {
      throw new ArgumentError("unit must be either :meters or :unknown");
    }
    super("pHYs");
    this.ppux = ppux;
    this.ppuy = ppuy;
    this.unit = unit;
  }

  setPpux(value: number): number {
    return (this.ppux = value);
  }

  setPpuy(value: number): number {
    return (this.ppuy = value);
  }

  setUnit(value: "meters" | "unknown"): "meters" | "unknown" {
    return (this.unit = value);
  }

  dpix(): number {
    if (this.unit !== "meters") {
      throw new ChunkyPNG.UnitsUnknown(
        "the PNG specifies its physical aspect ratio, but does not specify the units of its pixels' physical dimensions",
      );
    }
    return this.ppux * Physical.INCHES_PER_METER;
  }

  dpiy(): number {
    if (this.unit !== "meters") {
      throw new ChunkyPNG.UnitsUnknown(
        "the PNG specifies its physical aspect ratio, but does not specify the units of its pixels' physical dimensions",
      );
    }
    return this.ppuy * Physical.INCHES_PER_METER;
  }

  static read(type: string, content: string | Uint8Array): Physical {
    const [ppux, ppuy, rawUnit] = unpack(content, "NNC") as number[];
    const unit = rawUnit === 1 ? "meters" : "unknown";
    return new Physical(ppux, ppuy, unit);
  }

  get content(): Uint8Array {
    return pack([this.ppux, this.ppuy, this.unit === "meters" ? 1 : 0], "NNC");
  }

  static readonly INCHES_PER_METER = 0.0254;
}

export class InternationalText extends Base {
  declare keyword: string;
  declare text: string | Uint8Array;
  declare languageTag: string;
  declare translatedKeyword: string | Uint8Array;
  declare compressed: number;
  declare compression: number;

  constructor(
    keyword: string,
    text: string | Uint8Array,
    languageTag = "",
    translatedKeyword: string | Uint8Array = "",
    compressed: number = ChunkyPNG.UNCOMPRESSED_CONTENT,
    compression: number = ChunkyPNG.COMPRESSION_DEFAULT,
  ) {
    super("iTXt");
    this.keyword = keyword;
    this.text = text;
    this.languageTag = languageTag;
    this.translatedKeyword = translatedKeyword;
    this.compressed = compressed;
    this.compression = compression;
  }

  setText(value: string | Uint8Array): string | Uint8Array {
    return (this.text = value);
  }

  setLanguageTag(value: string): string {
    return (this.languageTag = value);
  }

  setTranslatedKeyword(value: string | Uint8Array): string | Uint8Array {
    return (this.translatedKeyword = value);
  }

  setCompressed(value: number): number {
    return (this.compressed = value);
  }

  static read(type: string, content: string | Uint8Array): InternationalText {
    // eslint-disable-next-line prefer-const -- Ruby reassigns only `text` of this multiple assignment
    let [keyword, compressed, compression, languageTag, translatedKeyword, text] = unpack(
      content,
      "Z*CCZ*Z*a*",
    ) as [Uint8Array, number, number, Uint8Array, Uint8Array, Uint8Array];
    if (
      !(
        compressed === ChunkyPNG.UNCOMPRESSED_CONTENT || compressed === ChunkyPNG.COMPRESSED_CONTENT
      )
    ) {
      throw new ChunkyPNG.NotSupported(`Compression flag ${rbInspect(compressed)} not supported!`);
    }
    if (compression !== ChunkyPNG.COMPRESSION_DEFAULT) {
      throw new ChunkyPNG.NotSupported(
        `Compression method ${rbInspect(compression)} not supported!`,
      );
    }

    if (compressed === ChunkyPNG.COMPRESSED_CONTENT) text = Zlib.Inflate.inflate(text);

    if (!isValidEncoding(text, "utf-8")) {
      throw new ChunkyPNG.InvalidUTF8("Invalid unicode encountered in iTXt chunk");
    }
    if (!isValidEncoding(translatedKeyword, "utf-8")) {
      throw new ChunkyPNG.InvalidUTF8("Invalid unicode encountered in iTXt chunk");
    }

    return new InternationalText(
      strNew(keyword),
      forceEncoding(text, "utf-8"),
      strNew(languageTag),
      forceEncoding(translatedKeyword, "utf-8"),
      compressed,
      compression,
    );
  }

  get content(): Uint8Array {
    let textField = this.text;
    textField =
      this.compressed === ChunkyPNG.COMPRESSED_CONTENT
        ? Zlib.Deflate.deflate(textField)
        : textField;
    return pack(
      [
        this.keyword,
        this.compressed,
        this.compression,
        this.languageTag,
        this.translatedKeyword,
        textField,
      ],
      "Z*CCZ*Z*a*",
    );
  }
}

export const CHUNK_TYPES: Record<
  string,
  { read(type: string, content: string | Uint8Array): Base }
> = {
  IHDR: Header,
  IEND: End,
  IDAT: ImageData,
  PLTE: Palette,
  tRNS: Transparency,
  tEXt: Text,
  zTXt: CompressedText,
  iTXt: InternationalText,
  pHYs: Physical,
};
