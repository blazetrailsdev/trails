import { rbEqual } from "@blazetrails/ruby-compat/rb-equal";
import { rbObjClassname } from "@blazetrails/ruby-compat/object";
import { RuntimeError } from "@blazetrails/ruby-compat/runtime-error";
import type { AuthenticatorData } from "./authenticator-data.js";
import type { Encoder } from "./encoder.js";
import { Error } from "./error.js";
import { WebAuthn } from "./namespaces.js";
import { CreationOptions } from "./public-key-credential/creation-options.js";
import { Entity } from "./public-key-credential/entity.js";
import { Options } from "./public-key-credential/options.js";
import { RequestOptions } from "./public-key-credential/request-options.js";
import { RPEntity } from "./public-key-credential/rp-entity.js";
import { UserEntity } from "./public-key-credential/user-entity.js";
import type { RelyingParty } from "./relying-party.js";

export class InvalidChallengeError extends Error {}

export interface CredentialJSON<R> {
  type: string;
  id: string;
  rawId: string;
  authenticatorAttachment?: string | null;
  clientExtensionResults?: object | null;
  response: R;
}

export interface CredentialResponse {
  authenticatorData(): AuthenticatorData;
}

export interface PublicKeyCredentialArguments<R> {
  type: string | null;
  id: string | null;
  rawId: Uint8Array | null;
  response: R | null;
  authenticatorAttachment?: string | null;
  clientExtensionOutputs?: Record<string, unknown> | null;
  relyingParty?: RelyingParty;
}

export class PublicKeyCredential<R extends CredentialResponse = CredentialResponse> {
  static readonly InvalidChallengeError = InvalidChallengeError;
  static readonly CreationOptions = CreationOptions;
  static readonly Entity = Entity;
  static readonly Options = Options;
  static readonly RequestOptions = RequestOptions;
  static readonly RPEntity = RPEntity;
  static readonly UserEntity = UserEntity;

  readonly type: string | null;
  readonly id: string;
  readonly rawId: Uint8Array;
  readonly clientExtensionOutputs: Record<string, unknown> | null;
  readonly authenticatorAttachment: string | null;
  readonly response: R;
  /** @internal */
  protected readonly relyingParty: RelyingParty;

  static fromClient<R extends CredentialResponse, J, T extends PublicKeyCredential<R>>(
    this: {
      new (keywordArguments: PublicKeyCredentialArguments<R>): T;
      responseClass(): { fromClient(response: J, options: { relyingParty: RelyingParty }): R };
    },
    credential: CredentialJSON<J>,
    { relyingParty = WebAuthn.configuration().relyingParty }: { relyingParty?: RelyingParty } = {},
  ): T {
    return new this({
      type: credential["type"] ?? null,
      id: credential["id"] ?? null,
      rawId: relyingParty.encoder.decode(credential["rawId"]),
      clientExtensionOutputs: (credential["clientExtensionResults"] ?? null) as Record<
        string,
        unknown
      > | null,
      authenticatorAttachment: credential["authenticatorAttachment"] ?? null,
      response: this.responseClass().fromClient(credential["response"], { relyingParty }),
      relyingParty,
    });
  }

  constructor({
    type,
    id,
    rawId,
    response,
    authenticatorAttachment = null,
    clientExtensionOutputs = {},
    relyingParty = WebAuthn.configuration().relyingParty,
  }: PublicKeyCredentialArguments<R>) {
    this.type = type;
    this.id = id!;
    this.rawId = rawId!;
    this.clientExtensionOutputs = clientExtensionOutputs;
    this.authenticatorAttachment = authenticatorAttachment;
    this.response = response!;
    this.relyingParty = relyingParty;
  }

  verify(challenge: string, ..._args: unknown[]): true {
    if (!this.isValidClass(challenge)) {
      const msg = `challenge must be a String. input challenge class: ${rbObjClassname(challenge)}`;

      throw new InvalidChallengeError(msg);
    }

    if (!this.isValidType()) throw new RuntimeError("invalid type");
    if (!this.isValidId()) throw new RuntimeError("invalid id");

    return true;
  }

  signCount(): number | null {
    return this.authenticatorData()?.signCount ?? null;
  }

  /** @returnsUnknown PERMANENT */
  authenticatorExtensionOutputs(): unknown {
    const authenticatorData = this.authenticatorData();
    return authenticatorData?.isExtensionDataIncluded() ? authenticatorData.extensionData() : null;
  }

  isBackupEligible(): boolean | null {
    return this.authenticatorData()?.isCredentialBackupEligible() ?? null;
  }

  isBackedUp(): boolean | null {
    return this.authenticatorData()?.isCredentialBackedUp() ?? null;
  }

  /** @internal */
  protected isValidType(): boolean {
    return this.type === WebAuthn.TYPE_PUBLIC_KEY;
  }

  /** @internal */
  protected isValidId(): boolean {
    return (
      this.rawId != null &&
      this.id != null &&
      rbEqual(this.rawId, WebAuthn.standardEncoder().decode(this.id))
    );
  }

  /** @internal */
  protected isValidClass(challenge: unknown): boolean {
    return typeof challenge === "string" || challenge instanceof Uint8Array;
  }

  /** @internal */
  protected authenticatorData(): AuthenticatorData | null {
    return this.response?.authenticatorData() ?? null;
  }

  /** @internal */
  protected encoder(): Encoder {
    return this.relyingParty.encoder;
  }
}

WebAuthn.PublicKeyCredential = PublicKeyCredential;

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([
  [() => PublicKeyCredential, null, "WebAuthn::PublicKeyCredential"],
  [() => InvalidChallengeError, null, "WebAuthn::PublicKeyCredential::InvalidChallengeError"],
]);
