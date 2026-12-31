import { Record, concat, uint, type Read } from "../bin-data.js";
import { ALG_NULL } from "../constants.js";

export class SEccParms extends Record {
  symmetric = 0;
  scheme = 0;
  schemeHashAlg = 0;
  curveId = 0;
  kdf = 0;

  override doRead(io: Read): void {
    this.symmetric = io.readUint(2);
    this.scheme = io.readUint(2);
    if (this.scheme !== ALG_NULL) this.schemeHashAlg = io.readUint(2);
    this.curveId = io.readUint(2);
    this.kdf = io.readUint(2);
  }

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
