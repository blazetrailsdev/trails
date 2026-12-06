import { JWK as JWTJWKSeat } from "../namespaces.js";
import { Base64 } from "@blazetrails/ruby-compat/base64";
import { Digest } from "@blazetrails/ruby-compat/digest";
import { JSON } from "../json.js";

export class Thumbprint {
  readonly jwk: { members(): Record<string, unknown> };

  constructor(jwk: { members(): Record<string, unknown> }) {
    this.jwk = jwk;
  }

  generate(): string {
    return Base64.urlsafeEncode64(
      Digest.SHA256.digest(
        JSON.generate(
          Object.fromEntries(
            Object.entries(this.jwk.members()).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)),
          ),
        ),
      ),
      { padding: false },
    );
  }

  toString(): string {
    return this.generate();
  }
}

JWTJWKSeat.Thumbprint = Thumbprint;
