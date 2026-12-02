import type {} from "@blazetrails/vitest-matchers";
import { JWT } from "@blazetrails/jwt";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Encryption } from "../../lib/encryption.js";
import { Request, type RequestOptions } from "../../lib/request.js";
import { VapidKey } from "../../lib/vapid-key.js";
import { vapidOptions, vapidPrivateKey, vapidPublicKey } from "../support/spec-helper.js";

function endpoint(): string {
  return "https://fcm.googleapis.com/gcm/send/subscription-id";
}

function buildRequest(
  options: RequestOptions & { message?: string; vapid?: Record<string, unknown> } = {},
): Request {
  const subscription = {
    endpoint: endpoint(),
    keys: {
      p256dh: "p256dh",
      auth: "auth",
    },
  };
  return new Request({ message: "", subscription, vapid: vapidOptions(), ...options });
}

const encrypted = new TextEncoder().encode("encrypted");

describe("WebPush::Request", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe("#headers", () => {
    it('is expected to eq "application/octet-stream"', () => {
      expect(buildRequest().headers()["Content-Type"]).toBe("application/octet-stream");
    });

    it('is expected to eq "2419200"', () => {
      expect(buildRequest().headers()["Ttl"]).toBe("2419200");
    });

    it('is expected to eq "normal"', () => {
      expect(buildRequest().headers()["Urgency"]).toBe("normal");
    });

    describe("from :message", () => {
      it("inserts encryption headers for valid payload", () => {
        vi.spyOn(Encryption, "encrypt").mockReturnValue(encrypted);
        const request = buildRequest({ message: "Hello" });

        expect(request.headers()["Content-Encoding"]).toBe("aes128gcm");
        expect(request.headers()["Content-Length"]).toBe("9");
      });
    });

    describe("from :ttl", () => {
      it("can override Ttl with :ttl option with string", () => {
        const request = buildRequest({ ttl: "300" });

        expect(request.headers()["Ttl"]).toBe("300");
      });

      it("can override Ttl with :ttl option with fixnum", () => {
        const request = buildRequest({ ttl: 60 * 5 });

        expect(request.headers()["Ttl"]).toBe("300");
      });
    });

    describe("from :urgency", () => {
      it("can override Urgency with :urgency option", () => {
        const request = buildRequest({ urgency: "high" });

        expect(request.headers()["Urgency"]).toBe("high");
      });
    });
  });

  describe("#build_vapid_header", () => {
    it("returns the VAPID header", () => {
      const time = 1_476_150_897;
      const jwtPayload = {
        aud: "https://fcm.googleapis.com",
        exp: time + 12 * 60 * 60,
        sub: "mailto:sender@example.com",
      };
      const jwtHeaderFields = { typ: "JWT", alg: "ES256" };

      const vapidKey = VapidKey.fromKeys(vapidPublicKey(), vapidPrivateKey());
      const now = vi.spyOn(Date, "now").mockReturnValue(time * 1000);
      const fromKeys = vi.spyOn(VapidKey, "fromKeys").mockReturnValue(vapidKey);
      const encode = vi.spyOn(JWT, "encode").mockReturnValue("jwt.encoded.payload");

      const request = buildRequest();
      const header = request.buildVapidHeader();

      expect(now).toHaveBeenCalled();
      expect(fromKeys).toHaveBeenCalledWith(vapidPublicKey(), vapidPrivateKey());
      expect(encode).toHaveBeenCalledWith(jwtPayload, vapidKey.curve, "ES256", jwtHeaderFields);
      expect(header).toBe(`vapid t=jwt.encoded.payload,k=${vapidPublicKey().replaceAll("=", "")}`);
    });

    it("supports PEM format", () => {
      const pem = new VapidKey().toPem();
      const fromPem = vi.spyOn(VapidKey, "fromPem");
      const request = buildRequest({ vapid: { subject: "mailto:sender@example.com", pem } });
      request.buildVapidHeader();
      expect(fromPem).toHaveBeenCalledWith(pem);
    });
  });

  describe("#body", () => {
    it("is set to the payload if a message is provided", () => {
      vi.spyOn(Encryption, "encrypt").mockReturnValue(encrypted);

      const request = buildRequest({ message: "Hello" });

      expect(request.body()).toEqual(encrypted);
    });

    it("is empty string when no message is provided", () => {
      const request = buildRequest();

      expect(request.body()).toBe("");
    });
  });

  describe("#proxy_options", () => {
    it("returns an array of proxy options", () => {
      const request = buildRequest({ proxy: "http://user:password@proxy_addr:8080" });

      expect(request.proxyOptions()).toEqual(["proxy_addr", 8080, "user", "password"]);
    });

    it("returns empty array", () => {
      const request = buildRequest();

      expect(request.proxyOptions()).toBeEmpty();
    });
  });
});
