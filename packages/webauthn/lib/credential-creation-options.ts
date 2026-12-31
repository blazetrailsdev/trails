import { warn } from "@blazetrails/ruby-compat/kernel-warn";
import type { Configuration } from "./configuration.js";
import { COSE } from "./cose.js";
import { CredentialOptions } from "./credential-options.js";
import { CredentialRPEntity } from "./credential-rp-entity.js";
import { CredentialUserEntity } from "./credential-user-entity.js";
import { WebAuthn } from "./namespaces.js";

export interface CredentialCreationOptionsHash {
  challenge: Uint8Array;
  pubKeyCredParams: { type: string; alg: number }[];
  timeout: number;
  user: { id: string; name: string; displayName: string };
  rp: { name: string };
  attestation?: string;
  authenticatorSelection?: object;
  excludeCredentials?: object[];
  extensions?: object;
}

export function credentialCreationOptions({
  rpName = null,
  userName = "web-user",
  displayName = "web-user",
  userId = "1",
}: {
  rpName?: string | null;
  userName?: string;
  displayName?: string;
  userId?: string;
} = {}): CredentialCreationOptionsHash {
  warn(
    "DEPRECATION WARNING: `WebAuthn.credential_creation_options` is deprecated." +
      " Please use `WebAuthn::Credential.options_for_create` instead.",
  );

  return new CredentialCreationOptions({
    rpName,
    userId,
    userName,
    userDisplayName: displayName,
  }).toH();
}

export class CredentialCreationOptions extends CredentialOptions {
  static readonly DEFAULT_RP_NAME = "web-server";

  attestation: string | null;
  authenticatorSelection: object | null;
  excludeCredentials: object[] | null;
  extensions: object | null;
  /** @internal */
  private readonly userId: string;
  /** @internal */
  private readonly userName: string;
  /** @internal */
  private readonly userDisplayName: string | null;
  /** @internal */
  private readonly rpName: string | null;
  private _rp?: CredentialRPEntity;
  private _user?: CredentialUserEntity;

  constructor({
    attestation = null,
    authenticatorSelection = null,
    excludeCredentials = null,
    extensions = null,
    userId,
    userName,
    userDisplayName = null,
    rpName = null,
  }: {
    attestation?: string | null;
    authenticatorSelection?: object | null;
    excludeCredentials?: object[] | null;
    extensions?: object | null;
    userId: string;
    userName: string;
    userDisplayName?: string | null;
    rpName?: string | null;
  }) {
    super();

    this.attestation = attestation;
    this.authenticatorSelection = authenticatorSelection;
    this.excludeCredentials = excludeCredentials;
    this.extensions = extensions;
    this.userId = userId;
    this.userName = userName;
    this.userDisplayName = userDisplayName;
    this.rpName = rpName;
  }

  toH(): CredentialCreationOptionsHash {
    const user = this.user();
    const options: CredentialCreationOptionsHash = {
      challenge: this.challenge(),
      pubKeyCredParams: this.pubKeyCredParams(),
      timeout: this.timeout(),
      user: { id: user.id, name: user.name, displayName: user.displayName },
      rp: { name: this.rp().name },
    };

    if (this.attestation != null) {
      options.attestation = this.attestation;
    }

    if (this.authenticatorSelection != null) {
      options.authenticatorSelection = this.authenticatorSelection;
    }

    if (this.excludeCredentials != null) {
      options.excludeCredentials = this.excludeCredentials;
    }

    if (this.extensions != null) {
      options.extensions = this.extensions;
    }

    return options;
  }

  pubKeyCredParams(): { type: string; alg: number }[] {
    return this.configuration().algorithms.map((algName) => ({
      type: "public-key",
      alg: COSE.Algorithm.byName(algName)!.id,
    }));
  }

  rp(): CredentialRPEntity {
    return (this._rp ??= new CredentialRPEntity({
      name: this.rpName ?? this.configuration().rpName ?? CredentialCreationOptions.DEFAULT_RP_NAME,
    }));
  }

  user(): CredentialUserEntity {
    return (this._user ??= new CredentialUserEntity({
      id: this.userId,
      name: this.userName,
      displayName: this.userDisplayName,
    }));
  }

  /** @internal */
  private configuration(): Configuration {
    return WebAuthn.configuration();
  }
}

WebAuthn.CredentialCreationOptions = CredentialCreationOptions;
WebAuthn.credentialCreationOptions = credentialCreationOptions;

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => CredentialCreationOptions, null, "WebAuthn::CredentialCreationOptions"]]);
