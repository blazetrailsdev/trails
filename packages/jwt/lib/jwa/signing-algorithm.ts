import { JWA as JWTJWASeat } from "../namespaces.js";
import { EncodeError, VerificationKeyError } from "../error.js";

const algorithms: Record<string, SigningAlgorithm> = {};

export abstract class SigningAlgorithm {
  alg!: string;

  static registerAlgorithm(algo: SigningAlgorithm): void {
    algorithms[String(algo.alg).toLowerCase()] = algo;
  }

  static find(algo: string): SigningAlgorithm | undefined {
    const key = String(algo).toLowerCase();
    return Object.hasOwn(algorithms, key) ? algorithms[key] : undefined;
  }

  isValidAlg(algToCheck: string): boolean {
    return this.alg != null && this.alg.toLowerCase() === String(algToCheck).toLowerCase();
  }

  header(..._args: unknown[]): Record<string, string> {
    return { alg: this.alg };
  }

  sign(..._args: unknown[]): Uint8Array {
    this.raiseSignErrorBang("Algorithm implementation is missing the sign method");
  }

  verify(..._args: unknown[]): boolean {
    this.raiseVerifyErrorBang("Algorithm implementation is missing the verify method");
  }

  raiseVerifyErrorBang(message: string): never {
    throw new VerificationKeyError(message);
  }

  raiseSignErrorBang(message: string): never {
    throw new EncodeError(message);
  }
}

JWTJWASeat.SigningAlgorithm = SigningAlgorithm;
