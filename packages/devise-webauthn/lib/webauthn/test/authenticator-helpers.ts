import "../../constants.authenticator-helpers.generated.js";
import type { CDPSession, Page } from "playwright-core";
import { Base64 } from "@blazetrails/ruby-compat/base64";
import { classModule, constSet } from "@blazetrails/ruby-compat/include";
import { OpenSSL } from "@blazetrails/ruby-compat/openssl";
import { SecureRandom } from "@blazetrails/ruby-compat/secure-random";
import { COSE } from "@blazetrails/webauthn";
import type {
  WebauthnCredentialRecord,
  WebauthnCredentials,
} from "../../models/webauthn-credential-authenticatable.js";
import { Devise } from "../../namespaces.js";

/** @noRailsEquivalent PERMANENT */
export interface VirtualAuthenticator {
  readonly id: string;
  addCredential(credential: Record<string, unknown>): Promise<void>;
  removeVirtualAuthenticator(): Promise<void>;
}

interface CredentialJSON {
  credentialId: string;
  isResidentCredential: boolean;
  rpId: string;
  privateKey: string;
  signCount: number;
  userHandle?: string;
}

interface Resource {
  ensureWebauthnIdBang(): Promise<string>;
  webauthnCredentials: WebauthnCredentials;
}

type CredentialOptions = { passkey: boolean; name?: string; discoverable?: boolean };

export class AuthenticatorHelpers {
  /** @noRailsEquivalent PERMANENT */
  static readonly [classModule] = true;

  /** @missingRailsCall new — PERMANENT */
  async addVirtualAuthenticator(this: { page(): Promise<Page> }): Promise<VirtualAuthenticator> {
    const page = await this.page();
    const session: CDPSession = await page.context().newCDPSession(page);
    await session.send("WebAuthn.enable");
    const { authenticatorId } = await session.send("WebAuthn.addVirtualAuthenticator", {
      options: {
        protocol: "ctap2",
        transport: "usb",
        hasUserVerification: true,
        isUserVerified: true,
        hasResidentKey: true,
        automaticPresenceSimulation: true,
      },
    });
    return {
      id: authenticatorId,
      async addCredential(credential) {
        const encoded: object = Object.fromEntries(
          Object.entries(credential).map(([name, value]) => [
            name,
            ["credentialId", "privateKey", "userHandle"].includes(name)
              ? Base64.strictEncode64(Base64.urlsafeDecode64(value as string))
              : value,
          ]),
        );
        await session.send("WebAuthn.addCredential", {
          authenticatorId,
          credential: encoded as CredentialJSON,
        });
      },
      async removeVirtualAuthenticator() {
        await session.send("WebAuthn.removeVirtualAuthenticator", { authenticatorId });
        await session.detach();
      },
    };
  }

  async addPasskeyToAuthenticator(
    authenticator: VirtualAuthenticator,
    resource: Resource,
    { name = "My Passkey" }: { name?: string } = {},
  ): Promise<WebauthnCredentialRecord> {
    return await this.addCredentialToAuthenticator(authenticator, resource, {
      passkey: true,
      name,
    });
  }

  async addSecurityKeyToAuthenticator(
    authenticator: VirtualAuthenticator,
    resource: Resource,
    { name = "My Security Key", promotable = false }: { name?: string; promotable?: boolean } = {},
  ): Promise<WebauthnCredentialRecord> {
    return await this.addCredentialToAuthenticator(authenticator, resource, {
      passkey: false,
      name,
      discoverable: promotable,
    });
  }

  async addCredentialToAuthenticator(
    authenticator: VirtualAuthenticator,
    resource: Resource,
    { passkey, name = "My Credential", discoverable = passkey }: CredentialOptions,
  ): Promise<WebauthnCredentialRecord> {
    const credentialId = SecureRandom.randomBytes(16);
    const encodedCredentialId = Base64.urlsafeEncode64(credentialId);
    const key = OpenSSL.PKey.generateKey("ED25519");
    const encodedPrivateKey = Base64.urlsafeEncode64(key.privateToDer());

    const cosePublicKey = COSE.Key.OKP.fromPkey(OpenSSL.PKey.read(key.publicToDer()));
    cosePublicKey.alg = -8;
    const encodedCosePublicKey = Base64.urlsafeEncode64(cosePublicKey.serialize());

    const credentialJson: Record<string, unknown> = {
      credentialId: encodedCredentialId,
      isResidentCredential: discoverable,
      rpId: "localhost",
      privateKey: encodedPrivateKey,
      signCount: 0,
    };
    if (discoverable) credentialJson["userHandle"] = await resource.ensureWebauthnIdBang();

    await authenticator.addCredential(credentialJson);

    return await resource.webauthnCredentials.createBang({
      name,
      external_id: Base64.urlsafeEncode64(credentialId, { padding: false }),
      public_key: encodedCosePublicKey,
      sign_count: 0,
      authentication_factor: passkey ? "first_factor" : "second_factor",
      discoverable,
      uv_initialized: discoverable,
    });
  }
}

constSet(Devise.Webauthn.Test, "AuthenticatorHelpers", AuthenticatorHelpers);
