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
import { VerifierContext } from "./jwa/verifier-context.js";
import { EncodeError, VerificationKeyError } from "./error.js";
import { KeyBase } from "./jwk/key-base.js";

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
    algorithm: string | SigningAlgorithm | unknown[];
    key: unknown;
  }): SignerContext | KeyBase {
    if (key instanceof KeyBase) {
      JWA.validateJwkAlgorithmsBang(key, algorithm, EncodeError);

      return key;
    }

    return new SignerContext({ jwa: JWA.resolve(algorithm as string | SigningAlgorithm), key });
  },

  createVerifiers({
    algorithms,
    keys,
    preferredAlgorithm,
  }: {
    algorithms: string | SigningAlgorithm | unknown[] | null;
    keys: unknown[];
    preferredAlgorithm: string;
  }): (KeyBase | VerifierContext)[] {
    const [jwks, otherKeys] = partition(keys, (key) => key instanceof KeyBase) as [
      KeyBase[],
      unknown[],
    ];

    JWA.validateJwkAlgorithmsBang(jwks, algorithms, VerificationKeyError);

    return [
      ...jwks,
      ...JWA.resolveAndSort({ algorithms, preferredAlgorithm }).map(
        (jwa) => new VerifierContext({ jwa, keys: otherKeys }),
      ),
    ];
  },

  validateJwkAlgorithmsBang(
    jwks: KeyBase | KeyBase[],
    algorithms: string | SigningAlgorithm | unknown[] | null,
    errorClass: new (message: string) => Error,
  ): void {
    algorithms = rbFArray(algorithms);

    if (algorithms.length === 0) return;

    if (
      (rbFArray(jwks) as KeyBase[]).every((jwk) =>
        algorithms.some((alg) => jwk.jwa.isValidAlg(alg as string)),
      )
    ) {
      return;
    }

    throw new errorClass(
      `Provided JWKs do not support one of the specified algorithms: ${algorithms.join(", ")}`,
    );
  },
};

Object.assign(JWTJWASeat, JWA);
