import { DelegateClass } from "@blazetrails/ruby-compat/delegate";
import { OpenSSL } from "@blazetrails/ruby-compat/openssl";
import { SignatureAlgorithm } from "../namespaces.js";
import { Base, UnsupportedParameterError } from "./base.js";

export class SigningKey extends DelegateClass(OpenSSL.PKey.RSA) {
  constructor(...args: ConstructorParameters<typeof OpenSSL.PKey.RSA>) {
    super(new OpenSSL.PKey.RSA(...args));
  }

  verifyKey(): VerifyKey {
    return new VerifyKey(this.publicKey.toPem());
  }
}

export class VerifyKey extends DelegateClass(OpenSSL.PKey.RSA) {
  static deserialize(...args: ConstructorParameters<typeof OpenSSL.PKey.RSA>): VerifyKey {
    return new this(...args);
  }

  constructor(...args: ConstructorParameters<typeof OpenSSL.PKey.RSA>) {
    super(new OpenSSL.PKey.RSA(...args));
  }

  serialize(): string {
    return this.toPem();
  }
}

export class RSA extends Base<SigningKey, VerifyKey> {
  static readonly SigningKey = SigningKey;
  static readonly VerifyKey = VerifyKey;
  static ACCEPTED_HASH_FUNCTIONS: readonly string[] = Object.freeze(["SHA256", "SHA384", "SHA512"]);
  static readonly DEFAULT_KEY_SIZE = 2048;

  declare readonly hashFunction: string;

  constructor({ hashFunction }: { hashFunction?: string } = {}) {
    super();
    const { ACCEPTED_HASH_FUNCTIONS } = this.constructor as typeof RSA;
    if (hashFunction === undefined) hashFunction = ACCEPTED_HASH_FUNCTIONS[0];
    if (ACCEPTED_HASH_FUNCTIONS.includes(hashFunction)) {
      this.hashFunction = hashFunction;
    } else {
      throw new UnsupportedParameterError(`Unsupported hash function '${hashFunction}'`);
    }
  }

  generateSigningKey({ size = RSA.DEFAULT_KEY_SIZE }: { size?: number } = {}): SigningKey {
    return (this._signingKey = new SigningKey(size));
  }
}

SignatureAlgorithm.RSA = RSA;

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([
  [() => RSA, null, "OpenSSL::SignatureAlgorithm::RSA"],
  [() => SigningKey, null, "OpenSSL::SignatureAlgorithm::RSA::SigningKey"],
  [() => VerifyKey, null, "OpenSSL::SignatureAlgorithm::RSA::VerifyKey"],
]);
