import { rbEqual } from "@blazetrails/ruby-compat/rb-equal";
import { ATTESTATION_TYPE_NONE, Base, type AttestationResult } from "./base.js";
import { AttestationStatement } from "./namespaces.js";

export class None extends Base {
  override isValid(..._args: unknown[]): AttestationResult {
    if (rbEqual(this.statement, {}) && this.isTrustworthy()) {
      return [ATTESTATION_TYPE_NONE, null];
    } else {
      return false;
    }
  }

  /** @internal */
  protected attestationType(): string {
    return ATTESTATION_TYPE_NONE;
  }
}

AttestationStatement.None = None;

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => None, null, "WebAuthn::AttestationStatement::None"]]);
