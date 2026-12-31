import { Record, concat, uint, type Read } from "../bin-data.js";

export class SRsaParms extends Record {
  /** @noRailsEquivalent PERMANENT */
  symmetric = 0;
  /** @noRailsEquivalent PERMANENT */
  scheme = 0;
  /** @noRailsEquivalent PERMANENT */
  keyBits = 0;
  /** @noRailsEquivalent PERMANENT */
  exponent = 0;

  /** @noRailsEquivalent PERMANENT */
  override doRead(io: Read): void {
    this.symmetric = io.readUint(2);
    this.scheme = io.readUint(2);
    this.keyBits = io.readUint(2);
    this.exponent = io.readUint(4);
  }

  /** @noRailsEquivalent PERMANENT */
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
