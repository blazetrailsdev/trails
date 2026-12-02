import { pack } from "@blazetrails/ruby-compat/array";
import { type Enumerator, toEnum } from "@blazetrails/ruby-compat/enumerator";
import { File } from "@blazetrails/ruby-compat/file";
import { StringIO } from "@blazetrails/ruby-compat/string-io";
import type { Base, ChunkIO, End, Header, ImageData, Palette, Transparency } from "./chunk.js";

export class Datastream {
  static readonly SIGNATURE: Uint8Array = pack([137, 80, 78, 71, 13, 10, 26, 10], "C8");

  declare headerChunk: Header;

  otherChunks: Base[];

  paletteChunk: Palette | null = null;

  transparencyChunk: Transparency | null = null;

  physicalChunk: Base | null = null;

  dataChunks: ImageData[];

  endChunk: End | null = null;

  constructor() {
    this.otherChunks = [];
    this.dataChunks = [];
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
