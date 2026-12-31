import { cattrAccessor, isPlainObject, minutes, type Duration } from "@blazetrails/activesupport";
import { InvalidMessage, MessageEncryptor } from "@blazetrails/activesupport/message-encryptor";
import { constSet } from "@blazetrails/ruby-compat/include";
import { JSON } from "@blazetrails/ruby-compat/json";
import { rbObjAsString } from "@blazetrails/ruby-compat/object";
import { Trails } from "@blazetrails/trailties";
import { Devise } from "../namespaces.js";

const PURPOSE = "devise_webauthn_two_factor";

/** @noRailsEquivalent PERMANENT */
export interface SignInAttempt {
  id: unknown;
  scope: string;
  remember_me: boolean;
}

export class TwoFactorToken {
  static readonly PURPOSE = PURPOSE;
  declare static expiresIn: Duration;
  declare expiresIn: Duration;

  static {
    cattrAccessor.call(this, "expiresIn", { default: minutes(5) });
  }

  static generate(
    resource: { id: unknown },
    { scope, rememberMe }: { scope: string; rememberMe: boolean },
  ): string {
    const payload = { id: resource.id, scope, remember_me: rememberMe };
    return this.encryptor().encryptAndSign(payload, {
      purpose: PURPOSE,
      expiresIn: this.expiresIn,
    });
  }

  static read(token: unknown, options: { scope: string }): SignInAttempt | null;
  static read(token: unknown, { scope }: { scope: string }): unknown {
    if (typeof token !== "string") return null;

    try {
      const payload = this.encryptor().decryptAndVerify(token, { purpose: PURPOSE });
      return isPlainObject(payload) && payload["scope"] === scope ? payload : null;
    } catch (e) {
      if (!(e instanceof InvalidMessage)) throw e;
      return null;
    }
  }

  static encryptor(): MessageEncryptor {
    const key = Trails.application!.keyGenerator().generateKey(
      rbObjAsString(PURPOSE),
      MessageEncryptor.keyLen(),
    );
    return new MessageEncryptor(key, null, { serializer: JSON });
  }
}

constSet(Devise.Webauthn, "TwoFactorToken", TwoFactorToken);
