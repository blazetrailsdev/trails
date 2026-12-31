import { Encoders, type EncoderClass, type Encoding } from "./encoders.js";
import { WebAuthn } from "./namespaces.js";

export type { Encoding } from "./encoders.js";

export class Encoder {
  static readonly STANDARD_ENCODING = "base64url";

  private readonly _encoderKlass: EncoderClass;

  constructor(encoding: Encoding = Encoder.STANDARD_ENCODING) {
    this._encoderKlass = Encoders.lookup(encoding);
  }

  encode(data: string | Uint8Array): string {
    return this._encoderKlass.encode(data);
  }

  decode(data: string): Uint8Array {
    return this._encoderKlass.decode(data);
  }
}

WebAuthn.Encoder = Encoder;

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => Encoder, null, "WebAuthn::Encoder"]]);
