import { Claims as JWTClaimsSeat } from "../namespaces.js";
import { rbFArray } from "@blazetrails/ruby-compat/array";
import { rbInspect, rbObjAsString } from "@blazetrails/ruby-compat/object";
import { rbEqq } from "@blazetrails/ruby-compat/rb-equal";
import { InvalidIssuerError } from "../error.js";

export class Issuer {
  private _issuers: unknown[];

  constructor({ issuers }: { issuers: unknown }) {
    this._issuers = rbFArray(issuers);
  }

  verifyBang({ context }: { context: { payload: unknown }; [arg: string]: unknown }): null {
    const iss = (context.payload as Record<string, unknown>)["iss"];
    if (this.issuers.some((issuer) => rbEqq(issuer, iss))) {
      return null;
    } else {
      throw new InvalidIssuerError(
        `Invalid issuer. Expected ${rbInspect(this.issuers)}, received ${iss != null && iss !== false ? rbObjAsString(iss) : "<none>"}`,
      );
    }
  }

  /** @internal */
  private get issuers(): unknown[] {
    return this._issuers;
  }
}

JWTClaimsSeat.Issuer = Issuer;
