import { Claims as JWTClaimsSeat } from "./namespaces.js";
import { Struct } from "@blazetrails/ruby-compat/struct";
import { VerificationContext } from "./claims/decode-verifier.js";
import { Verifier } from "./claims/verifier.js";

export const Error = Struct.new<"message", { message: string }>("message", { keywordInit: true });

export function verifyPayloadBang(payload: unknown, ...options: unknown[]): null {
  return Verifier.verifyBang(new VerificationContext({ payload }), ...options);
}

export function isValidPayload(payload: unknown, ...options: unknown[]): boolean {
  return payloadErrors(payload, ...options).length === 0;
}

export function payloadErrors(
  payload: unknown,
  ...options: unknown[]
): InstanceType<typeof Error>[] {
  return Verifier.errors(new VerificationContext({ payload }), ...options);
}

JWTClaimsSeat.Error = Error;
Object.assign(JWTClaimsSeat, { verifyPayloadBang, isValidPayload, payloadErrors });

export const Claims = JWTClaimsSeat as typeof JWTClaimsSeat & {
  Error: typeof Error;
  verifyPayloadBang: typeof verifyPayloadBang;
  isValidPayload: typeof isValidPayload;
  payloadErrors: typeof payloadErrors;
};
