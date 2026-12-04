import { Base64 } from "@blazetrails/ruby-compat/base64";
import { Request, type RequestOptions, type VapidOptions } from "./request.js";
import { VapidKey } from "./vapid-key.js";
import { VERSION } from "./version.js";
import { WebPush as WebPushSeat } from "./namespaces.js";
import "./constants.generated.js";

export interface PayloadSendOptions extends RequestOptions {
  message?: string | null;
  endpoint: string;
  p256dh?: string;
  auth?: string;
  vapid?: VapidOptions;
}

export async function payloadSend({
  message = "",
  endpoint,
  p256dh = "",
  auth = "",
  vapid = {},
  ...options
}: PayloadSendOptions): ReturnType<Request["perform"]> {
  return new Request({
    message,
    subscription: subscription(endpoint, p256dh, auth),
    vapid,
    ...options,
  }).perform();
}

export function generateKey(): VapidKey {
  return new VapidKey();
}

export function encode64(bytes: string | Uint8Array): string {
  return Base64.urlsafeEncode64(bytes);
}

export function decode64(str: string): Uint8Array {
  return Base64.urlsafeDecode64(str);
}

/** @internal */
export function subscription(
  endpoint: string,
  p256dh: string,
  auth: string,
): { endpoint: string; keys: { p256dh: string; auth: string } } {
  return {
    endpoint,
    keys: {
      p256dh,
      auth,
    },
  };
}

const members = { VERSION, payloadSend, generateKey, encode64, decode64, subscription };

export const WebPush = Object.assign<typeof WebPushSeat, typeof members>(WebPushSeat, members);

export { Encryption } from "./encryption.js";
export * from "./errors.js";
export { Request } from "./request.js";
export { VapidKey } from "./vapid-key.js";
