import { Record, concat, uint, type Read } from "../bin-data.js";

export class SRsaParms extends Record {
  symmetric = 0;
  scheme = 0;
  keyBits = 0;
  exponent = 0;

  override doRead(io: Read): void {
    this.symmetric = io.readUint(2);
    this.scheme = io.readUint(2);
    this.keyBits = io.readUint(2);
    this.exponent = io.readUint(4);
  }

  override toBinaryS(): Uint8Array {
    return concat(
      uint(this.symmetric, 2),
      uint(this.scheme, 2),
      uint(this.keyBits, 2),
      uint(this.exponent, 4),
    );
  }
}

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => SRsaParms, null, "TPM::TPublic::SRsaParms"]]);
