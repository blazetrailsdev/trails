import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { seconds } from "@blazetrails/activesupport";
import { MemoryStore } from "@blazetrails/activesupport/cache/memory-store";
import { travelBack, travelTo } from "@blazetrails/activesupport/testing/time-helpers";
import { Digest } from "@blazetrails/ruby-compat/digest";
import { WebAuthn } from "@blazetrails/webauthn";
import { FakeClient } from "@blazetrails/webauthn/fake-client.js";
import "../../spec-helper.js";
import { Devise, type ChallengeStore } from "../../../lib/webauthn.js";

const Cache = Devise.Webauthn.ChallengeStores.Cache!;

describe("Devise::Webauthn::ChallengeStores::Cache", () => {
  const originalCache = Cache.cache;
  let store: ChallengeStore;
  let challenge: string;

  const storeFor = (credential: string): ChallengeStore =>
    new Cache({ params: { publicKeyCredential: credential } });

  beforeEach(() => {
    Cache.cache = new MemoryStore();
    const client = new FakeClient([...WebAuthn.configuration().allowedOrigins!][0]);
    challenge = WebAuthn.Credential.optionsForGet().challenge();
    client.create({ challenge: WebAuthn.Credential.optionsForGet().challenge() });
    store = storeFor(JSON.stringify(client.get({ challenge })));
  });

  afterEach(() => {
    vi.restoreAllMocks();
    travelBack();
    Cache.cache = originalCache;
  });

  it("finds the challenge through the credential's client data and consumes it once", async () => {
    await store.write("passkeyAuthentication", challenge);

    expect(await store.isPending("passkeyAuthentication")).toBe(true);
    expect(await store.consume("passkeyAuthentication")).toBe(challenge);
    expect(await store.isPending("passkeyAuthentication")).toBe(false);
    expect(await store.consume("passkeyAuthentication")).toBeNull();
  });

  it("keys the cache entry by a digest of the challenge", async () => {
    const write = vi.spyOn(Cache.cache!, "write");

    await store.write("passkeyAuthentication", challenge);

    expect(write).toHaveBeenCalledWith(
      `devise_webauthn:challenge:passkeyAuthentication:${Digest.SHA256.hexdigest(challenge)}`,
      true,
      { expiresIn: Cache.expiresIn },
    );
  });

  it("keeps challenges for different purposes apart", async () => {
    await store.write("twoFactorAuthentication", challenge);

    expect(await store.isPending("passkeyAuthentication")).toBe(false);
  });

  it("expires challenges", async () => {
    await store.write("passkeyAuthentication", challenge);

    travelTo(Cache.expiresIn.fromNow().plus(seconds(1)));
    expect(await store.isPending("passkeyAuthentication")).toBe(false);
    expect(await store.consume("passkeyAuthentication")).toBeNull();
  });

  describe("when credential is malformed", () => {
    it("ignores it", async () => {
      expect(await storeFor("{}").isPending("passkeyAuthentication")).toBe(false);
    });
  });

  describe("when the client data has no challenge", () => {
    it("ignores it", async () => {
      const clientDataJSON = WebAuthn.configuration().encoder.encode("{}");
      const credential = JSON.stringify({ response: { clientDataJSON } });

      expect(await storeFor(credential).isPending("passkeyAuthentication")).toBe(false);
    });
  });
});
