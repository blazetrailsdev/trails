import { Base64 } from "@blazetrails/ruby-compat/base64";
import { OpenSSL } from "@blazetrails/ruby-compat/openssl";

export function signedRequest(payload: object, secret: string): string {
  const encodedPayload = base64EncodeUrl(JSON.stringify(payload));
  const encodedSignature = base64EncodeUrl(signature(encodedPayload, secret));
  return [encodedSignature, encodedPayload].join(".");
}

function base64EncodeUrl(value: string | Uint8Array): string {
  return Base64.encode64(value).replaceAll("+", "-").replaceAll("/", "_").replace(/\n/g, "");
}

function signature(payload: string, secret: string): Uint8Array {
  return OpenSSL.HMAC.digest(OpenSSL.Digest.SHA256.new(), secret, payload);
}
