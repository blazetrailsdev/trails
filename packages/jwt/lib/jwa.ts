import { JWA as JWTJWASeat } from "./namespaces.js";
import { ArgumentError } from "@blazetrails/ruby-compat";
import "./jwa/ecdsa.js";
import "./jwa/hmac.js";
import "./jwa/none.js";
import { SignerContext } from "./jwa/signer-context.js";
import { rbObjIsKindOf } from "@blazetrails/ruby-compat";
import { JWA as SigningAlgorithmJWA, SigningAlgorithm } from "./jwa/signing-algorithm.js";
import "./jwa/unsupported.js";
import "./jwa/verifier-context.js";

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

  resolveAndSort({
    algorithms,
    preferredAlgorithm,
  }: {
    algorithms: unknown;
    preferredAlgorithm: string;
  }): SigningAlgorithm[] {
    const list = (
      algorithms == null ? [] : Array.isArray(algorithms) ? algorithms : [algorithms]
    ).map((alg) => JWA.resolve(alg));
    return [
      ...list.filter((alg) => alg.isValidAlg(preferredAlgorithm)),
      ...list.filter((alg) => !alg.isValidAlg(preferredAlgorithm)),
    ];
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
