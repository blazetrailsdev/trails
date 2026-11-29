import { JWT as JWTSeat } from "./namespaces.js";
import { Encode } from "./encode.js";
import "./constants.generated.js";

export * from "./error.js";
export { Base64 } from "./base64.js";
export { JSON } from "./json.js";
export { JWA } from "./jwa.js";
export { Ecdsa } from "./jwa/ecdsa.js";
export { SigningAlgorithm } from "./jwa/signing-algorithm.js";
export { Token } from "./token.js";
export { Encode } from "./encode.js";
export { VERSION } from "./version.js";

export function encode(
  payload: unknown,
  key: unknown,
  algorithm = "HS256",
  headerFields: Record<string, unknown> = {},
): string {
  return new Encode({ payload, key, algorithm, headers: headerFields }).segments();
}

export const JWT = Object.assign(JWTSeat, { encode });
