import { JWA as JWTJWASeat } from "../namespaces.js";
import type { SigningAlgorithm } from "./signing-algorithm.js";

export class SignerContext {
  readonly jwa: SigningAlgorithm;
  private key: unknown;

  constructor({ jwa, key }: { jwa: SigningAlgorithm; key: unknown }) {
    this.jwa = jwa;
    this.key = key;
  }

  sign(kwargs: Record<string, unknown>): Uint8Array | string {
    return this.jwa.sign({ ...kwargs, signingKey: this.key });
  }
}

JWTJWASeat.SignerContext = SignerContext;
