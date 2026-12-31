import { beforeEach, describe, expect, it } from "vitest";
import { configuration, CredentialCreationOptions } from "../lib/index.js";
import "./spec-helper.js";

describe("WebAuthn::CredentialCreationOptions", () => {
  const creationOptions = () =>
    new CredentialCreationOptions({
      userId: "1",
      userName: "User",
      userDisplayName: "User Display",
    });

  it("has a challenge", () => {
    expect(typeof creationOptions().challenge()).toBe("object");
    expect(ArrayBuffer.isView(creationOptions().challenge())).toBe(true);
    expect(creationOptions().challenge().length).toBe(32);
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
    it("has relying party name default", () => {
      expect(creationOptions().rp().name).toBe("web-server");
    });

    describe("when configured", () => {
      beforeEach(() => {
        configuration().rpName = "Example Inc.";
      });

      it("has the configured values", () => {
        expect(creationOptions().rp().name).toBe("Example Inc.");
      });
    });
  });

  it("has user info", () => {
    expect(creationOptions().user().id).toBe("1");
    expect(creationOptions().user().name).toBe("User");
    expect(creationOptions().user().displayName).toBe("User Display");
  });

  describe("client timeout", () => {
    it("has a default client timeout", () => {
      expect(creationOptions().timeout()).toBe(300000);
    });

    describe("when client timeout is configured", () => {
      beforeEach(() => {
        configuration().credentialOptionsTimeout = 60000;
      });

      it("updates the client timeout", () => {
        expect(creationOptions().timeout()).toBe(60000);
      });
    });
  });
});
