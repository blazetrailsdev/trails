import { CBOR } from "@blazetrails/cbor";
import { OpenSSL } from "@blazetrails/ruby-compat/openssl";
import { AuthenticatorData } from "./authenticator-data.js";

type PKey = InstanceType<typeof OpenSSL.PKey.PKey>;
type Point = InstanceType<typeof OpenSSL.PKey.EC.Point>;

export class AttestationObject {
  /** @internal */
  private readonly clientDataHash: Uint8Array;
  /** @internal */
  private readonly rpIdHash: Uint8Array;
  /** @internal */
  private readonly credentialId: Uint8Array;
  /** @internal */
  private readonly credentialKey: PKey;
  /** @internal */
  private readonly userPresent: boolean;
  /** @internal */
  private readonly userVerified: boolean;
  /** @internal */
  private readonly backupEligibility: boolean;
  /** @internal */
  private readonly backupState: boolean;
  /** @internal */
  private readonly attestedCredentialData: boolean;
  /** @internal */
  private readonly signCount: number;
  /** @internal */
  private readonly extensions: object | null;
  private _authenticatorData?: AuthenticatorData;

  constructor({
    clientDataHash,
    rpIdHash,
    credentialId,
    credentialKey,
    userPresent = true,
    userVerified = false,
    backupEligibility = false,
    backupState = false,
    attestedCredentialData = true,
    signCount = 0,
    extensions = null,
  }: {
    clientDataHash: Uint8Array;
    rpIdHash: Uint8Array;
    credentialId: Uint8Array;
    credentialKey: PKey;
    userPresent?: boolean;
    userVerified?: boolean;
    backupEligibility?: boolean;
    backupState?: boolean;
    attestedCredentialData?: boolean;
    signCount?: number;
    extensions?: object | null;
  }) {
    this.clientDataHash = clientDataHash;
    this.rpIdHash = rpIdHash;
    this.credentialId = credentialId;
    this.credentialKey = credentialKey;
    this.userPresent = userPresent;
    this.userVerified = userVerified;
    this.backupEligibility = backupEligibility;
    this.backupState = backupState;
    this.attestedCredentialData = attestedCredentialData;
    this.signCount = signCount;
    this.extensions = extensions;
  }

  serialize(): Uint8Array {
    return CBOR.encode({
      fmt: "none",
      attStmt: {},
      authData: this.authenticatorData().serialize(),
    });
  }

  /** @internal */
  private authenticatorData(): AuthenticatorData {
    if (this._authenticatorData === undefined) {
      const credentialData = this.attestedCredentialData
        ? { id: this.credentialId, publicKey: this.credentialPublicKey() }
        : null;

      this._authenticatorData = new AuthenticatorData({
        rpIdHash: this.rpIdHash,
        credential: credentialData,
        userPresent: this.userPresent,
        userVerified: this.userVerified,
        backupEligibility: this.backupEligibility,
        backupState: this.backupState,
        signCount: 0,
        extensions: this.extensions,
      });
    }
    return this._authenticatorData;
  }

  /** @internal */
  private credentialPublicKey(): PKey | Point {
    if (this.credentialKey instanceof OpenSSL.PKey.RSA) {
      return this.credentialKey.publicKey;
    } else if (this.credentialKey instanceof OpenSSL.PKey.EC) {
      return this.credentialKey.publicKey!;
    } else {
      return OpenSSL.PKey.read(this.credentialKey.publicToDer());
    }
  }
}
