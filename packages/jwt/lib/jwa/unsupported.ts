import { JWA as JWTJWASeat } from "../namespaces.js";
import { SigningAlgorithm } from "./signing-algorithm.js";

class UnsupportedAlgorithm extends SigningAlgorithm {
  override sign(..._args: unknown[]): Uint8Array {
    this.raiseSignErrorBang("Unsupported signing method");
  }

  override verify(..._args: unknown[]): boolean {
    this.raiseVerifyErrorBang("Algorithm not supported");
  }
}

export const Unsupported: SigningAlgorithm = new UnsupportedAlgorithm();

JWTJWASeat.Unsupported = Unsupported;
