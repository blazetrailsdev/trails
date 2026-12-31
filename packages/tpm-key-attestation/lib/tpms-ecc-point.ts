import { Record, concat, type Read } from "./bin-data.js";
import { TPM } from "./namespaces.js";
import { SizedBuffer } from "./sized-buffer.js";

export class TpmsEccPoint extends Record {
  readonly x = new SizedBuffer(`${this.debugName}.x`);
  readonly y = new SizedBuffer(`${this.debugName}.y`);

  override doRead(io: Read): void {
    this.x.doRead(io);
    this.y.doRead(io);
  }

  override toBinaryS(): Uint8Array {
    return concat(this.x.toBinaryS(), this.y.toBinaryS());
  }
}

TPM.TpmsEccPoint = TpmsEccPoint;

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => TpmsEccPoint, null, "TPM::TpmsEccPoint"]]);
