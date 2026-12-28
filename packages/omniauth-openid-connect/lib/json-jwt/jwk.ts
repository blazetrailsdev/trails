import { JWK as JWTJWK, KeyBase, Thumbprint } from "@blazetrails/jwt";
import { isPlainHash } from "@blazetrails/ruby-compat/object";
import { StandardError } from "@blazetrails/ruby-compat/standard-error";

type Params = Record<string, unknown>;

/** @noRailsEquivalent PERMANENT */
export class UnknownAlgorithm extends StandardError {}

/** @noRailsEquivalent PERMANENT */
export class KidNotFound extends StandardError {}

const toKeyBase = (key: unknown): KeyBase => JWTJWK.new(key, null, { kidGenerator: Thumbprint });

function toParams(params: unknown): Params {
  if (params instanceof JWK) return params.params;
  if (typeof params === "string") return { k: params, kty: "oct" };
  if (params instanceof Map) return Object.fromEntries(params) as Params;
  if (isPlainHash(params)) return { ...params };
  return toKeyBase(params).export();
}

/** @noRailsEquivalent PERMANENT */
export class JWK {
  readonly params: Params;

  /** @noRailsEquivalent PERMANENT */
  constructor(params: unknown) {
    this.params = toParams(params);
    if (this.params.kid == null || this.params.kid === "") {
      delete this.params.kid;
      try {
        this.params.kid = toKeyBase(this.params).kid();
      } catch (e) {
        if (!(e instanceof Error)) throw e;
      }
    }
  }

  get kid(): unknown {
    return this.params.kid ?? null;
  }

  /** @noRailsEquivalent PERMANENT */
  toKey(): unknown {
    if (this.params.kty === "oct") return this.params.k;
    try {
      return toKeyBase(this.params).verifyKey();
    } catch (e) {
      if (!(e instanceof Error)) throw e;
      throw new UnknownAlgorithm("Unknown Key Type");
    }
  }

  /** @noRailsEquivalent PERMANENT */
  toJSON(): Params {
    return this.params;
  }
}

/** @noRailsEquivalent PERMANENT */
export class Set {
  static readonly KidNotFound: typeof KidNotFound = KidNotFound;

  readonly keys: readonly JWK[];

  /** @noRailsEquivalent PERMANENT */
  constructor(jwks: unknown) {
    this.keys = (Array.isArray(jwks) ? jwks : []).map((jwk) => new JWK(jwk));
  }

  /** @noRailsEquivalent PERMANENT */
  get(kid: unknown): JWK | null {
    return this.keys.find((jwk) => jwk.kid != null && jwk.kid === kid) ?? null;
  }
}
