import { IndexError } from "@blazetrails/ruby-compat/index-error";
import { Record, concat, uint, type Read } from "./bin-data.js";
import { ST_ATTEST_CERTIFY } from "./constants.js";
import { TPM } from "./namespaces.js";
import { SCertifyInfo } from "./s-attest/s-certify-info.js";
import { SizedBuffer } from "./sized-buffer.js";

export class SAttest extends Record {
  static readonly SCertifyInfo = SCertifyInfo;

  static deserialize(io: Uint8Array): SAttest {
    return this.read(io);
  }

  /** @noRailsEquivalent PERMANENT */
  magic = 0;
  /** @noRailsEquivalent PERMANENT */
  attestedType = 0;
  /** @noRailsEquivalent PERMANENT */
  readonly qualifiedSigner = new SizedBuffer(`${this.debugName}.qualified_signer`);
  /** @noRailsEquivalent PERMANENT */
  readonly extraData = new SizedBuffer(`${this.debugName}.extra_data`);
  private readonly _attested = new SCertifyInfo(`${this.debugName}.attested`);

  /** @noRailsEquivalent PERMANENT */
  get attested(): SCertifyInfo {
    if (this.attestedType !== ST_ATTEST_CERTIFY) {
      throw new IndexError(
        `selection '${this.attestedType}' does not exist in :choices for ${this.debugName}.attested`,
      );
    }
    return this._attested;
  }

  /** @noRailsEquivalent PERMANENT */
  override doRead(io: Read): void {
    this.magic = io.readUint(4);
    this.attestedType = io.readUint(2);
    this.qualifiedSigner.doRead(io);
    this.extraData.doRead(io);
    io.readbytes(25);
    this.attested.doRead(io);
  }

  /** @noRailsEquivalent PERMANENT */
  override toBinaryS(): Uint8Array {
    return concat(
      uint(this.magic, 4),
      uint(this.attestedType, 2),
      this.qualifiedSigner.toBinaryS(),
      this.extraData.toBinaryS(),
      new Uint8Array(25),
      this.attested.toBinaryS(),
    );
  }
}

TPM.SAttest = SAttest;

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => SAttest, null, "TPM::SAttest"]]);
