import { HashWithIndifferentAccess, isPlainObject } from "@blazetrails/activesupport";
import { hashAref } from "@blazetrails/ruby-compat/hash";
import { classModule, constSet } from "@blazetrails/ruby-compat/include";
import { JSON } from "@blazetrails/ruby-compat/json";
import { rbObjRespondTo } from "@blazetrails/ruby-compat/object";
import type { AssertionResponseJSON } from "@blazetrails/webauthn/authenticator-assertion-response.js";
import type { AttestationResponseJSON } from "@blazetrails/webauthn/authenticator-attestation-response.js";
import type { CredentialJSON } from "@blazetrails/webauthn/public-key-credential.js";
import { Devise } from "../namespaces.js";

/** @noRailsEquivalent PERMANENT */
export type PublicKeyCredentialJSON = CredentialJSON<
  AssertionResponseJSON & AttestationResponseJSON
>;

type Host = PublicKeyCredentialParam & { params: object | (() => object) };

export class PublicKeyCredentialParam {
  /** @noRailsEquivalent PERMANENT */
  static readonly [classModule] = true;

  /** @internal */
  _publicKeyCredentialParam?: PublicKeyCredentialJSON | null;

  static parse(value: unknown): PublicKeyCredentialJSON | null;
  static parse(value: unknown): unknown {
    try {
      if (typeof value === "string") value = JSON.parse(value);
      if (rbObjRespondTo(value, "toUnsafeH"))
        value = (value as { toUnsafeH(): HashWithIndifferentAccess }).toUnsafeH().toHash();
      return isPlainObject(value) && isPlainObject(value["response"]) ? value : null;
    } catch (e) {
      if (!(e instanceof JSON.ParserError)) throw e;
      return null;
    }
  }

  /**
   * @internal
   * @inventedArm if — PERMANENT
   */
  publicKeyCredentialParam(this: Host): PublicKeyCredentialJSON | null {
    if (this._publicKeyCredentialParam !== undefined) return this._publicKeyCredentialParam;

    return (this._publicKeyCredentialParam = PublicKeyCredentialParam.parse(
      hashAref(
        typeof this.params === "function" ? this.params() : this.params,
        "publicKeyCredential",
      ),
    ));
  }
}

constSet(Devise.Webauthn, "PublicKeyCredentialParam", PublicKeyCredentialParam);
