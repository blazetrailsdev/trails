import { JWT as JWTSeat } from "./namespaces.js";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { Base64 as RbBase64 } from "@blazetrails/ruby-compat/base64";
import { Base64DecodeError } from "./error.js";

export class Base64 {
  static urlEncode(str: string | Uint8Array): string {
    return RbBase64.urlsafeEncode64(str, { padding: false });
  }

  static urlDecode(str: string): Uint8Array {
    try {
      return RbBase64.urlsafeDecode64(str);
    } catch (e) {
      if (!(e instanceof ArgumentError) || e.message !== "invalid base64") throw e;

      throw new Base64DecodeError("Invalid base64 encoding");
    }
  }
}

JWTSeat.Base64 = Base64;
