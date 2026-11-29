import { Claims as JWTClaimsSeat } from "../namespaces.js";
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
    if (payload == null || typeof payload !== "object" || Array.isArray(payload)) return;
    if (!Object.hasOwn(payload, claim)) return;

    const value = (payload as Record<string, unknown>)[claim];
    if (typeof value === "number" || typeof value === "bigint") return;

    const klass = value === null ? "NilClass" : typeof value === "string" ? "String" : typeof value;
    throw new InvalidPayload(`${claim} claim must be a Numeric value but it is a ${klass}`);
  }
}

JWTClaimsSeat.Numeric = Numeric;
