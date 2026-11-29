import { JWT } from "@blazetrails/jwt";
import { StandardError } from "@blazetrails/ruby-compat";
import { HTTP } from "@blazetrails/ruby-compat/net/http";
import { Net } from "@blazetrails/ruby-compat/net/protocol";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Encryption } from "../lib/encryption.js";
import {
  ExpiredSubscription,
  InvalidSubscription,
  PayloadTooLarge,
  PushServiceError,
  ResponseError,
  TooManyRequests,
  Unauthorized,
  WebPush,
} from "../lib/web-push.js";
import { vapidOptions } from "./support/spec-helper.js";

function stubRequest(status: number, message = "", body = ""): { mock: { calls: unknown[][] } } {
  const klass = Net.HTTPResponse.responseClass(String(status));
  return vi.spyOn(HTTP.prototype, "request").mockImplementation(async () => {
    const resp = Object.create(klass.prototype) as Record<string, unknown>;
    Object.defineProperties(resp, {
      code: { value: String(status) },
      message: { value: message },
      body: { value: body },
    });
    return resp as never;
  });
}

describe("WebPush", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("has a version number", () => {
    expect(WebPush.VERSION).not.toBeNull();
  });

  describe(".decode64", () => {
    const aPaddedKey = "YWJjZGU=";

    it("urlsafe decodes padded base64 string", () => {
      expect(WebPush.decode64(aPaddedKey)).toBe("abcde");
    });

    it("urlsafe decodes unpadded base64 string", () => {
      expect(WebPush.decode64(aPaddedKey.replaceAll("=", ""))).toBe("abcde");
    });
  });

  for (const endpoint of [
    "https://fcm.googleapis.com/gcm/send/subscription-id",
    "https://updates.push.services.mozilla.com/push/v1/subscription-id",
  ]) {
    describe(endpoint, () => {
      const subject = (): Promise<unknown> =>
        WebPush.payloadSend({
          message: JSON.stringify({ body: "body" }),
          endpoint,
          p256dh:
            "BN4GvZtEZiZuqFxSKVZfSfluwKBD7UxHNBmWkfiZfCtgDE8Bwh-_MtLXbBxTBAWH9r7IPKL0lhdcaqtL1dfxU5E=",
          auth: "Q2BoAjC09xH3ywDLNJr-dA==",
          vapid: vapidOptions(),
        });

      beforeEach(() => {
        vi.spyOn(Encryption, "encrypt").mockReturnValue(new TextEncoder().encode("encrypted"));
        vi.spyOn(JWT, "encode").mockReturnValue("jwt.encoded.payload");
      });

      it("raises InvalidSubscription if the API returns a 404 Error", async () => {
        stubRequest(404);
        await expect(subject()).rejects.toThrow(InvalidSubscription);
      });

      it("raises ExpiredSubscription if the API returns a 410 Error", async () => {
        stubRequest(410);
        await expect(subject()).rejects.toThrow(ExpiredSubscription);
      });

      it("raises Unauthorized if the API returns a 401 Error, a 403 Error or 400 with specific message", async () => {
        stubRequest(401);
        await expect(subject()).rejects.toThrow(Unauthorized);

        stubRequest(403);
        await expect(subject()).rejects.toThrow(Unauthorized);

        stubRequest(400, "UnauthorizedRegistration");
        await expect(subject()).rejects.toThrow(Unauthorized);
      });

      it("raises PayloadTooLarge if the API returns a 413 Error", async () => {
        stubRequest(413);
        await expect(subject()).rejects.toThrow(PayloadTooLarge);
      });

      it("raises TooManyRequests if the API returns a 429 Error", async () => {
        stubRequest(429);
        await expect(subject()).rejects.toThrow(TooManyRequests);
      });

      it("raises PushServiceError if the API returns a 5xx Error", async () => {
        stubRequest(500);
        await expect(subject()).rejects.toThrow(PushServiceError);

        stubRequest(503);
        await expect(subject()).rejects.toThrow(PushServiceError);
      });

      it("raises ResponseError for unsuccessful status code by default", async () => {
        stubRequest(401);

        await expect(subject()).rejects.toThrow(ResponseError);
      });

      it("supplies the original status code on the ResponseError", async () => {
        stubRequest(401, "", "Oh snap");

        const error = (await subject().catch((e: unknown) => e)) as ResponseError;
        expect(error).toBeInstanceOf(ResponseError);
        expect((error.response as unknown as { code: string }).code).toBe("401");
        expect(error.response.body).toBe("Oh snap");
      });

      it("raises exception on error by default", async () => {
        vi.spyOn(HTTP.prototype, "request").mockRejectedValue(new StandardError());

        await expect(subject()).rejects.toThrow(StandardError);
      });

      it("calls the relevant service with the correct headers", async () => {
        const request = stubRequest(201);

        const result = await subject();

        expect(result).toBeInstanceOf(Net.HTTPCreated);
        expect((result as { code: string }).code).toBe("201");
        const req = request.mock.calls[0][0] as InstanceType<typeof HTTP.Post>;
        expect(req.get("Authorization")).toBe(
          "vapid t=jwt.encoded.payload,k=BB37UCyc8LLX4PNQSe-04vSFvpUWGrENubUaslVFM_l5TxcGVMY0C3RXPeUJAQHKYlcOM2P4vTYmkoo0VZGZTM4",
        );
        expect(req.get("Content-Encoding")).toBe("aes128gcm");
        expect(req.get("Ttl")).toBe("2419200");
        expect(req.get("Urgency")).toBe("normal");
      });
    });
  }
});
