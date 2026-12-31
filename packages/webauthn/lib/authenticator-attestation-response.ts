import { AttestationObject } from "./attestation-object.js";
import type { AuthenticatorData } from "./authenticator-data.js";
import type { Credential } from "./authenticator-data/attested-credential-data.js";
import {
  AuthenticatorResponse,
  TYPES,
  VerificationError,
  type AuthenticatorResponseArguments,
  type VerifyOptions,
} from "./authenticator-response.js";
import { WebAuthn } from "./namespaces.js";
import type { Origins, RelyingParty } from "./relying-party.js";

export class AttestationStatementVerificationError extends VerificationError {}
export class AttestedCredentialVerificationError extends VerificationError {}
export class CredentialIdLengthVerificationError extends VerificationError {}

export interface AttestationResponseJSON {
  attestationObject: string;
  clientDataJSON: string;
  transports?: string[] | null;
}

export class AuthenticatorAttestationResponse extends AuthenticatorResponse {
  static readonly MAX_CREDENTIAL_ID_LENGTH = 1023;

  static fromClient(
    response: AttestationResponseJSON,
    { relyingParty = WebAuthn.configuration().relyingParty }: { relyingParty?: RelyingParty } = {},
  ): AuthenticatorAttestationResponse {
    const { encoder } = relyingParty;

    return new this({
      attestationObject: encoder.decode(response["attestationObject"]),
      transports: response["transports"] ?? null,
      clientDataJson: encoder.decode(response["clientDataJSON"]),
      relyingParty,
    });
  }

  private _attestationType: string | null | false = null;
  private _attestationTrustPath: AttestationTrustPath = null;
  readonly transports: string[] | null;
  /** @internal */
  private readonly attestationObjectBytes: Uint8Array;
  private _attestationObject?: AttestationObject;

  constructor({
    attestationObject,
    transports = [],
    ...options
  }: AuthenticatorResponseArguments & {
    attestationObject: Uint8Array;
    transports?: string[] | null;
  }) {
    super(options);

    this.attestationObjectBytes = attestationObject;
    this.transports = transports;
  }

  get attestationType(): string | null | false {
    return this._attestationType;
  }

  get attestationTrustPath(): AttestationTrustPath {
    return this._attestationTrustPath;
  }

  override verify(
    expectedChallenge: Uint8Array | string,
    expectedOrigin: Origins | null = null,
    { userPresence = null, userVerification = null, rpId = null }: VerifyOptions = {},
  ): true {
    super.verify(expectedChallenge, expectedOrigin, { userPresence, userVerification, rpId });

    this.verifyItem("attestedCredential");
    if (this.relyingParty.verifyAttestationStatement) {
      this.verifyItem("attestationStatement");
    }
    this.verifyItem("credentialIdLength");

    return true;
  }

  attestationObject(): AttestationObject {
    return (this._attestationObject ??= AttestationObject.deserialize(
      this.attestationObjectBytes,
      this.relyingParty,
    ));
  }

  aaguid(): string | null {
    return this.attestationObject().aaguid();
  }

  attestationStatement(): AttestationObject["attestationStatement"] {
    return this.attestationObject().attestationStatement;
  }

  attestationCertificateKeyId(): string | null {
    return this.attestationObject().attestationCertificateKeyId();
  }

  authenticatorData(): AuthenticatorData {
    return this.attestationObject().authenticatorData;
  }

  credential(): Credential | null {
    return this.attestationObject().credential();
  }

  attestationCertificateKey(): string | null {
    return this.attestationCertificateKeyId();
  }

  /** @internal */
  protected override type(): string {
    return TYPES.create;
  }

  /** @internal */
  protected isValidAttestedCredential(): boolean {
    return (
      this.attestationObject().isValidAttestedCredential() &&
      this.relyingParty.algorithms.includes(this.authenticatorData().credential()!.algorithm)
    );
  }

  /** @internal */
  protected isValidAttestationStatement(): AttestationResult {
    const result = this.attestationObject().isValidAttestationStatement(this.clientData().hash());
    [this._attestationType, this._attestationTrustPath] = result || [result, null];
    return result;
  }

  /** @internal */
  protected isValidCredentialIdLength(): boolean {
    return (
      this.authenticatorData().credential()!.id.length <=
      AuthenticatorAttestationResponse.MAX_CREDENTIAL_ID_LENGTH
    );
  }
}

type AttestationResult = ReturnType<AttestationObject["isValidAttestationStatement"]>;
type AttestationTrustPath = Exclude<AttestationResult, false>[1];

WebAuthn.AuthenticatorAttestationResponse = AuthenticatorAttestationResponse;

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([
  [
    () => AttestationStatementVerificationError,
    null,
    "WebAuthn::AttestationStatementVerificationError",
  ],
  [
    () => AttestedCredentialVerificationError,
    null,
    "WebAuthn::AttestedCredentialVerificationError",
  ],
  [() => AuthenticatorAttestationResponse, null, "WebAuthn::AuthenticatorAttestationResponse"],
  [
    () => CredentialIdLengthVerificationError,
    null,
    "WebAuthn::CredentialIdLengthVerificationError",
  ],
]);
