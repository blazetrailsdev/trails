import { StringIO } from "@blazetrails/ruby-compat/string-io";
import { forceEncoding } from "@blazetrails/ruby-compat/string/force-encoding";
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

  export function decompress(source: Uint8Array): string {
    const gz = new Zlib.GzipReader(new StringIO(source));
    try {
      return forceEncoding(gz.read(), "UTF-8");
    } finally {
      gz.close();
    }
  }

  export function compress(
    source: string,
    level: number = Zlib.DEFAULT_COMPRESSION,
    strategy: number = Zlib.DEFAULT_STRATEGY,
  ): Uint8Array {
    const output = new Stream();
    const gz = new Zlib.GzipWriter(output, level, strategy);
    gz.mtime = 0;
    gz.write(source);
    gz.close();
    return output.string();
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
