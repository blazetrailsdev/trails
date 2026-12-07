import { JWA as JWTJWASeat } from "../namespaces.js";
import { include } from "@blazetrails/ruby-compat/include";
import { OpenSSL } from "@blazetrails/ruby-compat/openssl";
import { rbObjClassname } from "@blazetrails/ruby-compat/object";
import { VerificationError } from "../error.js";
import { SigningAlgorithm } from "./signing-algorithm.js";

/* eslint-disable-next-line @typescript-eslint/no-unsafe-declaration-merging */
export class Rsa {
  /** @internal */
  _alg: string;

  /** @internal */
  private readonly digest: string;

  constructor(alg: string) {
    this._alg = alg;
    this.digest = alg.replace("RS", "SHA");
  }

  sign({ data, signingKey }: { data: string | Uint8Array; signingKey: unknown }): Uint8Array {
    if (!(signingKey instanceof OpenSSL.PKey.RSA)) {
      this.raiseSignErrorBang(
        `The given key is a ${rbObjClassname(signingKey)}. It has to be an OpenSSL::PKey::RSA instance`,
      );
    }
    if (!signingKey.isPrivate()) this.raiseSignErrorBang("The given key is not a private key");
    if (signingKey.n.numBits() < 2048) {
      this.raiseSignErrorBang("The key length must be greater than or equal to 2048 bits");
    }

    return signingKey.sign(OpenSSL.Digest.new(this.digest), data);
  }

  verify({
    data,
    signature,
    verificationKey,
  }: {
    data: string | Uint8Array;
    signature: string | Uint8Array;
    verificationKey: unknown;
  }): boolean {
    try {
      if (!(verificationKey instanceof OpenSSL.PKey.RSA)) {
        this.raiseVerifyErrorBang(
          `The given key is a ${rbObjClassname(verificationKey)}. It has to be an OpenSSL::PKey::RSA instance`,
        );
      }

      return verificationKey.verify(OpenSSL.Digest.new(this.digest), signature, data);
    } catch (e) {
      if (e instanceof OpenSSL.PKey.PKeyError) {
        throw new VerificationError("Signature verification raised");
      }
      throw e;
    }
  }
}

/* eslint-disable-next-line @typescript-eslint/no-unsafe-declaration-merging, @typescript-eslint/no-empty-object-type */
export interface Rsa extends SigningAlgorithm {}

include(Rsa, SigningAlgorithm);

(Rsa as typeof Rsa & typeof SigningAlgorithm.ClassMethods).registerAlgorithm(new Rsa("RS256"));
(Rsa as typeof Rsa & typeof SigningAlgorithm.ClassMethods).registerAlgorithm(new Rsa("RS384"));
(Rsa as typeof Rsa & typeof SigningAlgorithm.ClassMethods).registerAlgorithm(new Rsa("RS512"));

JWTJWASeat.Rsa = Rsa;
