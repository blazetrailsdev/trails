import { prepend } from "@blazetrails/ruby-compat";
import "@blazetrails/ruby-compat/net/http";
import { Net } from "@blazetrails/ruby-compat/net/protocol";
import { describe, expect, it } from "vitest";
import { ResponseError } from "../lib/errors.js";
import { Request } from "../lib/request.js";
import { vapidOptions } from "./support/spec-helper.js";

describe("WebPush::Request", () => {
  it("runs a prepended perform against the request's endpoint, options, headers and body", async () => {
    type Host = {
      _endpoint: string;
      _options: { endpointIp?: string };
      uri(): { host: string; port: number; requestUri(): string };
      headers(): Record<string, string>;
      body(): string | Uint8Array;
      verifyResponse(resp: unknown): void;
    };
    const PersistentRequest = {
      async perform(this: Host): Promise<unknown> {
        return {
          endpoint: this._endpoint,
          endpointIp: this._options.endpointIp,
          host: this.uri().host,
          port: this.uri().port,
          requestUri: this.uri().requestUri(),
          ttl: this.headers()["Ttl"],
          body: this.body(),
          verifyResponse: typeof this.verifyResponse,
        };
      },
    };
    class PinnedRequest extends Request {}
    prepend(PinnedRequest, PersistentRequest);

    const request = new PinnedRequest({
      subscription: {
        endpoint: "https://fcm.googleapis.com/gcm/send/subscription-id",
        keys: { p256dh: "p256dh", auth: "auth" },
      },
      vapid: vapidOptions(),
      endpointIp: "142.250.0.1",
    });

    expect(await request.perform()).toEqual({
      endpoint: "https://fcm.googleapis.com/gcm/send/subscription-id",
      endpointIp: "142.250.0.1",
      host: "fcm.googleapis.com",
      port: 443,
      requestUri: "/gcm/send/subscription-id",
      ttl: "2419200",
      body: "",
      verifyResponse: "function",
    });
  });

  it("renders a nil host as Ruby's empty string in the error message", () => {
    const response = new Net.HTTPUnauthorized("1.1", "401", "");

    expect(new ResponseError(response, null).message).toBe(
      "host: , #<Net::HTTPUnauthorized 401  readbody=false>\nbody:\n",
    );
  });

  it("renders a nil ttl as Ruby's empty string", () => {
    const request = new Request({
      subscription: {
        endpoint: "https://fcm.googleapis.com/gcm/send/subscription-id",
        keys: { p256dh: "p256dh", auth: "auth" },
      },
      vapid: {},
      ttl: null as never,
    });

    expect(request.headers()["Ttl"]).toBe("");
  });
});
