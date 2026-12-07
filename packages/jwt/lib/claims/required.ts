import { Claims as JWTClaimsSeat } from "../namespaces.js";
import { Hash } from "@blazetrails/ruby-compat/hash";
import { rbObjIsKindOf } from "@blazetrails/ruby-compat/include";
import { MissingRequiredClaim } from "../error.js";

export class Required {
  private _requiredClaims: string[];

  constructor({ requiredClaims }: { requiredClaims: string[] }) {
    this._requiredClaims = requiredClaims;
  }

  verifyBang({ context }: { context: { payload: unknown }; [arg: string]: unknown }): void {
    for (const requiredClaim of this.requiredClaims) {
      if (
        rbObjIsKindOf(context.payload, Hash) &&
        Object.hasOwn(context.payload as object, requiredClaim)
      ) {
        continue;
      }

      throw new MissingRequiredClaim(`Missing required claim ${requiredClaim}`);
    }
  }

  /** @internal */
  private get requiredClaims(): string[] {
    return this._requiredClaims;
  }
}

JWTClaimsSeat.Required = Required;
