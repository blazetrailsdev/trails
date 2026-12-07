import { Claims as JWTClaimsSeat } from "../namespaces.js";
import { rbProcArity } from "@blazetrails/ruby-compat/method";
import { rbObjAsString, rbObjRespondTo, rbProcCall } from "@blazetrails/ruby-compat/object";
import { strip } from "@blazetrails/ruby-compat/string/method-table";
import { InvalidJtiError } from "../error.js";

export class JwtId {
  private _validator: unknown;

  constructor({ validator }: { validator: unknown }) {
    this._validator = validator;
  }

  verifyBang({ context }: { context: { payload: unknown }; [arg: string]: unknown }): void {
    const jti = (context.payload as Record<string, unknown>)["jti"];
    if (rbObjRespondTo(this.validator, "call")) {
      const verified =
        rbProcArity(this.validator) === 2
          ? rbProcCall(this.validator, jti, context.payload)
          : rbProcCall(this.validator, jti);
      if (verified == null || verified === false) throw new InvalidJtiError("Invalid jti");
    } else if (strip(rbObjAsString(jti)) === "") {
      throw new InvalidJtiError("Missing jti");
    }
  }

  /** @internal */
  private get validator(): unknown {
    return this._validator;
  }
}

JWTClaimsSeat.JwtId = JwtId;
