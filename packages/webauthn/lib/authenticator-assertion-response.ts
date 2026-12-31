import { concat } from "@blazetrails/tpm-key-attestation/bin-data";
import { AuthenticatorData } from "./authenticator-data.js";
import {
  AuthenticatorResponse,
  TYPES,
  VerificationError,
  type AuthenticatorResponseArguments,
  type VerifyOptions,
} from "./authenticator-response.js";
import { WebAuthn } from "./namespaces.js";
import { PublicKey } from "./public-key.js";
import type { Origins, RelyingParty } from "./relying-party.js";

export class SignatureVerificationError extends VerificationError {}
export class SignCountVerificationError extends VerificationError {}

export interface AssertionResponseJSON {
  authenticatorData: string;
  clientDataJSON: string;
  signature: string;
  userHandle?: string | null;
}

export interface AssertionVerifyOptions extends VerifyOptions {
  publicKey: Uint8Array;
  signCount: number | bigint | null;
}

export class AuthenticatorAssertionResponse extends AuthenticatorResponse {
  static fromClient(
    response: AssertionResponseJSON,
    { relyingParty = WebAuthn.configuration().relyingParty }: { relyingParty?: RelyingParty } = {},
  ): AuthenticatorAssertionResponse {
    const { encoder } = relyingParty;

    const userHandle =
      response["userHandle"] != null ? encoder.decode(response["userHandle"]) : null;

    return new this({
      authenticatorData: encoder.decode(response["authenticatorData"]),
      clientDataJson: encoder.decode(response["clientDataJSON"]),
      signature: encoder.decode(response["signature"]),
      userHandle,
      relyingParty,
    });
  }

  readonly userHandle: Uint8Array | null;
  /** @internal */
  private readonly authenticatorDataBytes: Uint8Array;
  /** @internal */
  private readonly signature: Uint8Array;
  private _authenticatorData?: AuthenticatorData;

  constructor({
    authenticatorData,
    signature,
    userHandle = null,
    ...options
  }: AuthenticatorResponseArguments & {
    authenticatorData: Uint8Array;
    signature: Uint8Array;
    userHandle?: Uint8Array | null;
  }) {
    super(options);

    this.authenticatorDataBytes = authenticatorData;
    this.signature = signature;
    this.userHandle = userHandle;
  }

  override verify(
    expectedChallenge: Uint8Array | string,
    expectedOrigin: Origins | null = null,
    {
      publicKey,
      signCount,
      userPresence = null,
      userVerification = null,
      rpId = null,
    }: AssertionVerifyOptions = {} as AssertionVerifyOptions,
  ): true {
    super.verify(expectedChallenge, expectedOrigin, { userPresence, userVerification, rpId });
    this.verifyItem("signature", PublicKey.deserialize(publicKey));
    this.verifyItem("signCount", signCount);

    return true;
  }

  authenticatorData(): AuthenticatorData {
    return (this._authenticatorData ??= AuthenticatorData.deserialize(this.authenticatorDataBytes));
  }

  /** @internal */
  protected isValidSignature(webauthnPublicKey: PublicKey): boolean {
    return webauthnPublicKey.verify(
      this.signature,
      concat(this.authenticatorDataBytes, this.clientData().hash()),
    );
  }

  /** @internal */
  protected isValidSignCount(storedSignCount: number | bigint | null): boolean {
    const normalizedSignCount = Number(storedSignCount ?? 0);
    const { signCount } = this.authenticatorData();
    if (signCount !== 0 || normalizedSignCount !== 0) {
      return signCount > normalizedSignCount;
    } else {
      return true;
    }
  }

  /** @internal */
  protected override type(): string {
    return TYPES.get;
  }
}

WebAuthn.AuthenticatorAssertionResponse = AuthenticatorAssertionResponse;

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([
  [() => AuthenticatorAssertionResponse, null, "WebAuthn::AuthenticatorAssertionResponse"],
  [() => SignatureVerificationError, null, "WebAuthn::SignatureVerificationError"],
  [() => SignCountVerificationError, null, "WebAuthn::SignCountVerificationError"],
]);
