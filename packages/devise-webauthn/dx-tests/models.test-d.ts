import { Base } from "@blazetrails/activerecord";
import type { Devise } from "@blazetrails/devise";
import { Devise as Webauthn, type ChallengeStoreClass } from "@blazetrails/devise-webauthn";
import type { WebauthnCredentialRecord } from "@blazetrails/devise-webauthn";
import { describe, expectTypeOf, it } from "vitest";

interface User
  extends
    Devise.Models.DatabaseAuthenticatable,
    Devise.Models.PasskeyAuthenticatable,
    Devise.Models.WebauthnTwoFactorAuthenticatable {}

class User extends Base {
  static {
    this.devise(
      "databaseAuthenticatable",
      "passkeyAuthenticatable",
      "webauthnTwoFactorAuthenticatable",
    );
  }
}

describe("a model with both modules", () => {
  it("reads its credentials and asks a promise whether it has a second factor", () => {
    type Found = Awaited<ReturnType<User["passkeys"]["findBy"]>>;
    expectTypeOf<Found>().toEqualTypeOf<WebauthnCredentialRecord | null>();
    expectTypeOf<User["isSecondFactorEnabled"]>().returns.toEqualTypeOf<Promise<boolean>>();
    expectTypeOf<WebauthnCredentialRecord["sign_count"]>().toEqualTypeOf<number>();
  });
});

describe("Devise.Webauthn", () => {
  it("takes a challenge store by name or as a class", () => {
    expectTypeOf(Webauthn.Webauthn.challengeStore).toEqualTypeOf<string | ChallengeStoreClass>();
    class Store {
      write(): void {}
    }
    // @ts-expect-error a store also needs isPending and consume
    Webauthn.Webauthn.challengeStore = Store;
  });
});
