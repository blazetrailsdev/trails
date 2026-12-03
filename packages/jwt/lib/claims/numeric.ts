import { Claims as JWTClaimsSeat } from "../namespaces.js";
import { Hash } from "@blazetrails/ruby-compat/hash";
import { rbObjIsKindOf } from "@blazetrails/ruby-compat/include";
import { rbObjClassname } from "@blazetrails/ruby-compat/object";
import { InvalidPayload } from "../error.js";

const NUMERIC_CLAIMS = Object.freeze(["exp", "iat", "nbf"]);

export class Numeric {
  verifyBang({ context }: { context: { payload: unknown } }): void {
    this.validateNumericClaims(context.payload);
  }

  /** @internal */
  private validateNumericClaims(payload: unknown): void {
    for (const claim of NUMERIC_CLAIMS) {
      this.validateIsNumeric(payload, claim);
    }
  }

  /** @internal */
  private validateIsNumeric(payload: unknown, claim: string): void {
    if (!rbObjIsKindOf(payload, Hash)) return;
    const hash = payload as Record<string, unknown>;
    if (!Object.hasOwn(hash, claim)) return;

    if (typeof hash[claim] === "number" || typeof hash[claim] === "bigint") return;

    throw new InvalidPayload(
      `${claim} claim must be a Numeric value but it is a ${rbObjClassname(hash[claim])}`,
    );
  }
}

JWTClaimsSeat.Numeric = Numeric;
