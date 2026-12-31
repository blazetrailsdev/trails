import { rbEqual } from "@blazetrails/ruby-compat/rb-equal";
import { Record, concat, uint, type Read } from "./bin-data.js";
import { TPM } from "./namespaces.js";
import { TpmtHa } from "./tpmt-ha.js";

export class Tpm2bName extends Record {
  readonly name = new TpmtHa(`${this.debugName}.name`);

  get nameSize(): number {
    return this.name.toBinaryS().length;
  }

  isValidFor(otherName: Uint8Array): boolean {
    return rbEqual(this.name.toBinaryS(), otherName);
  }

  override doRead(io: Read): void {
    io.readUint(2);
    this.name.doRead(io);
  }

  override toBinaryS(): Uint8Array {
    return concat(uint(this.nameSize, 2), this.name.toBinaryS());
  }
}

TPM.Tpm2bName = Tpm2bName;

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => Tpm2bName, null, "TPM::Tpm2bName"]]);
