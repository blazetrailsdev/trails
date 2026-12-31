import { beforeEach, describe, expect, it } from "vitest";
import { Encoder, WebAuthn, type Encoding } from "../lib/index.js";
import { silenceWarnings } from "./spec-helper.js";

describe("WebAuthn", () => {
  it("has a version number", () => {
    expect(WebAuthn.VERSION).not.toBeNull();
  });

  describe("#credential_creation_options", () => {
    let credentialCreationOptions: ReturnType<typeof WebAuthn.credentialCreationOptions>;

    beforeEach(() => {
      credentialCreationOptions = silenceWarnings(() => WebAuthn.credentialCreationOptions());
    });

    it("has a 32 byte length challenge", () => {
      expect(credentialCreationOptions["challenge"].length).toBe(32);
    });

    it("has public key params", () => {
      const params = credentialCreationOptions["pubKeyCredParams"];

      const array = [
        { type: "public-key", alg: -7 },
        { type: "public-key", alg: -37 },
        { type: "public-key", alg: -257 },
      ];

      expect(params).toEqual(array);
    });

    it("has user info", () => {
      const userInfo = credentialCreationOptions["user"];
      expect(userInfo["name"]).toBe("web-user");
      expect(userInfo["displayName"]).toBe("web-user");
      expect(userInfo["id"]).toBe("1");
    });

    describe("Relying Party info", () => {
      it("has relying party name default", () => {
        expect(credentialCreationOptions["rp"]["name"]).toBe("web-server");
      });

      describe("when configured", () => {
        beforeEach(() => {
          WebAuthn.configuration().rpName = "Example Inc.";
        });

        it("has the configured values", () => {
          const creationOptions = silenceWarnings(() => WebAuthn.credentialCreationOptions());

          expect(creationOptions["rp"]["name"]).toBe("Example Inc.");
        });
      });
    });
  });

  describe("#credential_request_options", () => {
    const credentialRequestOptions = () =>
      silenceWarnings(() => WebAuthn.credentialRequestOptions());

    it("has a 32 byte length challenge", () => {
      expect(credentialRequestOptions()["challenge"].length).toBe(32);
    });

    it("has allowCredentials param with an empty array", () => {
      expect(credentialRequestOptions()["allowCredentials"]).toEqual([]);
    });
  });

  describe("#generate_user_id", () => {
    const setup = (encoding: Encoding) => {
      WebAuthn.configuration().encoding = encoding;
      return { userId: WebAuthn.generateUserId(), encoder: new Encoder(encoding) };
    };

    describe("when encoding is base64url", () => {
      it("is encoded", () => {
        const { userId } = setup("base64url");
        expect(typeof userId).toBe("string");
        expect(ArrayBuffer.isView(userId)).not.toBe(true);
      });

      it("is 64 bytes long", () => {
        const { userId, encoder } = setup("base64url");
        expect(encoder.decode(userId).length).toBe(64);
      });
    });

    describe("when encoding is base64", () => {
      it("is encoded", () => {
        const { userId } = setup("base64");
        expect(typeof userId).toBe("string");
        expect(ArrayBuffer.isView(userId)).not.toBe(true);
      });

      it("is 64 bytes long", () => {
        const { userId, encoder } = setup("base64");
        expect(encoder.decode(userId).length).toBe(64);
      });
    });

    describe("when not encoding", () => {
      it("is not encoded", () => {
        const { userId } = setup(false);
        expect(typeof userId).toBe("object");
        expect(ArrayBuffer.isView(userId)).toBe(true);
      });

      it("is 64 bytes long", () => {
        const { userId } = setup(false);
        expect(userId.length).toBe(64);
      });
    });
  });
});
