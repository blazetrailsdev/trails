import {
  Base64,
  DecodeError,
  EncodedToken,
  IncorrectAlgorithm,
  JSON,
  VerificationKeyError,
} from "@blazetrails/jwt";
import { isPlainHash } from "@blazetrails/ruby-compat/object";
import { StandardError } from "@blazetrails/ruby-compat/standard-error";
import { rbStrToI } from "@blazetrails/ruby-compat/string/convert";
import { JWK, KidNotFound, Set } from "./jwk.js";

type Claims = Record<string, unknown>;

/** @noRailsEquivalent PERMANENT */
export class Exception extends StandardError {}

/** @noRailsEquivalent PERMANENT */
export class InvalidFormat extends Exception {}

/** @noRailsEquivalent PERMANENT */
export class VerificationFailed extends Exception {}

/** @noRailsEquivalent PERMANENT */
export class UnexpectedAlgorithm extends VerificationFailed {}

const ALGORITHMS: ReadonlySet<unknown> = new globalThis.Set([
  ...["HS256", "HS384", "HS512"],
  ...["RS256", "RS384", "RS512"],
  ...["PS256", "PS384", "PS512"],
  ...["ES256", "ES384", "ES512", "ES256K"],
]);

/** @noRailsEquivalent PERMANENT */
export function toI(value: unknown): number {
  if (typeof value === "string") return Number(rbStrToI(value));
  return typeof value === "number" ? Math.trunc(value) : 0;
}

function decodeSegment(segment: string): Uint8Array {
  try {
    return Base64.urlDecode(segment);
  } catch (e) {
    if (e instanceof DecodeError) throw new InvalidFormat("Invalid JSON Format");
    throw e;
  }
}

function parseSegment(segment: Uint8Array): Claims {
  let parsed: unknown;
  try {
    parsed = JSON.parse(segment);
  } catch (e) {
    if (!(e instanceof SyntaxError || e instanceof DecodeError)) throw e;
  }
  if (!isPlainHash(parsed)) throw new InvalidFormat("Invalid JSON Format");
  return parsed;
}

/** @noRailsEquivalent PERMANENT */
export class JsonJWT {
  readonly header: Claims;
  readonly claims: Claims;
  readonly #token: EncodedToken;

  /** @noRailsEquivalent PERMANENT */
  constructor(token: string) {
    const [header, claims] = token.split(".").map(decodeSegment);
    this.header = parseSegment(header);
    this.claims = parseSegment(claims);
    for (const key of ["exp", "nbf", "iat"]) {
      const value = this.claims[key];
      if (value != null && value !== false) this.claims[key] = toI(value);
    }
    this.#token = new EncodedToken(token);
  }

  /** @noRailsEquivalent PERMANENT */
  static decode(jwtString: unknown, key: unknown): JsonJWT {
    if (typeof jwtString !== "string" || jwtString.split(".").length !== 3) {
      throw new InvalidFormat("Invalid JWS Format. JWS should include 3 segments.");
    }
    const jwt = new JsonJWT(jwtString);
    if (key !== "skip_verification") jwt.verifyBang(key);
    return jwt;
  }

  /** @noRailsEquivalent PERMANENT */
  get algorithm(): unknown {
    return this.header.alg ?? null;
  }

  /** @noRailsEquivalent PERMANENT */
  verifyBang(publicKeyOrSecret: unknown, algorithms: readonly unknown[] | null = null): true {
    const alg = this.algorithm;
    if (!ALGORITHMS.has(alg)) throw new UnexpectedAlgorithm("Unknown Signature Algorithm");
    if (algorithms != null && !algorithms.includes(alg)) {
      throw new UnexpectedAlgorithm("Unexpected alg header");
    }
    if (publicKeyOrSecret == null || !this.isValid(this.withJwkSupport(publicKeyOrSecret))) {
      throw new VerificationFailed("Signature verification failed");
    }
    return true;
  }

  private isValid(key: unknown): boolean {
    try {
      return this.#token.isValidSignature({ algorithm: this.algorithm as string, key });
    } catch (e) {
      if (e instanceof VerificationKeyError || e instanceof IncorrectAlgorithm) {
        throw new UnexpectedAlgorithm(e.message);
      }
      if (e instanceof DecodeError) throw new VerificationFailed(e.message);
      throw e;
    }
  }

  private withJwkSupport(key: unknown): unknown {
    if (key instanceof JWK) return key.toKey();
    if (!(key instanceof Set)) return key;
    const jwk = key.get(this.header.kid);
    if (jwk == null) throw new KidNotFound("No key matches the token's kid");
    return jwk.toKey();
  }
}

/** @noRailsEquivalent PERMANENT */
export const JWS = { InvalidFormat, VerificationFailed, UnexpectedAlgorithm };
