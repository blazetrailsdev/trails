import { JWT } from "@blazetrails/jwt";
import { StandardError } from "@blazetrails/ruby-compat";
import { Net } from "@blazetrails/ruby-compat/net/protocol";
import { URI } from "@blazetrails/ruby-compat/uri";
import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from "vitest";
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
import { stubRequest, vapidOptions, vapidPublicKey } from "./support/spec-helper.js";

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
      expect(WebPush.decode64(aPaddedKey)).toEqual(new TextEncoder().encode("abcde"));
    });

    it("urlsafe decodes unpadded base64 string", () => {
      expect(WebPush.decode64(aPaddedKey.replaceAll("=", ""))).toEqual(
        new TextEncoder().encode("abcde"),
      );
    });
  });

  describe("chrome FCM endpoint", () => {
    const endpoint = "https://fcm.googleapis.com/gcm/send/subscription-id";
    const expectedEndpoint = endpoint;

    const message = JSON.stringify({ body: "body" });
    const p256dh =
      "BN4GvZtEZiZuqFxSKVZfSfluwKBD7UxHNBmWkfiZfCtgDE8Bwh-_MtLXbBxTBAWH9r7IPKL0lhdcaqtL1dfxU5E=";
    const auth = "Q2BoAjC09xH3ywDLNJr-dA==";
    const payload = new TextEncoder().encode("encrypted");
    const expectedBody = "encrypted";
    let expectedHeaders: Record<string, string>;

    const vapidHeader = `vapid t=jwt.encoded.payload,k=${vapidPublicKey().replaceAll("=", "")}`;

    let encrypt: MockInstance<typeof Encryption.encrypt>;

    beforeEach(() => {
      expectedHeaders = {
        Accept: "*/*",
        "Accept-Encoding": "gzip;q=1.0,deflate;q=0.6,identity;q=0.3",
        "Content-Encoding": "aes128gcm",
        "Content-Type": "application/octet-stream",
        Ttl: "2419200",
        Urgency: "normal",
        "User-Agent": "Ruby",
      };
      encrypt = vi.spyOn(Encryption, "encrypt").mockReturnValue(payload);
      vi.spyOn(JWT, "encode").mockReturnValue("jwt.encoded.payload");
    });

    const subject = (): ReturnType<typeof WebPush.payloadSend> =>
      WebPush.payloadSend({
        message,
        endpoint,
        p256dh,
        auth,
        vapid: vapidOptions(),
      });

    it("calls the relevant service with the correct headers", async () => {
      expectedHeaders["Authorization"] = vapidHeader;

      stubRequest("post", expectedEndpoint)
        .with({ body: expectedBody, headers: expectedHeaders })
        .toReturn({ status: 201, body: "", headers: {} });

      const result = await subject();

      expect(encrypt).toHaveBeenCalled();
      expect(result).toBeInstanceOf(Net.HTTPCreated);
      expect(result.code).toBe("201");
    });

    it("raises InvalidSubscription if the API returns a 404 Error", async () => {
      stubRequest("post", expectedEndpoint).toReturn({ status: 404, body: "", headers: {} });
      await expect(subject()).rejects.toThrow(InvalidSubscription);
    });

    it("raises ExpiredSubscription if the API returns a 410 Error", async () => {
      stubRequest("post", expectedEndpoint).toReturn({ status: 410, body: "", headers: {} });
      await expect(subject()).rejects.toThrow(ExpiredSubscription);
    });

    it("raises Unauthorized if the API returns a 401 Error, a 403 Error or 400 with specific message", async () => {
      stubRequest("post", expectedEndpoint).toReturn({ status: 401, body: "", headers: {} });
      await expect(subject()).rejects.toThrow(Unauthorized);

      stubRequest("post", expectedEndpoint).toReturn({ status: 403, body: "", headers: {} });
      await expect(subject()).rejects.toThrow(Unauthorized);

      stubRequest("post", expectedEndpoint).toReturn({
        status: [400, "UnauthorizedRegistration"],
        body: "",
        headers: {},
      });
      await expect(subject()).rejects.toThrow(Unauthorized);
    });

    it("raises PayloadTooLarge if the API returns a 413 Error", async () => {
      stubRequest("post", expectedEndpoint).toReturn({ status: 413, body: "", headers: {} });
      await expect(subject()).rejects.toThrow(PayloadTooLarge);
    });

    it("raises TooManyRequests if the API returns a 429 Error", async () => {
      stubRequest("post", expectedEndpoint).toReturn({ status: 429, body: "", headers: {} });
      await expect(subject()).rejects.toThrow(TooManyRequests);
    });

    it("raises PushServiceError if the API returns a 5xx Error", async () => {
      stubRequest("post", expectedEndpoint).toReturn({ status: 500, body: "", headers: {} });
      await expect(subject()).rejects.toThrow(PushServiceError);

      stubRequest("post", expectedEndpoint).toReturn({ status: 503, body: "", headers: {} });
      await expect(subject()).rejects.toThrow(PushServiceError);
    });

    it("raises ResponseError for unsuccessful status code by default", async () => {
      stubRequest("post", expectedEndpoint).toReturn({ status: 401, body: "", headers: {} });

      await expect(subject()).rejects.toThrow(ResponseError);
    });

    it("supplies the original status code on the ResponseError", async () => {
      stubRequest("post", expectedEndpoint).toReturn({ status: 401, body: "Oh snap", headers: {} });

      const result = subject();
      await expect(result).rejects.toThrow();
      const error = (await result.catch((e: unknown) => e)) as ResponseError;
      expect(error).toBeInstanceOf(ResponseError);
      expect(error.response.code).toBe("401");
      expect(new TextDecoder().decode(error.response.body as Uint8Array)).toBe("Oh snap");
    });

    it("sets the error message to be the host + stringified response", async () => {
      stubRequest("post", expectedEndpoint).toReturn({ status: 401, body: "Oh snap", headers: {} });

      const host = URI.parse(expectedEndpoint).host;

      const result = subject();
      await expect(result).rejects.toThrow();
      const error = (await result.catch((e: unknown) => e)) as ResponseError;
      expect(error.message).toBe(
        `host: ${host}, #<Net::HTTPUnauthorized 401  readbody=true>\nbody:\nOh snap`,
      );
    });

    it("raises exception on error by default", async () => {
      stubRequest("post", expectedEndpoint).toRaise(StandardError);

      await expect(subject()).rejects.toThrow(StandardError);
    });

    it("message is optional", async () => {
      delete expectedHeaders["Crypto-Key"];
      delete expectedHeaders["Content-Encoding"];
      delete expectedHeaders["Encryption"];

      stubRequest("post", expectedEndpoint)
        .with({ body: null, headers: expectedHeaders })
        .toReturn({ status: 201, body: "", headers: {} });

      await WebPush.payloadSend({ endpoint });

      expect(encrypt).not.toHaveBeenCalled();
    });

    it("vapid options are optional", async () => {
      delete expectedHeaders["Crypto-Key"];
      delete expectedHeaders["Authorization"];

      stubRequest("post", expectedEndpoint)
        .with({ body: expectedBody, headers: expectedHeaders })
        .toReturn({ status: 201, body: "", headers: {} });

      const result = await WebPush.payloadSend({
        message,
        endpoint,
        p256dh,
        auth,
      });

      expect(encrypt).toHaveBeenCalled();
      expect(result).toBeInstanceOf(Net.HTTPCreated);
      expect(result.code).toBe("201");
    });
  });

  describe("firefox endpoint", () => {
    const endpoint = "https://updates.push.services.mozilla.com/push/v1/subscription-id";
    const expectedEndpoint = endpoint;

    const message = JSON.stringify({ body: "body" });
    const p256dh =
      "BN4GvZtEZiZuqFxSKVZfSfluwKBD7UxHNBmWkfiZfCtgDE8Bwh-_MtLXbBxTBAWH9r7IPKL0lhdcaqtL1dfxU5E=";
    const auth = "Q2BoAjC09xH3ywDLNJr-dA==";
    const payload = new TextEncoder().encode("encrypted");
    const expectedBody = "encrypted";
    let expectedHeaders: Record<string, string>;

    const vapidHeader = `vapid t=jwt.encoded.payload,k=${vapidPublicKey().replaceAll("=", "")}`;

    let encrypt: MockInstance<typeof Encryption.encrypt>;

    beforeEach(() => {
      expectedHeaders = {
        Accept: "*/*",
        "Accept-Encoding": "gzip;q=1.0,deflate;q=0.6,identity;q=0.3",
        "Content-Encoding": "aes128gcm",
        "Content-Type": "application/octet-stream",
        Ttl: "2419200",
        Urgency: "normal",
        "User-Agent": "Ruby",
      };
      encrypt = vi.spyOn(Encryption, "encrypt").mockReturnValue(payload);
      vi.spyOn(JWT, "encode").mockReturnValue("jwt.encoded.payload");
    });

    const subject = (): ReturnType<typeof WebPush.payloadSend> =>
      WebPush.payloadSend({
        message,
        endpoint,
        p256dh,
        auth,
        vapid: vapidOptions(),
      });

    it("calls the relevant service with the correct headers", async () => {
      expectedHeaders["Authorization"] = vapidHeader;

      stubRequest("post", expectedEndpoint)
        .with({ body: expectedBody, headers: expectedHeaders })
        .toReturn({ status: 201, body: "", headers: {} });

      const result = await subject();

      expect(encrypt).toHaveBeenCalled();
      expect(result).toBeInstanceOf(Net.HTTPCreated);
      expect(result.code).toBe("201");
    });

    it("raises InvalidSubscription if the API returns a 404 Error", async () => {
      stubRequest("post", expectedEndpoint).toReturn({ status: 404, body: "", headers: {} });
      await expect(subject()).rejects.toThrow(InvalidSubscription);
    });

    it("raises ExpiredSubscription if the API returns a 410 Error", async () => {
      stubRequest("post", expectedEndpoint).toReturn({ status: 410, body: "", headers: {} });
      await expect(subject()).rejects.toThrow(ExpiredSubscription);
    });

    it("raises Unauthorized if the API returns a 401 Error, a 403 Error or 400 with specific message", async () => {
      stubRequest("post", expectedEndpoint).toReturn({ status: 401, body: "", headers: {} });
      await expect(subject()).rejects.toThrow(Unauthorized);

      stubRequest("post", expectedEndpoint).toReturn({ status: 403, body: "", headers: {} });
      await expect(subject()).rejects.toThrow(Unauthorized);

      stubRequest("post", expectedEndpoint).toReturn({
        status: [400, "UnauthorizedRegistration"],
        body: "",
        headers: {},
      });
      await expect(subject()).rejects.toThrow(Unauthorized);
    });

    it("raises PayloadTooLarge if the API returns a 413 Error", async () => {
      stubRequest("post", expectedEndpoint).toReturn({ status: 413, body: "", headers: {} });
      await expect(subject()).rejects.toThrow(PayloadTooLarge);
    });

    it("raises TooManyRequests if the API returns a 429 Error", async () => {
      stubRequest("post", expectedEndpoint).toReturn({ status: 429, body: "", headers: {} });
      await expect(subject()).rejects.toThrow(TooManyRequests);
    });

    it("raises PushServiceError if the API returns a 5xx Error", async () => {
      stubRequest("post", expectedEndpoint).toReturn({ status: 500, body: "", headers: {} });
      await expect(subject()).rejects.toThrow(PushServiceError);

      stubRequest("post", expectedEndpoint).toReturn({ status: 503, body: "", headers: {} });
      await expect(subject()).rejects.toThrow(PushServiceError);
    });

    it("raises ResponseError for unsuccessful status code by default", async () => {
      stubRequest("post", expectedEndpoint).toReturn({ status: 401, body: "", headers: {} });

      await expect(subject()).rejects.toThrow(ResponseError);
    });

    it("supplies the original status code on the ResponseError", async () => {
      stubRequest("post", expectedEndpoint).toReturn({ status: 401, body: "Oh snap", headers: {} });

      const result = subject();
      await expect(result).rejects.toThrow();
      const error = (await result.catch((e: unknown) => e)) as ResponseError;
      expect(error).toBeInstanceOf(ResponseError);
      expect(error.response.code).toBe("401");
      expect(new TextDecoder().decode(error.response.body as Uint8Array)).toBe("Oh snap");
    });

    it("sets the error message to be the host + stringified response", async () => {
      stubRequest("post", expectedEndpoint).toReturn({ status: 401, body: "Oh snap", headers: {} });

      const host = URI.parse(expectedEndpoint).host;

      const result = subject();
      await expect(result).rejects.toThrow();
      const error = (await result.catch((e: unknown) => e)) as ResponseError;
      expect(error.message).toBe(
        `host: ${host}, #<Net::HTTPUnauthorized 401  readbody=true>\nbody:\nOh snap`,
      );
    });

    it("raises exception on error by default", async () => {
      stubRequest("post", expectedEndpoint).toRaise(StandardError);

      await expect(subject()).rejects.toThrow(StandardError);
    });

    it("message is optional", async () => {
      delete expectedHeaders["Crypto-Key"];
      delete expectedHeaders["Content-Encoding"];
      delete expectedHeaders["Encryption"];

      stubRequest("post", expectedEndpoint)
        .with({ body: null, headers: expectedHeaders })
        .toReturn({ status: 201, body: "", headers: {} });

      await WebPush.payloadSend({ endpoint });

      expect(encrypt).not.toHaveBeenCalled();
    });

    it("vapid options are optional", async () => {
      delete expectedHeaders["Crypto-Key"];
      delete expectedHeaders["Authorization"];

      stubRequest("post", expectedEndpoint)
        .with({ body: expectedBody, headers: expectedHeaders })
        .toReturn({ status: 201, body: "", headers: {} });

      const result = await WebPush.payloadSend({
        message,
        endpoint,
        p256dh,
        auth,
      });

      expect(encrypt).toHaveBeenCalled();
      expect(result).toBeInstanceOf(Net.HTTPCreated);
      expect(result.code).toBe("201");
    });
  });

  describe("chrome endpoint: request headers without VAPID", () => {
    const endpoint = "https://fcm.googleapis.com/fcm/subscription-id";
    const expectedEndpoint = "https://fcm.googleapis.com/fcm/subscription-id";

    const message = JSON.stringify({ body: "body" });
    const p256dh =
      "BN4GvZtEZiZuqFxSKVZfSfluwKBD7UxHNBmWkfiZfCtgDE8Bwh-_MtLXbBxTBAWH9r7IPKL0lhdcaqtL1dfxU5E=";
    const auth = "Q2BoAjC09xH3ywDLNJr-dA==";
    const payload = new TextEncoder().encode("encrypted");
    const expectedBody = "encrypted";
    let expectedHeaders: Record<string, string>;

    let encrypt: MockInstance<typeof Encryption.encrypt>;

    beforeEach(() => {
      expectedHeaders = {
        Accept: "*/*",
        "Accept-Encoding": "gzip;q=1.0,deflate;q=0.6,identity;q=0.3",
        "Content-Encoding": "aes128gcm",
        "Content-Type": "application/octet-stream",
        Ttl: "2419200",
        Urgency: "normal",
        "User-Agent": "Ruby",
      };
      encrypt = vi.spyOn(Encryption, "encrypt").mockReturnValue(payload);
    });

    const subject = (): ReturnType<typeof WebPush.payloadSend> =>
      WebPush.payloadSend({ message, endpoint, p256dh, auth });

    it("calls the relevant service with the correct headers", async () => {
      stubRequest("post", expectedEndpoint)
        .with({ body: expectedBody, headers: expectedHeaders })
        .toReturn({ status: 201, body: "", headers: {} });

      const result = await subject();

      expect(encrypt).toHaveBeenCalled();
      expect(result).toBeInstanceOf(Net.HTTPCreated);
      expect(result.code).toBe("201");
    });

    it("raises InvalidSubscription if the API returns a 404 Error", async () => {
      stubRequest("post", expectedEndpoint).toReturn({ status: 404, body: "", headers: {} });
      await expect(subject()).rejects.toThrow(InvalidSubscription);
    });

    it("raises ExpiredSubscription if the API returns a 410 Error", async () => {
      stubRequest("post", expectedEndpoint).toReturn({ status: 410, body: "", headers: {} });
      await expect(subject()).rejects.toThrow(ExpiredSubscription);
    });

    it("raises Unauthorized if the API returns a 401 Error, a 403 Error or 400 with specific message", async () => {
      stubRequest("post", expectedEndpoint).toReturn({ status: 401, body: "", headers: {} });
      await expect(subject()).rejects.toThrow(Unauthorized);

      stubRequest("post", expectedEndpoint).toReturn({ status: 403, body: "", headers: {} });
      await expect(subject()).rejects.toThrow(Unauthorized);

      stubRequest("post", expectedEndpoint).toReturn({
        status: [400, "UnauthorizedRegistration"],
        body: "",
        headers: {},
      });
      await expect(subject()).rejects.toThrow(Unauthorized);
    });

    it("raises PayloadTooLarge if the API returns a 413 Error", async () => {
      stubRequest("post", expectedEndpoint).toReturn({ status: 413, body: "", headers: {} });
      await expect(subject()).rejects.toThrow(PayloadTooLarge);
    });

    it("raises TooManyRequests if the API returns a 429 Error", async () => {
      stubRequest("post", expectedEndpoint).toReturn({ status: 429, body: "", headers: {} });
      await expect(subject()).rejects.toThrow(TooManyRequests);
    });

    it("raises PushServiceError if the API returns a 5xx Error", async () => {
      stubRequest("post", expectedEndpoint).toReturn({ status: 500, body: "", headers: {} });
      await expect(subject()).rejects.toThrow(PushServiceError);

      stubRequest("post", expectedEndpoint).toReturn({ status: 503, body: "", headers: {} });
      await expect(subject()).rejects.toThrow(PushServiceError);
    });

    it("raises ResponseError for unsuccessful status code by default", async () => {
      stubRequest("post", expectedEndpoint).toReturn({ status: 401, body: "", headers: {} });

      await expect(subject()).rejects.toThrow(ResponseError);
    });

    it("supplies the original status code on the ResponseError", async () => {
      stubRequest("post", expectedEndpoint).toReturn({ status: 401, body: "Oh snap", headers: {} });

      const result = subject();
      await expect(result).rejects.toThrow();
      const error = (await result.catch((e: unknown) => e)) as ResponseError;
      expect(error).toBeInstanceOf(ResponseError);
      expect(error.response.code).toBe("401");
      expect(new TextDecoder().decode(error.response.body as Uint8Array)).toBe("Oh snap");
    });

    it("sets the error message to be the host + stringified response", async () => {
      stubRequest("post", expectedEndpoint).toReturn({ status: 401, body: "Oh snap", headers: {} });

      const host = URI.parse(expectedEndpoint).host;

      const result = subject();
      await expect(result).rejects.toThrow();
      const error = (await result.catch((e: unknown) => e)) as ResponseError;
      expect(error.message).toBe(
        `host: ${host}, #<Net::HTTPUnauthorized 401  readbody=true>\nbody:\nOh snap`,
      );
    });

    it("raises exception on error by default", async () => {
      stubRequest("post", expectedEndpoint).toRaise(StandardError);

      await expect(subject()).rejects.toThrow(StandardError);
    });

    it("message and encryption keys are optional", async () => {
      delete expectedHeaders["Content-Encoding"];

      stubRequest("post", expectedEndpoint)
        .with({ body: null, headers: expectedHeaders })
        .toReturn({ status: 201, body: "", headers: {} });

      await WebPush.payloadSend({ endpoint });

      expect(encrypt).not.toHaveBeenCalled();
    });
  });
});
