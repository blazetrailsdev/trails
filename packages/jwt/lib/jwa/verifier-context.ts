import { JWA as JWTJWASeat } from "../namespaces.js";
import { rbFArray } from "@blazetrails/ruby-compat/array";
import { IncorrectAlgorithm, VerificationError } from "../error.js";
import type { SigningAlgorithm } from "./signing-algorithm.js";

export class VerifierContext {
  readonly jwa: SigningAlgorithm;
  private keys: unknown[];

  constructor({ jwa, keys }: { jwa: SigningAlgorithm; keys: unknown }) {
    this.jwa = jwa;
    this.keys = rbFArray(keys);
  }

  verify(kwargs: Record<string, unknown>): boolean {
    const errors: unknown[] = [];
    const verified = this.keys.some((key) => {
      try {
        return this.jwa.verify({ ...kwargs, verificationKey: key });
      } catch (e) {
        if (!(e instanceof VerificationError || e instanceof IncorrectAlgorithm)) throw e;
        errors.push(e);
        return false;
      }
    });
    if (!verified && errors.length !== 0) throw errors[0];

    return verified;
  }
}

JWTJWASeat.VerifierContext = VerifierContext;
