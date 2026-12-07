import { extend, included } from "@blazetrails/ruby-compat/include";
import { fetch } from "@blazetrails/ruby-compat/hash";
import { JWA as JWTJWASeat } from "../namespaces.js";
import { EncodeError, VerificationKeyError } from "../error.js";

export interface SigningAlgorithm {
  readonly alg: string | null;
  isValidAlg(algToCheck: string): boolean;
  header(...args: unknown[]): Record<string, string | null>;
  sign(...args: unknown[]): Uint8Array | string;
  verify(...args: unknown[]): boolean;
  raiseVerifyErrorBang(message: string): never;
  raiseSignErrorBang(message: string): never;
}

const ClassMethods = {
  registerAlgorithm(algo: SigningAlgorithm): void {
    JWA.registerAlgorithm(algo);
  },
};

export const SigningAlgorithm = {
  ClassMethods,

  get alg(): string | null {
    return (this as { _alg?: string | null })._alg ?? null;
  },

  isValidAlg(this: SigningAlgorithm, algToCheck: string): boolean {
    return this.alg != null && this.alg.toLowerCase() === String(algToCheck).toLowerCase();
  },

  header(this: SigningAlgorithm, ..._args: unknown[]): Record<string, string | null> {
    return { alg: this.alg };
  },

  sign(this: SigningAlgorithm, ..._args: unknown[]): Uint8Array | string {
    this.raiseSignErrorBang("Algorithm implementation is missing the sign method");
  },

  verify(this: SigningAlgorithm, ..._args: unknown[]): boolean {
    this.raiseVerifyErrorBang("Algorithm implementation is missing the verify method");
  },

  raiseVerifyErrorBang(message: string): never {
    throw new VerificationKeyError(message);
  },

  raiseSignErrorBang(message: string): never {
    throw new EncodeError(message);
  },
};

Object.defineProperty(SigningAlgorithm, included, {
  value(klass: object): void {
    extend(klass, ClassMethods);
  },
  enumerable: false,
});

/** @internal */
let _algorithms: Record<string, SigningAlgorithm> | undefined;

export const JWA = {
  registerAlgorithm(algo: SigningAlgorithm): void {
    JWA.algorithms()[String(algo.alg).toLowerCase()] = algo;
  },

  find(algo: string): SigningAlgorithm {
    return fetch(
      JWA.algorithms(),
      String(algo).toLowerCase(),
      JWTJWASeat.Unsupported as SigningAlgorithm,
    );
  },

  /** @internal */
  algorithms(): Record<string, SigningAlgorithm> {
    return (_algorithms ??= {});
  },
};

Object.assign(JWTJWASeat, JWA);

JWTJWASeat.SigningAlgorithm = SigningAlgorithm;
