import { JWA as JWTJWASeat } from "./namespaces.js";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import "./jwa/ecdsa.js";
import "./jwa/hmac.js";
import "./jwa/none.js";
import "./jwa/ps.js";
import "./jwa/rsa.js";
import { SignerContext } from "./jwa/signer-context.js";
import { rbFArray } from "@blazetrails/ruby-compat/array";
import { rbObjIsKindOf } from "@blazetrails/ruby-compat/include";
import { partition } from "@blazetrails/ruby-compat/enumerable";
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
    return partition(
      rbFArray(algorithms).map((alg) => JWA.resolve(alg as string | SigningAlgorithm)),
      (alg) => alg.isValidAlg(preferredAlgorithm),
    ).flat();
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
