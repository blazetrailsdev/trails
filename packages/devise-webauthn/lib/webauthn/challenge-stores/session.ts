import type { ActionDispatch } from "@blazetrails/actionpack";
import { isPresent } from "@blazetrails/activesupport";
import { fetch } from "@blazetrails/ruby-compat/hash";
import { constSet } from "@blazetrails/ruby-compat/include";
import { Devise, type ChallengePurpose, type ChallengeStore } from "../../namespaces.js";

type Request = InstanceType<typeof ActionDispatch.Request>;

const KEYS: Readonly<Record<string, string>> = Object.freeze({
  passkeyAuthentication: "authentication_challenge",
  twoFactorAuthentication: "two_factor_authentication_challenge",
  passkeyRegistration: "passkey_registration_challenge",
  securityKeyRegistration: "security_key_registration_challenge",
});

export class Session implements ChallengeStore {
  static readonly KEYS = KEYS;

  /** @internal */
  private readonly _session: Request["session"];

  constructor(request: Pick<Request, "session">) {
    this._session = request.session;
  }

  async write(purpose: ChallengePurpose, challenge: string): Promise<void> {
    await this._session.set(fetch(KEYS, purpose), challenge);
  }

  async isPending(purpose: ChallengePurpose): Promise<boolean> {
    return isPresent(await this._session.get(fetch(KEYS, purpose)));
  }

  async consume(purpose: ChallengePurpose): Promise<string | null> {
    return (await this._session.delete(fetch(KEYS, purpose))) as string | null;
  }
}

constSet(Devise.Webauthn.ChallengeStores, "Session", Session);
