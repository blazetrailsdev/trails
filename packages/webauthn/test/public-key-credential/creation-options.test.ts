import type {} from "@blazetrails/vitest-matchers";
import { beforeEach, describe, expect, it } from "vitest";
import { configuration, generateUserId, PublicKeyCredential } from "../../lib/index.js";
import "../spec-helper.js";

const { CreationOptions } = PublicKeyCredential;

describe("WebAuthn::PublicKeyCredential::CreationOptions", () => {
  const userId = generateUserId();
  const creationOptions = () =>
    new CreationOptions({ user: { id: userId, name: "User", displayName: "User Display" } });

  it("has a challenge", () => {
    expect(typeof creationOptions().challenge()).toBe("string");
    expect(creationOptions().challenge()).toEqual(expect.stringMatching(/^[A-Za-z0-9_-]+$/));
    expect(creationOptions().challenge().length).toBeGreaterThanOrEqual(32);
  });

  describe("public key params", () => {
    it("has default public key params", () => {
      const params = creationOptions().pubKeyCredParams();

      const array = [
        { type: "public-key", alg: -7 },
        { type: "public-key", alg: -37 },
        { type: "public-key", alg: -257 },
      ];

      expect(params).toEqual(array);
    });

    describe("when extra alg added", () => {
      beforeEach(() => {
        configuration().algorithms.push("RS1");
      });

      it("is added to public key params", () => {
        const params = creationOptions().pubKeyCredParams();

        const array = [
          { type: "public-key", alg: -7 },
          { type: "public-key", alg: -37 },
          { type: "public-key", alg: -257 },
          { type: "public-key", alg: -65535 },
        ];

        expect(params).toEqual(array);
      });
    });
  });

  describe("Relying Party info", () => {
    it("has relying party name default to nothing", () => {
      expect(creationOptions().rp.name).toBe(null);
    });

    describe("when configured", () => {
      beforeEach(() => {
        configuration().rpName = "Example Inc.";
        configuration().rpId = "example.com";
      });

      it("has the configured values", () => {
        expect(creationOptions().rp.name).toBe("Example Inc.");
        expect(creationOptions().rp.id).toBe("example.com");
      });
    });
  });

  it("has user info", () => {
    expect(creationOptions().user.id).toBe(userId);
    expect(creationOptions().user.name).toBe("User");
    expect(creationOptions().user.displayName).toBe("User Display");
  });

  describe("client timeout", () => {
    it("has a default client timeout", () => {
      expect(creationOptions().timeout).toBe(300000);
    });

    describe("when client timeout is configured", () => {
      beforeEach(() => {
        configuration().credentialOptionsTimeout = 60000;
      });

      it("updates the client timeout", () => {
        expect(creationOptions().timeout).toBe(60000);
      });
    });
  });

  it("has everything", () => {
    const excludeCredential = {
      type: "public-key",
      id: "credential-id",
      transports: ["usb", "nfc"],
    };
    const options = new CreationOptions({
      rp: { id: "rp-id", name: "rp-name" },
      user: { id: "user-id", name: "user-name", displayName: "user-display-name" },
      pubKeyCredParams: [{ type: "public-key", alg: -7 }],
      timeout: 10_000,
      excludeCredentials: [excludeCredential],
      authenticatorSelection: {
        authenticator_attachment: "cross-platform",
        residentKey: "required",
        userVerification: "required",
      },
      attestation: "direct",
      attestationFormats: ["packed", "tpm"],
      hints: ["security-key", "hybrid"],
      extensions: { whatever: "whatever" },
    });

    const hash = options.asJson();

    expect(hash["rp"]).toEqual({ id: "rp-id", name: "rp-name" });
    expect(hash["user"]).toEqual({
      id: "user-id",
      name: "user-name",
      displayName: "user-display-name",
    });
    expect(hash["pubKeyCredParams"]).toEqual([{ type: "public-key", alg: -7 }]);
    expect(hash["timeout"]).toBe(10_000);
    expect(hash["excludeCredentials"]).toEqual([excludeCredential]);
    expect(hash["authenticatorSelection"]).toEqual({
      authenticatorAttachment: "cross-platform",
      residentKey: "required",
      userVerification: "required",
    });
    expect(hash["attestation"]).toBe("direct");
    expect(hash["attestationFormats"]).toEqual(["packed", "tpm"]);
    expect(hash["hints"]).toEqual(["security-key", "hybrid"]);
    expect(hash["extensions"]).toEqual({ whatever: "whatever" });
    expect(hash["challenge"]).toBeTruthy();
  });

  it("has minimum required", () => {
    const options = new CreationOptions({ user: { id: "user-id", name: "user-name" } });

    const hash = options.asJson();

    expect(hash["rp"]).toEqual({});
    expect(hash["user"]).toEqual({ id: "user-id", name: "user-name", displayName: "user-name" });
    expect(hash["pubKeyCredParams"]).toEqual([
      { type: "public-key", alg: -7 },
      { type: "public-key", alg: -37 },
      { type: "public-key", alg: -257 },
    ]);
    expect(hash["timeout"]).toBe(300_000);
    expect(hash["challenge"]).toBeTruthy();
    expect(hash["extensions"]).toEqual({});
    expect(hash).not.toHaveKey("excludeCredentials");
    expect(hash).not.toHaveKey("authenticatorSelection");
    expect(hash).not.toHaveKey("attestation");
    expect(hash).not.toHaveKey("attestationFormats");
    expect(hash).not.toHaveKey("hints");
  });

  it("accepts shorthand for exclude_credentials", () => {
    const options = new CreationOptions({ user: { id: "id", name: "name" }, exclude: "id" });

    expect(options.exclude).toBe("id");
    expect(options.excludeCredentials()).toEqual([{ type: "public-key", id: "id" }]);
    expect(options.asJson()["excludeCredentials"]).toEqual([{ type: "public-key", id: "id" }]);
  });

  it("accepts alg name for pub_key_cred_params", () => {
    const options = new CreationOptions({ user: { id: "id", name: "name" }, algs: "RS256" });

    expect(options.algs).toBe("RS256");
    expect(options.pubKeyCredParams()).toEqual([{ type: "public-key", alg: -257 }]);
    expect(options.asJson()["pubKeyCredParams"]).toEqual([{ type: "public-key", alg: -257 }]);
  });

  it("accepts alg id for pub_key_cred_params", () => {
    const options = new CreationOptions({ user: { id: "id", name: "name" }, algs: -257 });

    expect(options.algs).toBe(-257);
    expect(options.pubKeyCredParams()).toEqual([{ type: "public-key", alg: -257 }]);
    expect(options.asJson()["pubKeyCredParams"]).toEqual([{ type: "public-key", alg: -257 }]);
  });
});
