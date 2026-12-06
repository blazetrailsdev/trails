import { Claims as JWTClaimsSeat } from "../namespaces.js";
import { Hash } from "@blazetrails/ruby-compat/hash";
import { rtest } from "@blazetrails/ruby-compat/object";
import { rbObjIsKindOf } from "@blazetrails/ruby-compat/include";
import { isFinite, toI } from "@blazetrails/ruby-compat/numeric";
import { ImmatureSignature, InvalidPayload } from "../error.js";

export class NotBefore {
  private _leeway: number;

  constructor({ leeway }: { leeway: number | false | null | undefined }) {
    this._leeway = rtest(leeway) ? leeway : 0;
  }

  verifyBang({ context }: { context: { payload: unknown }; [arg: string]: unknown }): void {
    if (!rbObjIsKindOf(context.payload, Hash)) return;
    const payload = context.payload as Record<string, unknown>;
    if (!Object.hasOwn(payload, "nbf")) return;

    const nbf = payload["nbf"];
    if (!((typeof nbf === "number" || typeof nbf === "bigint") && isFinite(nbf))) {
      throw new InvalidPayload("nbf claim must be a finite Numeric value");
    }
    if ((toI(nbf) as number) > Math.floor(Date.now() / 1000) + this.leeway) {
      throw new ImmatureSignature("Signature nbf has not been reached");
    }
  }

  /** @internal */
  private get leeway(): number {
    return this._leeway;
  }
}

JWTClaimsSeat.NotBefore = NotBefore;
