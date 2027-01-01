import type { ActionDispatch } from "@blazetrails/actionpack";
import { camelize } from "@blazetrails/activesupport";
import { classModule, constSet } from "@blazetrails/ruby-compat/include";
import { constGet } from "@blazetrails/ruby-compat/variable";
import { Devise, type ChallengeStore, type ChallengeStoreClass } from "../namespaces.js";

export class ChallengeStoreAccess {
  /** @noRailsEquivalent PERMANENT */
  static readonly [classModule] = true;

  /** @internal */
  challengeStore(this: { request: object }): ChallengeStore {
    let store = Devise.Webauthn.challengeStore;
    if (typeof store === "string")
      store = constGet(Devise.Webauthn.ChallengeStores, camelize(store)) as ChallengeStoreClass;
    return new store(this.request as InstanceType<typeof ActionDispatch.Request>);
  }
}

constSet(Devise.Webauthn, "ChallengeStoreAccess", ChallengeStoreAccess);
