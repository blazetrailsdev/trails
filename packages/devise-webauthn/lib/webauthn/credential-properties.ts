import { isPlainObject } from "@blazetrails/activesupport";
import { classModule, constSet } from "@blazetrails/ruby-compat/include";
import type { PublicKeyCredentialWithAttestation } from "@blazetrails/webauthn";
import { Devise } from "../namespaces.js";

/** @noRailsEquivalent PERMANENT */
export interface CredentialRecordAttributes {
  external_id: string;
  public_key: string | null;
  sign_count: number | null;
  discoverable: boolean;
  uv_initialized: boolean;
}

export class CredentialProperties {
  /** @noRailsEquivalent PERMANENT */
  static readonly [classModule] = true;

  /** @internal */
  credentialRecordAttributes(
    credential: PublicKeyCredentialWithAttestation,
    { discoverable = this.isReportedDiscoverable(credential) }: { discoverable?: boolean } = {},
  ): CredentialRecordAttributes {
    return {
      external_id: credential.id,
      public_key: credential.publicKey(),
      sign_count: credential.signCount(),
      discoverable,
      uv_initialized: credential.response.authenticatorData().isUserVerified(),
    };
  }

  /** @internal */
  isReportedDiscoverable(
    credential: Pick<PublicKeyCredentialWithAttestation, "clientExtensionOutputs">,
  ): boolean {
    const outputs = credential.clientExtensionOutputs;
    return (
      isPlainObject(outputs) &&
      isPlainObject(outputs["credProps"]) &&
      outputs["credProps"]["rk"] === true
    );
  }
}

constSet(Devise.Webauthn, "CredentialProperties", CredentialProperties);
