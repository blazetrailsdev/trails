import { Record, concat, uint, type Read } from "../bin-data.js";
import { ALG_NULL } from "../constants.js";

export class SEccParms extends Record {
  /** @noRailsEquivalent PERMANENT */
  symmetric = 0;
  /** @noRailsEquivalent PERMANENT */
  scheme = 0;
  /** @noRailsEquivalent PERMANENT */
  schemeHashAlg = 0;
  /** @noRailsEquivalent PERMANENT */
  curveId = 0;
  /** @noRailsEquivalent PERMANENT */
  kdf = 0;

  /** @noRailsEquivalent PERMANENT */
  override doRead(io: Read): void {
    this.symmetric = io.readUint(2);
    this.scheme = io.readUint(2);
    if (this.scheme !== ALG_NULL) this.schemeHashAlg = io.readUint(2);
    this.curveId = io.readUint(2);
    this.kdf = io.readUint(2);
  }

  /** @noRailsEquivalent PERMANENT */
  override toBinaryS(): Uint8Array {
    return concat(
      uint(this.symmetric, 2),
      uint(this.scheme, 2),
      ...(this.scheme !== ALG_NULL ? [uint(this.schemeHashAlg, 2)] : []),
      uint(this.curveId, 2),
      uint(this.kdf, 2),
    );
  }
}

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => SEccParms, null, "TPM::TPublic::SEccParms"]]);
