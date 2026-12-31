import type {} from "@blazetrails/vitest-matchers";
import { beforeEach, describe, expect, it } from "vitest";
import { configuration, PublicKeyCredential } from "../../lib/index.js";
import "../spec-helper.js";

const { RequestOptions } = PublicKeyCredential;

describe("WebAuthn::PublicKeyCredential::RequestOptions", () => {
  const requestOptions = () => new RequestOptions();

  it("has a challenge", () => {
    expect(typeof requestOptions().challenge()).toBe("string");
    expect(requestOptions().challenge()).toEqual(expect.stringMatching(/^[A-Za-z0-9_-]+$/));
    expect(requestOptions().challenge().length).toBeGreaterThanOrEqual(32);
  });

  it("has allowCredentials param with an empty array", () => {
    expect(requestOptions().allowCredentials()).toEqual([]);
  });

  describe("client timeout", () => {
    it("has a default client timeout", () => {
      expect(requestOptions().timeout).toBe(300000);
    });

    describe("when client timeout is configured", () => {
      beforeEach(() => {
        configuration().credentialOptionsTimeout = 60000;
      });

      it("updates the client timeout", () => {
        expect(requestOptions().timeout).toBe(60000);
      });
    });
  });

  describe("Relying Party info", () => {
    it("has relying party name default to nothing", () => {
      expect(requestOptions().rpId).toBe(null);
    });

    describe("when configured", () => {
      beforeEach(() => {
        configuration().rpId = "example.com";
      });

      it("has the configured values", () => {
        expect(requestOptions().rpId).toBe("example.com");
      });
    });
  });

  it("has everything", () => {
    const allowCredential = { type: "public-key", id: "credential-id", transports: ["usb", "nfc"] };
    const options = new RequestOptions({
      rpId: "rp-id",
      timeout: 10_000,
      allowCredentials: [allowCredential],
      userVerification: "required",
      hints: ["client-device"],
      extensions: { whatever: "whatever" },
    });

    const hash = options.asJson();

    expect(hash["rpId"]).toBe("rp-id");
    expect(hash["timeout"]).toBe(10_000);
    expect(hash["allowCredentials"]).toEqual([allowCredential]);
    expect(hash["userVerification"]).toBe("required");
    expect(hash["hints"]).toEqual(["client-device"]);
    expect(hash["extensions"]).toEqual({ whatever: "whatever" });
    expect(hash["challenge"]).toBeTruthy();
  });

  it("has minimum required", () => {
    const options = new RequestOptions();

    const hash = options.asJson();

    expect(hash["timeout"]).toBe(300_000);
    expect(hash["allowCredentials"]).toEqual([]);
    expect(hash["extensions"]).toEqual({});
    expect(hash["challenge"]).toBeTruthy();
    expect(hash).not.toHaveKey("userVerification");
    expect(hash).not.toHaveKey("rpId");
    expect(hash).not.toHaveKey("hints");
  });

  it("accepts shorthand for allow_credentials", () => {
    const options = new RequestOptions({ allow: "id" });

    expect(options.allow).toBe("id");
    expect(options.allowCredentials()).toEqual([{ type: "public-key", id: "id" }]);
    expect(options.asJson()["allowCredentials"]).toEqual([{ type: "public-key", id: "id" }]);
  });

  describe("when legacy_u2f_appid", () => {
    describe("is set in the configuration", () => {
      beforeEach(() => {
        configuration().legacyU2fAppid = "https://u2f-login.example.com";
      });

      describe("and appid extension is not requested in the options", () => {
        it("automatically adds it with the value in the configuration", () => {
          expect(requestOptions().extensions).not.toBeEmpty();
          expect(requestOptions().extensions["appid"]).toBe("https://u2f-login.example.com");
        });
      });

      describe("and appid extension is requested in the options", () => {
        const requestOptions = () =>
          new RequestOptions({ extensions: { appid: "https://another-login.example.com" } });

        it("leaves the value that was originally requested", () => {
          expect(requestOptions().extensions).not.toBeEmpty();
          expect(requestOptions().extensions["appid"]).toBe("https://another-login.example.com");
        });
      });
    });

    describe("is not set in the configuration", () => {
      describe("and appid extension is not requested in the options", () => {
        it("does not adds it automatically", () => {
          expect(requestOptions().extensions).toBeEmpty();
        });
      });

      describe("and appid extension is requested in the options", () => {
        const requestOptions = () =>
          new RequestOptions({ extensions: { appid: "https://another-login.example.com" } });

        it("leaves the value that was originally requested", () => {
          expect(requestOptions().extensions).not.toBeEmpty();
          expect(requestOptions().extensions["appid"]).toBe("https://another-login.example.com");
        });
      });
    });
  });
});
