import { beforeEach, describe, expect, it } from "vitest";
import { FakeClient } from "../lib/fake-client.js";
import { configuration, Credential, type Encoding } from "../lib/index.js";
import { fakeOrigin } from "./spec-helper.js";

describe("Credential", () => {
  const origin = fakeOrigin();

  beforeEach(() => {
    configuration().allowedOrigins = [origin];
  });

  describe(".from_create", () => {
    const setup = (encoding: Encoding) => {
      configuration().encoding = encoding;
      const challenge = Credential.optionsForCreate({
        user: { id: "1", name: "User" },
      }).challenge();
      return { client: new FakeClient(origin), challenge };
    };

    describe("when encoding is base64url", () => {
      it("works", () => {
        const { client, challenge } = setup("base64url");
        const credential = Credential.fromCreate(client.create({ challenge }));

        expect(credential.verify(challenge)).toBeTruthy();

        expect(credential.id).not.toHaveLength(0);
        expect(credential.publicKey()).not.toHaveLength(0);
        expect(typeof credential.publicKey()).toBe("string");
        expect(ArrayBuffer.isView(credential.publicKey())).not.toBe(true);
        expect(credential.signCount()).toBe(0);
      });
    });

    describe("when encoding is base64", () => {
      it("works", () => {
        const { client, challenge } = setup("base64");
        const credential = Credential.fromCreate(client.create({ challenge }));

        expect(credential.verify(challenge)).toBeTruthy();

        expect(credential.id).not.toHaveLength(0);
        expect(credential.publicKey()).not.toHaveLength(0);
        expect(typeof credential.publicKey()).toBe("string");
        expect(ArrayBuffer.isView(credential.publicKey())).not.toBe(true);
        expect(credential.signCount()).toBe(0);
      });
    });

    describe("when not encoding", () => {
      it("works", () => {
        const { client, challenge } = setup(false);
        const credential = Credential.fromCreate(client.create({ challenge }));

        expect(credential.verify(challenge)).toBeTruthy();

        expect(credential.id).not.toHaveLength(0);
        expect(credential.publicKey()).not.toHaveLength(0);
        expect(typeof credential.publicKey()).toBe("object");
        expect(ArrayBuffer.isView(credential.publicKey())).toBe(true);
        expect(credential.signCount()).toBe(0);
      });
    });
  });

  describe(".from_get", () => {
    const setup = (encoding: Encoding) => {
      configuration().encoding = encoding;
      const client = new FakeClient(origin);
      const credentialFromCreate = Credential.fromCreate(client.create());
      return {
        client,
        challenge: Credential.optionsForGet().challenge(),
        publicKey: credentialFromCreate.publicKey()!,
        signCount: credentialFromCreate.signCount(),
      };
    };

    describe("when encoding is base64url", () => {
      it("works", () => {
        const { client, challenge, publicKey, signCount } = setup("base64url");
        const credential = Credential.fromGet(client.get({ challenge }));

        expect(credential.verify(challenge, { publicKey, signCount })).toBeTruthy();

        expect(credential.id).not.toHaveLength(0);
        expect(credential.userHandle()).toBeNull();
        expect(credential.signCount()).toBe(1);
      });
    });

    describe("when encoding is base64", () => {
      it("works", () => {
        const { client, challenge, publicKey, signCount } = setup("base64");
        const credential = Credential.fromGet(client.get({ challenge }));

        expect(credential.verify(challenge, { publicKey, signCount })).toBeTruthy();

        expect(credential.id).not.toHaveLength(0);
        expect(credential.userHandle()).toBeNull();
        expect(credential.signCount()).toBe(1);
      });
    });

    describe("when not encoding", () => {
      it("works", () => {
        const { client, challenge, publicKey, signCount } = setup(false);
        const credential = Credential.fromGet(client.get({ challenge }));

        expect(credential.verify(challenge, { publicKey, signCount })).toBeTruthy();

        expect(credential.id).not.toHaveLength(0);
        expect(credential.userHandle()).toBeNull();
        expect(credential.signCount()).toBe(1);
      });
    });
  });
});
