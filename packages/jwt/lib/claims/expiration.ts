import { Claims as JWTClaimsSeat } from "../namespaces.js";
import { Hash } from "@blazetrails/ruby-compat/hash";
import { rtest } from "@blazetrails/ruby-compat/object";
import { rbObjIsKindOf } from "@blazetrails/ruby-compat/include";
import { isFinite, toI } from "@blazetrails/ruby-compat/numeric";
import { ExpiredSignature, InvalidPayload } from "../error.js";

export class Expiration {
  private _leeway: number;

  constructor({ leeway }: { leeway: number | false | null | undefined }) {
    this._leeway = rtest(leeway) ? leeway : 0;
  }

  verifyBang({ context }: { context: { payload: unknown }; [arg: string]: unknown }): void {
    if (!rbObjIsKindOf(context.payload, Hash)) return;
    const payload = context.payload as Record<string, unknown>;
    if (!Object.hasOwn(payload, "exp")) return;

    const exp = payload["exp"];
    if (!((typeof exp === "number" || typeof exp === "bigint") && isFinite(exp))) {
      throw new InvalidPayload("exp claim must be a finite Numeric value");
    }
    if ((toI(exp) as number) <= Math.floor(Date.now() / 1000) - this.leeway) {
      throw new ExpiredSignature("Signature has expired");
    }
  }

  /** @internal */
  private get leeway(): number {
    return this._leeway;
  }
}

JWTClaimsSeat.Expiration = Expiration;
