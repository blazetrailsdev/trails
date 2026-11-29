import { JWA as JWTJWASeat } from "./namespaces.js";
import { ArgumentError } from "@blazetrails/ruby-compat";
import "./jwa/ecdsa.js";
import { SignerContext } from "./jwa/signer-context.js";
import { SigningAlgorithm } from "./jwa/signing-algorithm.js";
import { Unsupported } from "./jwa/unsupported.js";

const JWAMembers = {
  resolve(algorithm: string | SigningAlgorithm | null | undefined): SigningAlgorithm {
    if (typeof algorithm === "string") return JWA.find(algorithm);

    if (algorithm == null) throw new ArgumentError("Algorithm must be provided");

    if (!(algorithm instanceof SigningAlgorithm)) {
      throw new ArgumentError(
        "Custom algorithms are required to include JWT::JWA::SigningAlgorithm",
      );
    }

    return algorithm;
  },

  createSigner({
    algorithm,
    key,
  }: {
    algorithm: string | SigningAlgorithm;
    key: unknown;
  }): SignerContext {
    return new SignerContext({ jwa: JWA.resolve(algorithm), key });
  },

  registerAlgorithm(algo: SigningAlgorithm): void {
    SigningAlgorithm.registerAlgorithm(algo);
  },

  find(algo: string): SigningAlgorithm {
    return SigningAlgorithm.find(algo) ?? Unsupported;
  },
};

export const JWA = Object.defineProperties(
  JWTJWASeat,
  Object.getOwnPropertyDescriptors(JWAMembers),
) as typeof JWTJWASeat & typeof JWAMembers;
