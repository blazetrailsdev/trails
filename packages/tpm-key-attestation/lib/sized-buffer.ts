import { Record, concat, uint, type Read } from "./bin-data.js";
import { TPM } from "./namespaces.js";

export class SizedBuffer extends Record {
  buffer: Uint8Array = new Uint8Array(0);

  get bufferSize(): number {
    return this.buffer.length;
  }

  override doRead(io: Read): void {
    this.buffer = io.readbytes(io.readUint(2));
  }

  override toBinaryS(): Uint8Array {
    return concat(uint(this.bufferSize, 2), this.buffer);
  }
}

TPM.SizedBuffer = SizedBuffer;

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => SizedBuffer, null, "TPM::SizedBuffer"]]);
