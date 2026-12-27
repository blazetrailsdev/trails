import { Base64 } from "@blazetrails/ruby-compat/base64";
import { JSON } from "@blazetrails/ruby-compat/json";
import { NotImplementedError } from "@blazetrails/ruby-compat/not-implemented-error";
import { rbObjAsString } from "@blazetrails/ruby-compat/object";
import { OpenSSL } from "@blazetrails/ruby-compat/openssl";
import { rbEqual } from "@blazetrails/ruby-compat/rb-equal";
import { stringSplit } from "@blazetrails/ruby-compat/string/split";

type Payload = Record<string, unknown>;

export class UnknownSignatureAlgorithmError extends NotImplementedError {}

export class SignedRequest {
  static readonly UnknownSignatureAlgorithmError: typeof UnknownSignatureAlgorithmError =
    UnknownSignatureAlgorithmError;
  static readonly SUPPORTED_ALGORITHM: string = "HMAC-SHA256";

  readonly value: string;
  readonly secret: string;
  /** @internal */
  _payload?: Payload | null;

  static parse(value: string, secret: string): Payload | null {
    return new this(value, secret).payload();
  }

  constructor(value: string, secret: string) {
    this.value = value;
    this.secret = secret;
  }

  payload(): Payload | null {
    return (this._payload ??= this.parseSignedRequest());
  }

  /** @internal */
  private parseSignedRequest(): Payload | null {
    const [signature, encodedPayload] = stringSplit(this.value, ".");
    if (signature == null) return null;

    const decodedHexSignature = this.base64DecodeUrl(signature);
    const decodedPayload = JSON.parse(this.base64DecodeUrl(encodedPayload)) as Payload;

    if (!(decodedPayload["algorithm"] === SignedRequest.SUPPORTED_ALGORITHM)) {
      throw new UnknownSignatureAlgorithmError(
        `unknown algorithm: ${rbObjAsString(decodedPayload["algorithm"] ?? null)}`,
      );
    }

    if (this.isValidSignature(decodedHexSignature, encodedPayload)) {
      return decodedPayload;
    }
    return null;
  }

  /** @internal */
  private isValidSignature(
    signature: Uint8Array,
    payload: string,
    algorithm: ReturnType<typeof OpenSSL.Digest.SHA256.new> = OpenSSL.Digest.SHA256.new(),
  ): boolean {
    return rbEqual(OpenSSL.HMAC.digest(algorithm, this.secret, payload), signature);
  }

  /** @internal */
  private base64DecodeUrl(value: string): Uint8Array {
    value += "=".repeat(4 - (value.length % 4));
    return Base64.decode64(value.replaceAll("-", "+").replaceAll("_", "/"));
  }
}

export const Facebook = { SignedRequest };

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([
  [() => Facebook, null, "OmniAuth::Facebook"],
  [() => SignedRequest, null, "OmniAuth::Facebook::SignedRequest"],
  [
    () => UnknownSignatureAlgorithmError,
    null,
    "OmniAuth::Facebook::SignedRequest::UnknownSignatureAlgorithmError",
  ],
]);
