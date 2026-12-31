import { IndexError } from "@blazetrails/ruby-compat/index-error";
import { Record, concat, uint, type Read } from "./bin-data.js";
import { ALG_SHA1, ALG_SHA256 } from "./constants.js";
import { TPM } from "./namespaces.js";

export class TpmtHa extends Record {
  static readonly BYTE_LENGTH = 8;
  static readonly DIGEST_LENGTH_SHA1 = 160;
  static readonly DIGEST_LENGTH_SHA256 = 256;

  /** @noRailsEquivalent PERMANENT */
  hashAlg = 0;
  private _digest = new Map<number, Uint8Array>();

  /** @noRailsEquivalent PERMANENT */
  get digest(): Uint8Array {
    const length = this.digestLength();
    return this._digest.get(this.hashAlg) ?? new Uint8Array(length);
  }

  set digest(value: Uint8Array) {
    const digest = new Uint8Array(this.digestLength());
    digest.set(value.subarray(0, digest.length));
    this._digest.set(this.hashAlg, digest);
  }

  private digestLength(): number {
    switch (this.hashAlg) {
      case ALG_SHA1:
        return TpmtHa.DIGEST_LENGTH_SHA1 / TpmtHa.BYTE_LENGTH;
      case ALG_SHA256:
        return TpmtHa.DIGEST_LENGTH_SHA256 / TpmtHa.BYTE_LENGTH;
      default:
        throw new IndexError(
          `selection '${this.hashAlg}' does not exist in :choices for ${this.debugName}.digest`,
        );
    }
  }

  /** @noRailsEquivalent PERMANENT */
  override doRead(io: Read): void {
    this.hashAlg = io.readUint(2);
    this.digest = io.readbytes(this.digestLength());
  }

  /** @noRailsEquivalent PERMANENT */
  override toBinaryS(): Uint8Array {
    return concat(uint(this.hashAlg, 2), this.digest);
  }
}

TPM.TpmtHa = TpmtHa;

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => TpmtHa, null, "TPM::TpmtHa"]]);
