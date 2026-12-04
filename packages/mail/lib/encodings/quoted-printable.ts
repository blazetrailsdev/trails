import { pack, unpack } from "@blazetrails/ruby-compat/array";
import { binaryBytes, binaryString } from "@blazetrails/ruby-compat/io";
import { b } from "@blazetrails/ruby-compat/string/b";
import { strCount } from "@blazetrails/ruby-compat/string/tr";
import { Encodings } from "../encodings.js";
import { Utilities } from "../utilities.js";
import { EightBit } from "./8bit.js";
import { SevenBit } from "./7bit.js";
import type { TransferEncoding } from "./transfer-encoding.js";

export class QuotedPrintable extends SevenBit {
  static override readonly NAME: string = "quoted-printable";

  static override readonly PRIORITY: number = 2;

  static override canEncode(enc: typeof TransferEncoding | null): boolean | null {
    return EightBit.canEncode(enc);
  }

  static override decode(str: string | Uint8Array): Uint8Array {
    const crlf = Utilities.toCrlf(str);
    return Utilities.toLf(
      unpack(
        binaryBytes(
          (crlf instanceof Uint8Array ? binaryString(crlf) : binaryString(b(crlf))).replace(
            /(?:=0D=0A|=0D|=0A)\r\n/g,
            "\r\n",
          ),
        ),
        "M*",
      )[0] as Uint8Array,
    );
  }

  static override encode(str: string | Uint8Array): string {
    return Utilities.toCrlf(pack([Utilities.toLf(str)], "M"));
  }

  static override cost(str: string | Uint8Array): number {
    const c = strCount(str instanceof Uint8Array ? binaryString(str) : str, [
      "\x09\x0a\x0d\x20-\x3c\x3e-\x7e",
    ]);
    const total = (b(str).length - c) * 3 + c;
    return total / b(str).length;
  }

  static override isCompatibleInput(_str: string | Uint8Array): boolean {
    return true;
  }

  static {
    Encodings.register(this.NAME, this);
    Encodings.QuotedPrintable = this;
  }
}
