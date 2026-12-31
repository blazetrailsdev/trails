import { TopLevel } from "@blazetrails/ruby-compat/object";
import type { Algorithm } from "./algorithm.js";
import type { Error } from "./error.js";
import type { Key, KeyDeserializationError, MalformedKeyError, UnknownKeyType } from "./key.js";
import type { VERSION } from "./version.js";

export const COSE = { name: "COSE" } as {
  readonly name: string;
  VERSION: typeof VERSION;
  Error: typeof Error;
  KeyDeserializationError: typeof KeyDeserializationError;
  MalformedKeyError: typeof MalformedKeyError;
  UnknownKeyType: typeof UnknownKeyType;
  Key: typeof Key;
  Algorithm: typeof Algorithm;
};

TopLevel.COSE = COSE;

declare module "@blazetrails/ruby-compat/object" {
  interface TopLevelConstants {
    COSE?: typeof COSE;
  }
}
