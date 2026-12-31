import { TopLevel } from "@blazetrails/ruby-compat/object";
import type { Buffer } from "./buffer.js";
import type { decode, dump, encode, load, pack, TAG_REGEXP, TAG_URI, unpack } from "./cbor.js";
import type { MalformedFormatError, StackError, TypeError, UnpackError } from "./error.js";
import type { Packer } from "./packer.js";
import type { Simple } from "./simple.js";
import type { Tagged } from "./tagged.js";
import type { Unpacker } from "./unpacker.js";
import type { VERSION } from "./version.js";

export const CBOR = { name: "CBOR" } as {
  readonly name: string;
  encode: typeof encode;
  dump: typeof dump;
  pack: typeof pack;
  decode: typeof decode;
  load: typeof load;
  unpack: typeof unpack;
  VERSION: typeof VERSION;
  TAG_URI: typeof TAG_URI;
  TAG_REGEXP: typeof TAG_REGEXP;
  Buffer: typeof Buffer;
  Packer: typeof Packer;
  Unpacker: typeof Unpacker;
  Simple: typeof Simple;
  Tagged: typeof Tagged;
  UnpackError: typeof UnpackError;
  MalformedFormatError: typeof MalformedFormatError;
  StackError: typeof StackError;
  TypeError: typeof TypeError;
};

TopLevel.CBOR = CBOR;

declare module "@blazetrails/ruby-compat/object" {
  interface TopLevelConstants {
    CBOR?: typeof CBOR;
  }
}
