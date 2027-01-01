import { Claims as JWTClaimsSeat } from "../namespaces.js";
import { rbFArray } from "@blazetrails/ruby-compat/array";
import { Hash } from "@blazetrails/ruby-compat/hash";
import { rbObjIsKindOf } from "@blazetrails/ruby-compat/include";
import { rbInspect, rbObjAsString } from "@blazetrails/ruby-compat/object";
import { rbEqq, rbEqual } from "@blazetrails/ruby-compat/rb-equal";
import { InvalidIssuerError } from "../error.js";

export class Issuer {
  private _issuers: unknown[];

  constructor({ issuers }: { issuers: unknown }) {
    this._issuers = rbFArray(issuers).map((item) =>
      typeof item === "symbol" ? rbObjAsString(item) : item,
    );
  }

  verifyBang({ context }: { context: { payload: unknown }; [arg: string]: unknown }): null {
    const iss = rbObjIsKindOf(context.payload, Hash)
      ? (context.payload as Record<string, unknown>)["iss"]
      : null;
    if (this.isExpectedIssuer(iss)) return null;

    throw new InvalidIssuerError(
      `Invalid issuer. Expected ${rbInspect(this.issuers)}, received ${iss == null ? "<none>" : rbObjAsString(iss)}`,
    );
  }

  /** @internal */
  private get issuers(): unknown[] {
    return this._issuers;
  }

  /** @internal */
  private isExpectedIssuer(iss: unknown): boolean {
    if (iss == null) return false;
    if (typeof iss !== "string") return this.issuers.some((issuer) => rbEqual(issuer, iss));

    return this.issuers.some((issuer) => rbEqq(issuer, iss));
  }
}

JWTClaimsSeat.Issuer = Issuer;
