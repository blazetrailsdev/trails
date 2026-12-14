import { pack, unpack1 } from "@blazetrails/ruby-compat/array";
import { Encodings } from "../encodings.js";
import { TransferEncoding } from "./transfer-encoding.js";

export class UnixToUnix extends TransferEncoding {
  static override readonly NAME: string = "x-uuencode";

  static decode(str: string): Uint8Array {
    return unpack1(str.replace(/^begin \d+ [^\n]*\n/, ""), "u")!;
  }

  static encode(str: string | Uint8Array): string {
    return pack([str], "u");
  }

  static {
    Encodings.UnixToUnix = this;
    Encodings.register(this.NAME, this);
    Encodings.register("uuencode", this);
    Encodings.register("x-uue", this);
  }
}
