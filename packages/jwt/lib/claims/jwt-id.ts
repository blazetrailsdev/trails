import { Claims as JWTClaimsSeat } from "../namespaces.js";
import { rbIseqMinMaxArity } from "@blazetrails/ruby-compat/method";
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
        arity(this.validator) === 2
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

/**
 * `Proc#arity` (`vendor/ruby/v3.3.11/proc.c:2872`, over `method_def_arity` at `:2808`)
 * for a function validator, the receiver's own `arity` otherwise.
 *
 * @noRailsEquivalent PERMANENT
 */
function arity(validator: unknown): number {
  if (typeof validator !== "function") return (validator as { arity(): number }).arity();
  const [min, max] = rbIseqMinMaxArity(validator as (...args: never[]) => unknown);
  return min === max ? min : -min - 1;
}

JWTClaimsSeat.JwtId = JwtId;
