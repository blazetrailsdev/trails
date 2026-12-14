import { StringIO } from "@blazetrails/ruby-compat/string-io";
import { b } from "@blazetrails/ruby-compat/string/b";
import { Zlib } from "@blazetrails/ruby-compat/zlib";
import { getZlib } from "@blazetrails/ruby-compat/zlib-adapter";

export class Stream extends StringIO<Uint8Array> {
  constructor(string: Uint8Array = new Uint8Array(0)) {
    super(string);
    this.setEncoding("BINARY");
  }

  override close(): void {
    this.rewind();
  }
}

export namespace Gzip {
  export type StreamType = Stream;

  export function decompress(source: Buffer | string): string {
    const input = typeof source === "string" ? Buffer.from(source, "latin1") : source;
    return Buffer.from(getZlib().gunzip(input)).toString("utf8");
  }

  export function compress(
    source: string,
    level: number = Zlib.DEFAULT_COMPRESSION,
    strategy: number = Zlib.DEFAULT_STRATEGY,
  ): string {
    const output = new Stream();
    const gz = new Zlib.GzipWriter(output, level, strategy);
    gz.mtime = 0;
    gz.write(source);
    gz.close();
    return Buffer.from(output.string()).toString("latin1");
  }
}

export function deflate(source: string | Uint8Array): Uint8Array {
  return getZlib().deflate(typeof source === "string" ? b(source) : source);
}

export function inflate(source: string | Uint8Array): Uint8Array {
  return getZlib().inflate(typeof source === "string" ? b(source) : source);
}

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([
  [() => Gzip, null, "ActiveSupport::Gzip"],
  [() => Stream, null, "ActiveSupport::Gzip::Stream"],
]);
