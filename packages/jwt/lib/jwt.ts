import { JWT as JWTSeat } from "./namespaces.js";
import { Encode } from "./encode.js";
import { Configuration } from "./configuration.js";
import { extend } from "@blazetrails/ruby-compat/include";
import "./constants.generated.js";

export * from "./error.js";
export { Base64 } from "./base64.js";
export { JSON } from "./json.js";
export { JWA } from "./jwa.js";
export { Ecdsa } from "./jwa/ecdsa.js";
export { Hmac } from "./jwa/hmac.js";
export { None } from "./jwa/none.js";
export { Ps } from "./jwa/ps.js";
export { Rsa } from "./jwa/rsa.js";
export { VerifierContext } from "./jwa/verifier-context.js";
export { Configuration } from "./configuration.js";
export { Container } from "./configuration/container.js";
export { DecodeConfiguration } from "./configuration/decode-configuration.js";
export { SigningAlgorithm } from "./jwa/signing-algorithm.js";
export { Token } from "./token.js";
export { Encode } from "./encode.js";
export { VERSION, gemVersion } from "./version.js";

export function encode(
  payload: unknown,
  key: unknown,
  algorithm = "HS256",
  headerFields: Record<string, unknown> = {},
): string {
  return new Encode({ payload, key, algorithm, headers: headerFields }).segments();
}

extend(JWTSeat, Configuration);

export const JWT = Object.assign(JWTSeat, { encode }) as typeof JWTSeat & {
  encode: typeof encode;
  configure: typeof Configuration.configure;
  configuration(): import("./configuration/container.js").Container;
};
