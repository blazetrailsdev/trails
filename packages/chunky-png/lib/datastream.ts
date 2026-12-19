import { Encoding } from "@blazetrails/ruby-compat/encoding";
import { rbInspect } from "@blazetrails/ruby-compat/object";
import { rbEqual } from "@blazetrails/ruby-compat/rb-equal";
import { pack } from "@blazetrails/ruby-compat/array";
import { type Enumerator, toEnum } from "@blazetrails/ruby-compat/enumerator";
import { File } from "@blazetrails/ruby-compat/file";
import { StringIO } from "@blazetrails/ruby-compat/string-io";
import * as Chunk from "./chunk.js";
import type { Base, ChunkIO, Physical, ChunkReadIO } from "./chunk.js";
import { End, Header, ImageData, Palette, Transparency } from "./chunk.js";
import { ChunkyPNG } from "./namespaces.js";

export class Datastream {
  static readonly SIGNATURE: Uint8Array = pack([137, 80, 78, 71, 13, 10, 26, 10], "C8");

  declare headerChunk: Header;

  otherChunks: Base[];

  paletteChunk: Palette | null = null;

  transparencyChunk: Transparency | null = null;

  physicalChunk: Physical | null = null;

  dataChunks: ImageData[];

  endChunk: End | null = null;

  constructor() {
    this.otherChunks = [];
    this.dataChunks = [];
  }

  static fromBlob(str: Uint8Array): Datastream {
    return this.fromIo(new StringIO<Uint8Array>(str, "rb"));
  }

  static fromString(str: Uint8Array): Datastream {
    return this.fromBlob(str);
  }

  static async fromFile(filename: string): Promise<Datastream> {
    let ds: Datastream | null = null;
    await File.openAsync(filename, "rb", (f) => {
      ds = this.fromIo(f);
    });
    return ds!;
  }

  static fromIo(io: ChunkReadIO & { setEncoding(enc: Encoding): unknown }): Datastream {
    io.setEncoding(Encoding.BINARY);
    this.verifySignatureBang(io);

    const ds = new this();
    while (ds.endChunk == null) {
      const chunk = Chunk.read(io);
      if (chunk instanceof Header) ds.headerChunk = chunk;
      else if (chunk instanceof Palette) ds.paletteChunk = chunk;
      else if (chunk instanceof Transparency) ds.transparencyChunk = chunk;
      else if (chunk instanceof ImageData) ds.dataChunks.push(chunk);
      else if (chunk instanceof Chunk.Physical) ds.physicalChunk = chunk;
      else if (chunk instanceof End) ds.endChunk = chunk;
      else ds.otherChunks.push(chunk);
    }
    return ds;
  }

  static verifySignatureBang(io: ChunkReadIO): void {
    const signature = io.read(Datastream.SIGNATURE.length);
    if (!rbEqual(signature, Datastream.SIGNATURE)) {
      throw new ChunkyPNG.SignatureMismatch(
        `PNG signature not found, found ${rbInspect(signature)} instead of ${rbInspect(Datastream.SIGNATURE)}!`,
      );
    }
  }

  eachChunk<T>(block: (chunk: Base) => T): T {
    block(this.headerChunk);
    this.otherChunks.forEach((chunk) => block(chunk));
    if (this.paletteChunk) block(this.paletteChunk);
    if (this.transparencyChunk) block(this.transparencyChunk);
    if (this.physicalChunk) block(this.physicalChunk);
    this.dataChunks.forEach((chunk) => block(chunk));
    return block(this.endChunk!);
  }

  chunks(): Enumerator<Base> {
    return toEnum<Base>(this, "eachChunk");
  }

  metadata(): Record<string, unknown> {
    const metadata: Record<string, unknown> = {};
    this.otherChunks.forEach((chunk) => {
      if ("keyword" in chunk && "value" in chunk) {
        metadata[chunk.keyword as string] = chunk.value;
      }
    });
    return metadata;
  }

  imagedata(): Uint8Array {
    return ImageData.combineChunks(this.dataChunks);
  }

  write(io: ChunkIO): void {
    io.append(Datastream.SIGNATURE);
    this.eachChunk((c) => c.write(io));
  }

  save(filename: string): void {
    File.open(filename, "wb", (f) => this.write(f));
  }

  toBlob(): Uint8Array {
    const str = new StringIO<Uint8Array>();
    str.setEncoding("ASCII-8BIT");
    this.write(str);
    return str.string();
  }

  toString(): Uint8Array {
    return this.toBlob();
  }
}
