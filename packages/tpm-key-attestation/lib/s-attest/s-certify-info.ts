import { Record, concat, type Read } from "../bin-data.js";
import { SizedBuffer } from "../sized-buffer.js";
import { Tpm2bName } from "../tpm2b-name.js";

export class SCertifyInfo extends Record {
  readonly name = new Tpm2bName(`${this.debugName}.name`);
  readonly qualifiedName = new SizedBuffer(`${this.debugName}.qualified_name`);

  override doRead(io: Read): void {
    this.name.doRead(io);
    this.qualifiedName.doRead(io);
  }

  override toBinaryS(): Uint8Array {
    return concat(this.name.toBinaryS(), this.qualifiedName.toBinaryS());
  }
}

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => SCertifyInfo, null, "TPM::SAttest::SCertifyInfo"]]);
