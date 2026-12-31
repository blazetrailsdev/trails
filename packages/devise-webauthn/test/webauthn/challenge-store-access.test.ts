import { afterEach, describe, expect, it } from "vitest";
import { NameError } from "@blazetrails/ruby-compat/name-error";
import { include } from "@blazetrails/ruby-compat/include";
import { Devise, type ChallengeStore } from "../../lib/webauthn.js";
import { MemoryChallengeStore } from "../support/memory-challenge-store.js";

describe("Devise::Webauthn::ChallengeStoreAccess", () => {
  interface Host {
    challengeStore(): ChallengeStore;
  }

  class Host {
    static {
      include(this, Devise.Webauthn.ChallengeStoreAccess!);
    }

    constructor(readonly request: object) {}
  }

  const host = new Host({ session: {} });
  const originalStore = Devise.Webauthn.challengeStore;

  afterEach(() => {
    Devise.Webauthn.challengeStore = originalStore;
  });

  it("uses the session store by default", () => {
    expect(host.challengeStore()).toBeInstanceOf(Devise.Webauthn.ChallengeStores.Session);
  });

  it("resolves a symbol to the matching store", () => {
    Devise.Webauthn.challengeStore = "session";

    expect(host.challengeStore()).toBeInstanceOf(Devise.Webauthn.ChallengeStores.Session);
  });

  it("uses a store class as given", () => {
    Devise.Webauthn.challengeStore = MemoryChallengeStore;

    expect(host.challengeStore()).toBeInstanceOf(MemoryChallengeStore);
  });

  it("raises on an unknown symbol", () => {
    Devise.Webauthn.challengeStore = "unknown";

    expect(() => host.challengeStore()).toThrow(NameError);
  });
});
