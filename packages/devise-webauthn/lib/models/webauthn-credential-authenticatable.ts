import type { Base, CollectionProxy } from "@blazetrails/activerecord";
import { Concern, extend, isPresent } from "@blazetrails/activesupport";
import { classModule, constSet } from "@blazetrails/ruby-compat/include";
import { rbFSend, rtest } from "@blazetrails/ruby-compat/object";
import { WebAuthn } from "@blazetrails/webauthn";
import { Devise } from "../namespaces.js";

/** @noRailsEquivalent PERMANENT */
export type WebauthnCredentialRecord = Base & {
  external_id: string;
  name: string;
  public_key: string;
  sign_count: number;
  authentication_factor: string | null;
  discoverable: boolean;
  uv_initialized: boolean;
  hasDiscoverable: boolean;
  hasUv_initialized: boolean;
};

/** @noRailsEquivalent PERMANENT */
export type WebauthnCredentials = CollectionProxy<WebauthnCredentialRecord>;

type Record = Base & { webauthn_id: string | null };

export class WebauthnCredentialAuthenticatable {
  /** @noRailsEquivalent PERMANENT */
  static readonly [classModule] = true;

  async ensureWebauthnIdBang(this: Record): Promise<string> {
    if (isPresent(this.webauthn_id)) return this.webauthn_id!;

    this.webauthn_id = WebAuthn.generateUserId();
    await this.saveBang({ validate: false });

    return this.webauthn_id;
  }

  /** @returnsUnknown PERMANENT */
  webauthnUserName(): unknown {
    let authenticationKeys = (
      this.constructor as typeof Base & {
        authenticationKeys: string[] | globalThis.Record<string, boolean>;
      }
    ).authenticationKeys;
    if (!Array.isArray(authenticationKeys)) authenticationKeys = Object.keys(authenticationKeys);

    return (
      authenticationKeys
        .map((authenticationKey) => rbFSend(this, authenticationKey))
        .filter(rtest)[0] ?? null
    );
  }
}

extend(WebauthnCredentialAuthenticatable, Concern);
Concern.included.call(WebauthnCredentialAuthenticatable, null, function (this: typeof Base) {
  this.hasMany("webauthnCredentials", { dependent: "destroy" });

  this.validates("webauthn_id", { uniqueness: true, allowBlank: true });
});

constSet(Devise.Models!, "WebauthnCredentialAuthenticatable", WebauthnCredentialAuthenticatable);

declare module "@blazetrails/devise/devise.js" {
  namespace Devise {
    namespace Models {
      interface WebauthnCredentialAuthenticatable {
        get webauthnCredentials(): WebauthnCredentials;
        ensureWebauthnIdBang(): Promise<string>;
        /** @returnsUnknown PERMANENT */
        webauthnUserName(): unknown;
      }
    }
  }
}
