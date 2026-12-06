import { Claims as JWTClaimsSeat } from "../namespaces.js";
import { Hash } from "@blazetrails/ruby-compat/hash";
import { rtest } from "@blazetrails/ruby-compat/object";
import { rbObjIsKindOf } from "@blazetrails/ruby-compat/include";
import { toF } from "@blazetrails/ruby-compat/numeric";
import { InvalidIatError } from "../error.js";

export class IssuedAt {
  private _leeway: number;

  constructor({ leeway = 0 }: { leeway?: number | false | null } = {}) {
    this._leeway = rtest(leeway) ? leeway : 0;
  }

  verifyBang({ context }: { context: { payload: unknown }; [arg: string]: unknown }): void {
    if (!rbObjIsKindOf(context.payload, Hash)) return;
    const payload = context.payload as Record<string, unknown>;
    if (!Object.hasOwn(payload, "iat")) return;

    const iat = payload["iat"];
    if (
      !(typeof iat === "number" || typeof iat === "bigint") ||
      toF(iat) > Date.now() / 1000 + this.leeway
    ) {
      throw new InvalidIatError("Invalid iat");
    }
  }

  /** @internal */
  private get leeway(): number {
    return this._leeway;
  }
}

JWTClaimsSeat.IssuedAt = IssuedAt;
