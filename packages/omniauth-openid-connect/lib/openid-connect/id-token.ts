import { rbFArray } from "@blazetrails/ruby-compat/array";
import { rbObjAsString } from "@blazetrails/ruby-compat/object";
import { rbStrToI } from "@blazetrails/ruby-compat/string/convert";
import { attrMissingBang } from "../attr-required.js";
import { JsonJWT } from "../json-jwt/jwt.js";
import { Exception } from "./exception.js";

/** @noRailsEquivalent PERMANENT */
export class InvalidToken extends Exception {}

/** @noRailsEquivalent PERMANENT */
export class ExpiredToken extends InvalidToken {}

/** @noRailsEquivalent PERMANENT */
export class InvalidIssuer extends InvalidToken {}

/** @noRailsEquivalent PERMANENT */
export class InvalidNonce extends InvalidToken {}

/** @noRailsEquivalent PERMANENT */
export class InvalidAudience extends InvalidToken {}

/** @noRailsEquivalent PERMANENT */
export interface Expected {
  issuer?: unknown;
  clientId?: unknown;
  nonce?: unknown;
  audience?: unknown;
}

function toI(value: unknown): number {
  if (typeof value === "string") return Number(rbStrToI(value));
  return typeof value === "number" ? Math.trunc(value) : 0;
}

const tryToS = (value: unknown): string | null => (value == null ? null : rbObjAsString(value));

/** @noRailsEquivalent PERMANENT */
export class IdToken {
  readonly rawAttributes: Record<string, unknown>;

  /** @noRailsEquivalent PERMANENT */
  constructor(attributes: JsonJWT | Record<string, unknown>) {
    this.rawAttributes = attributes instanceof JsonJWT ? attributes.claims : attributes;
    const { iss, sub, aud, exp, iat } = this.rawAttributes;
    attrMissingBang({ iss, sub, aud, exp, iat });
  }

  /** @noRailsEquivalent PERMANENT */
  static decode(jwtString: unknown, key: unknown): IdToken {
    return new IdToken(JsonJWT.decode(jwtString, key));
  }

  get sub(): string {
    return rbObjAsString(this.rawAttributes.sub);
  }

  /** @noRailsEquivalent PERMANENT */
  verifyBang(expected: Expected): true {
    const { iss, aud, exp, nonce } = this.rawAttributes;
    if (!(toI(exp) > Math.trunc(Date.now() / 1000))) {
      throw new ExpiredToken("Invalid ID token: Expired token");
    }
    if (tryToS(iss) !== (expected.issuer ?? null)) {
      throw new InvalidIssuer("Invalid ID token: Issuer does not match");
    }
    if (tryToS(nonce) !== (expected.nonce ?? null)) {
      throw new InvalidNonce("Invalid ID Token: Nonce does not match");
    }
    if (!rbFArray(aud).includes(expected.audience ?? expected.clientId)) {
      throw new InvalidAudience("Invalid ID token: Audience does not match");
    }
    return true;
  }
}
