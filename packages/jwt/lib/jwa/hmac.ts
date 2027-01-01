import { JWA as JWTJWASeat, JWT as JWTSeat } from "../namespaces.js";
import { include } from "@blazetrails/ruby-compat/include";
import { OpenSSL } from "@blazetrails/ruby-compat/openssl";
import { b } from "@blazetrails/ruby-compat/string/b";
import { rbStrBytesize } from "@blazetrails/ruby-compat/string/byte-methods";
import type { DigestClass } from "@blazetrails/ruby-compat/digest";
import type { Container } from "../configuration/container.js";
import { SigningAlgorithm } from "./signing-algorithm.js";

const MIN_KEY_LENGTHS: Readonly<Record<string, number>> = Object.freeze({
  HS256: 32,
  HS384: 48,
  HS512: 64,
});

/** @internal */
const PUBLIC_KEY_BANNER =
  /-----BEGIN (?:RSA |EC |DSA )?PUBLIC KEY-----|-----BEGIN (?:X509 |TRUSTED )?CERTIFICATE-----|---- BEGIN SSH2 PUBLIC KEY ----/;
/** @internal */
const OPENSSH_PUBLIC_KEY =
  /(?:^|[ \t\r\n\f\v])(?:ssh-(?:rsa|dss|ed25519|ed448)|ecdsa-sha2-nistp(?:256|384|521)|sk-(?:ssh-ed25519|ecdsa-sha2-nistp256))(?:-cert-v01)?(?:@openssh\.com)?[ \t\r\n\f\v]+AAAA/;

export class Hmac {
  static readonly MIN_KEY_LENGTHS = MIN_KEY_LENGTHS;
  declare static readonly SecurityUtils: typeof SecurityUtils;

  /** @internal */
  _alg: string;

  /** @internal */
  private readonly digest: DigestClass;

  constructor(alg: string, digest: DigestClass) {
    this._alg = alg;
    this.digest = digest;
  }

  sign({ data, signingKey }: { data: string | Uint8Array; signingKey: unknown }): Uint8Array {
    this.validateKeyBang(signingKey, (message) => this.raiseSignErrorBang(message));

    return OpenSSL.HMAC.digest(this.digest.new(), signingKey as string, data);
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
    this.validateKeyBang(verificationKey, (message) => this.raiseVerifyErrorBang(message));

    return SecurityUtils.secureCompare(
      signature,
      OpenSSL.HMAC.digest(this.digest.new(), verificationKey as string, data),
    );
  }

  /** @internal */
  private validateKeyBang(key: unknown, block: (message: string) => never): null {
    if (typeof key !== "string" && !(key instanceof Uint8Array)) {
      block("HMAC key expected to be a String");
    }
    if (key.length === 0) block("HMAC key cannot be empty");
    if (this.isPublicKeyMaterial(key)) block("HMAC key cannot be a public key or certificate");

    if (
      !(JWTSeat as unknown as { configuration(): Container }).configuration().decode
        .enforceHmacKeyLength
    ) {
      return null;
    }

    const minLength = MIN_KEY_LENGTHS[this.alg!];
    if (rbStrBytesize(key) < minLength) {
      return block(`HMAC key must be at least ${minLength} bytes for ${this.alg} algorithm`);
    }
    return null;
  }

  /** @internal */
  private isPublicKeyMaterial(key: string | Uint8Array): boolean {
    const binary = new TextDecoder("latin1").decode(b(key));
    return PUBLIC_KEY_BANNER.test(binary) || OPENSSH_PUBLIC_KEY.test(binary);
  }
}

export const SecurityUtils = {
  fixedLengthSecureCompare(a: string | Uint8Array, b: string | Uint8Array): boolean {
    return OpenSSL.fixedLengthSecureCompare(a, b);
  },

  secureCompare(a: string | Uint8Array, b: string | Uint8Array): boolean {
    return rbStrBytesize(a) === rbStrBytesize(b) && SecurityUtils.fixedLengthSecureCompare(a, b);
  },
};

Object.defineProperty(Hmac, "SecurityUtils", { value: SecurityUtils });

/* eslint-disable-next-line @typescript-eslint/no-empty-object-type */
export interface Hmac extends SigningAlgorithm {}

include(Hmac, SigningAlgorithm);

const HmacClass = Hmac as typeof Hmac & typeof SigningAlgorithm.ClassMethods;
HmacClass.registerAlgorithm(new Hmac("HS256", OpenSSL.Digest.SHA256));
HmacClass.registerAlgorithm(new Hmac("HS384", OpenSSL.Digest.SHA384));
HmacClass.registerAlgorithm(new Hmac("HS512", OpenSSL.Digest.SHA512));

JWTJWASeat.Hmac = Hmac;
