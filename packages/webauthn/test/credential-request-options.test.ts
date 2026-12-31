import { beforeEach, describe, expect, it } from "vitest";
import { configuration, CredentialRequestOptions } from "../lib/index.js";
import "./spec-helper.js";

describe("WebAuthn::CredentialRequestOptions", () => {
  const requestOptions = () => new CredentialRequestOptions();

  it("has a challenge", () => {
    expect(typeof requestOptions().challenge()).toBe("object");
    expect(ArrayBuffer.isView(requestOptions().challenge())).toBe(true);
    expect(requestOptions().challenge().length).toBe(32);
  });

  it("has allowCredentials param with an empty array", () => {
    expect(requestOptions().allowCredentials).toEqual([]);
  });

  describe("client timeout", () => {
    it("has a default client timeout", () => {
      expect(requestOptions().timeout()).toBe(300000);
    });

    describe("when client timeout is configured", () => {
      beforeEach(() => {
        configuration().credentialOptionsTimeout = 60000;
      });

      it("updates the client timeout", () => {
        expect(requestOptions().timeout()).toBe(60000);
      });
    });
  });
});
