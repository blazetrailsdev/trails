import { CBOR } from "@blazetrails/cbor";
import { EOFError } from "@blazetrails/ruby-compat/eof-error";
import { rbEqual } from "@blazetrails/ruby-compat/rb-equal";
import { concat, Record, uint, type Read } from "@blazetrails/tpm-key-attestation/bin-data";
import {
  AttestedCredentialData,
  AttestedCredentialDataFormatError,
  type Credential,
} from "./authenticator-data/attested-credential-data.js";
import { Error } from "./error.js";
import { WebAuthn } from "./namespaces.js";

export class AuthenticatorDataFormatError extends Error {}

const RP_ID_HASH_LENGTH = 32;
const FLAGS_LENGTH = 1;
const SIGN_COUNT_LENGTH = 4;

const FLAGS = [
  "extensionDataIncluded",
  "attestedCredentialDataIncluded",
  "reservedForFutureUse2",
  "backupState",
  "backupEligibility",
  "userVerified",
  "reservedForFutureUse1",
  "userPresent",
] as const;

type Flags = { [name in (typeof FLAGS)[number]]: number };

export class AuthenticatorData extends Record {
  static readonly RP_ID_HASH_LENGTH = RP_ID_HASH_LENGTH;
  static readonly FLAGS_LENGTH = FLAGS_LENGTH;
  static readonly SIGN_COUNT_LENGTH = SIGN_COUNT_LENGTH;
  static readonly AttestedCredentialData = AttestedCredentialData;

  /** @noRailsEquivalent PERMANENT */
  dataLength = 0;
  /** @noRailsEquivalent PERMANENT */
  rpIdHash: Uint8Array = new Uint8Array(RP_ID_HASH_LENGTH);
  /** @noRailsEquivalent PERMANENT */
  flags = Object.fromEntries(FLAGS.map((name) => [name, 0])) as Flags;
  /** @noRailsEquivalent PERMANENT */
  signCount = 0;
  /** @noRailsEquivalent PERMANENT */
  trailingBytes: Uint8Array = new Uint8Array(0);
  private _attestedCredentialData?: AttestedCredentialData;
  private _extensionData?: unknown;

  static deserialize(data: Uint8Array): AuthenticatorData {
    try {
      return this.read(data);
    } catch (e) {
      if (e instanceof EOFError) throw new AuthenticatorDataFormatError(undefined, { cause: e });
      throw e;
    }
  }

  /** @noRailsEquivalent PERMANENT */
  override doRead(io: Read): void {
    this.dataLength = io.bytesRemaining();
    this.rpIdHash = io.readbytes(RP_ID_HASH_LENGTH);
    const bits = io.readbits(8);
    this.flags = Object.fromEntries(FLAGS.map((name, i) => [name, (bits >> (7 - i)) & 1])) as Flags;
    this.signCount = io.readbits(32);
    this.trailingBytes = io.readAll();
  }

  /** @noRailsEquivalent PERMANENT */
  override toBinaryS(): Uint8Array {
    const bits = FLAGS.reduce((byte, name) => (byte << 1) | this.flags[name], 0);
    return concat(
      this.rpIdHash,
      uint(bits, FLAGS_LENGTH),
      uint(this.signCount, SIGN_COUNT_LENGTH),
      this.trailingBytes,
    );
  }

  data(): Uint8Array {
    return this.toBinaryS();
  }

  isValid(): boolean {
    return (
      (!this.isAttestedCredentialDataIncluded() || this.attestedCredentialData().isValid()) &&
      (!this.isExtensionDataIncluded() ||
        (this.extensionData() != null && this.extensionData() !== false)) &&
      this.isValidLength()
    );
  }

  isUserFlagged(): boolean {
    return this.isUserPresent() || this.isUserVerified();
  }

  isUserPresent(): boolean {
    return this.flags.userPresent === 1;
  }

  isUserVerified(): boolean {
    return this.flags.userVerified === 1;
  }

  isCredentialBackupEligible(): boolean {
    return this.flags.backupEligibility === 1;
  }

  isCredentialBackedUp(): boolean {
    return this.flags.backupState === 1;
  }

  isAttestedCredentialDataIncluded(): boolean {
    return this.flags.attestedCredentialDataIncluded === 1;
  }

  isExtensionDataIncluded(): boolean {
    return this.flags.extensionDataIncluded === 1;
  }

  credential(): Credential | null {
    if (this.isAttestedCredentialDataIncluded()) {
      return this.attestedCredentialData().credential();
    }
    return null;
  }

  attestedCredentialData(): AttestedCredentialData {
    try {
      return (this._attestedCredentialData ??= AttestedCredentialData.deserialize(
        this.trailingBytes,
      ));
    } catch (e) {
      if (e instanceof AttestedCredentialDataFormatError) {
        throw new AuthenticatorDataFormatError(undefined, { cause: e });
      }
      throw e;
    }
  }

  /** @returnsUnknown PERMANENT */
  extensionData(): unknown {
    return (this._extensionData ??= CBOR.decode(this.rawExtensionData()));
  }

  aaguid(): string | null {
    const { rawAaguid } = this.attestedCredentialData();

    if (!rbEqual(rawAaguid, AttestedCredentialData.ZEROED_AAGUID)) {
      return this.attestedCredentialData().aaguid();
    }
    return null;
  }

  /** @internal */
  private isValidLength(): boolean {
    return (
      this.dataLength ===
      this.baseLength() + this.attestedCredentialDataLength() + this.extensionDataLength()
    );
  }

  /** @internal */
  private rawExtensionData(): Uint8Array | null {
    if (this.isExtensionDataIncluded()) {
      if (this.isAttestedCredentialDataIncluded()) {
        return this.trailingBytes.slice(this.attestedCredentialData().length()!);
      } else {
        return this.trailingBytes;
      }
    }
    return null;
  }

  /** @internal */
  private attestedCredentialDataLength(): number {
    if (this.isAttestedCredentialDataIncluded()) {
      return this.attestedCredentialData().length()!;
    } else {
      return 0;
    }
  }

  /** @internal */
  private extensionDataLength(): number {
    if (this.isExtensionDataIncluded()) {
      return this.rawExtensionData()!.length;
    } else {
      return 0;
    }
  }

  /** @internal */
  private baseLength(): number {
    return RP_ID_HASH_LENGTH + FLAGS_LENGTH + SIGN_COUNT_LENGTH;
  }
}

WebAuthn.AuthenticatorData = AuthenticatorData;
WebAuthn.AuthenticatorDataFormatError = AuthenticatorDataFormatError;

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([
  [() => AuthenticatorData, null, "WebAuthn::AuthenticatorData"],
  [() => AuthenticatorDataFormatError, null, "WebAuthn::AuthenticatorDataFormatError"],
]);
