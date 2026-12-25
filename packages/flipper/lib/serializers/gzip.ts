import { binaryBytes } from "@blazetrails/ruby-compat/io";
import { forceEncoding } from "@blazetrails/ruby-compat/string/force-encoding";
import { StringIO } from "@blazetrails/ruby-compat/string-io";
import { Zlib } from "@blazetrails/ruby-compat/zlib";

export class Gzip {
  /** @missingRailsArgs new — PERMANENT */
  static serialize(source: string | Uint8Array | null | undefined): Uint8Array | null {
    if (source == null) return null;
    const output = new StringIO(new Uint8Array(0));
    const gz = new Zlib.GzipWriter(output);
    gz.write(source);
    gz.close();
    return output.string();
  }

  static deserialize(source: Uint8Array | null | undefined): string | Uint8Array | null {
    if (source == null) return null;
    return forceEncoding(
      Zlib.GzipReader.wrap(new StringIO(source), (gz) => binaryBytes(gz.read())),
      "UTF-8",
    );
  }
}

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => Gzip, null, "Flipper::Serializers::Gzip"]]);
