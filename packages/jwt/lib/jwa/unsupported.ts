import { extend } from "@blazetrails/ruby-compat/include";
import { JWA as JWTJWASeat } from "../namespaces.js";
import { SigningAlgorithm } from "./signing-algorithm.js";

export const Unsupported = extend(
  {
    sign(this: SigningAlgorithm, ..._args: unknown[]): Uint8Array | string {
      this.raiseSignErrorBang("Unsupported signing method");
    },

    verify(this: SigningAlgorithm, ..._args: unknown[]): boolean {
      this.raiseVerifyErrorBang("Algorithm not supported");
    },
  },
  SigningAlgorithm,
) as unknown as SigningAlgorithm;

JWTJWASeat.Unsupported = Unsupported;
