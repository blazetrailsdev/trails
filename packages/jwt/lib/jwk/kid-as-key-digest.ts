import { JWK as JWTJWKSeat } from "../namespaces.js";

export class KidAsKeyDigest {
  /** @internal */
  private jwk: { keyDigest(): string };

  constructor(jwk: { keyDigest(): string }) {
    this.jwk = jwk;
  }

  generate(): string {
    return this.jwk.keyDigest();
  }
}

JWTJWKSeat.KidAsKeyDigest = KidAsKeyDigest;
