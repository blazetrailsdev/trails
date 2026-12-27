import { JWK as JWTJWKSeat } from "../namespaces.js";
import { rbObjRespondTo, rbProcCall } from "@blazetrails/ruby-compat/object";
import { MalformedTokenError, SignatureError } from "../error.js";
import type { KeyBase } from "./key-base.js";
import { Set } from "./set.js";

export interface KeyFinderOptions {
  allowNilKid?: boolean;
  jwks?: unknown;
  keyFields?: string[];
}

export class KeyFinder {
  /** @internal */
  private _allowNilKid: boolean | undefined;
  /** @internal */
  private _jwksLoader: unknown;
  /** @internal */
  private _keyFields: string[];
  /** @internal */
  private _jwks: Set | undefined;

  constructor(options: KeyFinderOptions) {
    this._allowNilKid = options.allowNilKid;
    const jwksOrLoader = options.jwks;

    this._jwksLoader = rbObjRespondTo(jwksOrLoader, "call")
      ? jwksOrLoader
      : (_options: unknown) => jwksOrLoader;

    this._keyFields = options.keyFields ?? ["kid"];
  }

  keyFor(kid: unknown, keyField: string = "kid"): unknown {
    if (!(kid == null || typeof kid === "string")) {
      throw new MalformedTokenError(`Invalid type for ${keyField} header parameter`);
    }

    const verifyKey = (jwk: KeyBase | null): unknown => {
      if (!this._jwks!.isAny()) throw new SignatureError("No keys found in jwks");
      if (jwk == null) throw new SignatureError(`Could not find public key for kid ${kid ?? ""}`);

      return jwk.verifyKey();
    };

    const jwk = this.resolveKey(kid, keyField);
    return jwk instanceof Promise ? jwk.then(verifyKey) : verifyKey(jwk);
  }

  call(token: { header: Record<string, unknown> }): unknown {
    for (const keyField of this._keyFields) {
      const fieldValue = token.header[keyField];

      if (fieldValue != null && fieldValue !== false) return this.keyFor(fieldValue, keyField);
    }

    if (this._allowNilKid == null || this._allowNilKid === false) {
      throw new SignatureError("No key id (kid) or x5t found from token headers");
    }

    const kid = token.header["kid"];
    return this.keyFor(kid);
  }

  /**
   * @internal
   * @missingRailsArgs new — PERMANENT
   */
  private resolveKey(
    kid: string | null | undefined,
    keyField: string,
  ): KeyBase | null | Promise<KeyBase | null> {
    const keyMatcher = (key: KeyBase): boolean =>
      (kid == null && this._allowNilKid != null && this._allowNilKid !== false) ||
      (key.get(keyField) ?? null) === (kid ?? null);

    if (this._jwks == null) {
      const jwks = rbProcCall(this._jwksLoader, { [keyField]: kid });
      if (jwks instanceof Promise) {
        return jwks.then((loaded) => {
          this._jwks = new Set(loaded);
          return this.resolveKey(kid, keyField);
        });
      }
      this._jwks = new Set(jwks);
    }
    const jwk = this._jwks.find((key) => keyMatcher(key));

    if (jwk != null) return jwk;

    const jwks = rbProcCall(this._jwksLoader, {
      invalidate: true,
      kidNotFound: true,
      [keyField]: kid,
    });
    if (jwks instanceof Promise) {
      return jwks.then((loaded) => {
        this._jwks = new Set(loaded);
        return this._jwks.find((key) => keyMatcher(key));
      });
    }
    this._jwks = new Set(jwks);
    return this._jwks.find((key) => keyMatcher(key));
  }
}

JWTJWKSeat.KeyFinder = KeyFinder;
