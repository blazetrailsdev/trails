import { JWA as JWTJWASeat } from "../namespaces.js";
import type { SigningAlgorithm } from "./signing-algorithm.js";

export class VerifierContext {
  readonly jwa: SigningAlgorithm;
  private keys: unknown[];

  constructor({ jwa, keys }: { jwa: SigningAlgorithm; keys: unknown }) {
    this.jwa = jwa;
    this.keys = keys == null ? [] : Array.isArray(keys) ? keys : [keys];
  }

  verify(kwargs: Record<string, unknown>): boolean {
    return this.keys.some((key) => this.jwa.verify({ ...kwargs, verificationKey: key }));
  }
}

JWTJWASeat.VerifierContext = VerifierContext;
