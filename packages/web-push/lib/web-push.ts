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

const members = {
  VERSION,

  async payloadSend({
    message = "",
    endpoint,
    p256dh = "",
    auth = "",
    vapid = {},
    ...options
  }: PayloadSendOptions): ReturnType<Request["perform"]> {
    return new Request({
      message,
      subscription: WebPush.subscription(endpoint, p256dh, auth),
      vapid,
      ...options,
    }).perform();
  },

  generateKey(): VapidKey {
    return new VapidKey();
  },

  encode64(bytes: string | Uint8Array): string {
    return Base64.urlsafeEncode64(bytes);
  },

  decode64(str: string): string {
    return Base64.urlsafeDecode64(str);
  },

  /** @internal */
  subscription(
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
  },
};

export const WebPush = Object.defineProperties(
  WebPushSeat,
  Object.getOwnPropertyDescriptors(members),
) as typeof WebPushSeat & typeof members;

export { Encryption } from "./encryption.js";
export * from "./errors.js";
export { Request } from "./request.js";
export { VapidKey } from "./vapid-key.js";
