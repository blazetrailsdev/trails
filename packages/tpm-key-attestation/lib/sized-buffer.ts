import { Record, concat, uint, type Read } from "./bin-data.js";
import { TPM } from "./namespaces.js";

export class SizedBuffer extends Record {
  /** @noRailsEquivalent PERMANENT */
  buffer: Uint8Array = new Uint8Array(0);

  /** @noRailsEquivalent PERMANENT */
  get bufferSize(): number {
    return this.buffer.length;
  }

  /** @noRailsEquivalent PERMANENT */
  override doRead(io: Read): void {
    this.buffer = io.readbytes(io.readUint(2));
  }

  /** @noRailsEquivalent PERMANENT */
  override toBinaryS(): Uint8Array {
    return concat(uint(this.bufferSize, 2), this.buffer);
  }
}

TPM.SizedBuffer = SizedBuffer;

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => SizedBuffer, null, "TPM::SizedBuffer"]]);
