import { JWA as JWTJWASeat } from "./namespaces.js";
import { ArgumentError } from "@blazetrails/ruby-compat";
import "./jwa/ecdsa.js";
import { SignerContext } from "./jwa/signer-context.js";
import { rbObjIsKindOf } from "@blazetrails/ruby-compat";
import { JWA as SigningAlgorithmJWA, SigningAlgorithm } from "./jwa/signing-algorithm.js";
import "./jwa/unsupported.js";

export const JWA = {
  resolve(algorithm: string | SigningAlgorithm | null | undefined): SigningAlgorithm {
    if (typeof algorithm === "string") return SigningAlgorithmJWA.find(algorithm);

    if (algorithm == null) throw new ArgumentError("Algorithm must be provided");

    if (!rbObjIsKindOf(algorithm, SigningAlgorithm)) {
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
};

Object.assign(JWTJWASeat, JWA);
