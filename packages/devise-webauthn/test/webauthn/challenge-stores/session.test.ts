import { beforeEach, describe, expect, it } from "vitest";
import { KeyError } from "@blazetrails/ruby-compat/key-error";
import { Devise, type ChallengePurpose, type ChallengeStore } from "../../../lib/webauthn.js";

const Session = Devise.Webauthn.ChallengeStores.Session!;

describe("Devise::Webauthn::ChallengeStores::Session", () => {
  let session: Map<string, unknown>;
  let store: ChallengeStore;

  beforeEach(() => {
    session = new Map();
    const hash = {
      get: (key: string) => session.get(key) ?? null,
      set: (key: string, value: unknown) => void session.set(key, value),
      delete: (key: string) => {
        const value = session.get(key) ?? null;
        session.delete(key);
        return value;
      },
    };
    store = new Session({ session: hash } as unknown as ConstructorParameters<typeof Session>[0]);
  });

  it("keeps each purpose under its own session key", async () => {
    await store.write("passkeyAuthentication", "passkey-challenge");
    await store.write("twoFactorAuthentication", "2fa-challenge");
    await store.write("passkeyRegistration", "passkey-registration-challenge");
    await store.write("securityKeyRegistration", "security-key-registration-challenge");

    expect(Object.fromEntries(session)).toEqual({
      authentication_challenge: "passkey-challenge",
      two_factor_authentication_challenge: "2fa-challenge",
      passkey_registration_challenge: "passkey-registration-challenge",
      security_key_registration_challenge: "security-key-registration-challenge",
    });
  });

  it("reports a challenge as pending until it is consumed", async () => {
    await store.write("passkeyAuthentication", "challenge");

    expect(await store.isPending("passkeyAuthentication")).toBe(true);
    expect(await store.consume("passkeyAuthentication")).toBe("challenge");
    expect(await store.isPending("passkeyAuthentication")).toBe(false);
  });

  it("returns nil when consuming a challenge that was never written", async () => {
    expect(await store.consume("passkeyRegistration")).toBeNull();
  });

  it("raises on an unknown purpose", async () => {
    await expect(store.write("unknown" as ChallengePurpose, "challenge")).rejects.toThrow(KeyError);
  });
});
