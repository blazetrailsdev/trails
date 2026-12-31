import { fetch } from "@blazetrails/ruby-compat/hash";
import type { ASN1Data } from "@blazetrails/ruby-compat/openssl-asn1";
import type { BN } from "@blazetrails/ruby-compat/openssl-bn";
import { AuthorizationList } from "./authorization-list.js";
import { AndroidKeyAttestation } from "./namespaces.js";

export type SecurityLevel = "software" | "trustedEnvironment" | "strongBox";

export class KeyDescription {
  static readonly ATTESTATION_VERSION_INDEX = 0;
  static readonly ATTESTATION_SECURITY_LEVEL_INDEX = 1;
  static readonly KEYMASTER_VERSION_INDEX = 2;
  static readonly KEYMASTER_SECURITY_LEVEL_INDEX = 3;
  static readonly ATTESTATION_CHALLENGE_INDEX = 4;
  static readonly UNIQUE_ID_INDEX = 5;
  static readonly SOFTWARE_ENFORCED_INDEX = 6;
  static readonly TEE_ENFORCED_INDEX = 7;

  static readonly SECURITY_LEVEL_ENUM: Map<number, SecurityLevel> = new Map<number, SecurityLevel>([
    [0, "software"],
    [1, "trustedEnvironment"],
    [2, "strongBox"],
  ]);

  /** @internal */
  private readonly sequence: ASN1Data[];
  private _teeEnforced?: AuthorizationList;
  private _softwareEnforced?: AuthorizationList;

  constructor(sequence: ASN1Data[]) {
    this.sequence = sequence;
  }

  attestationVersion(): number {
    return Number((this.sequence[KeyDescription.ATTESTATION_VERSION_INDEX].value as BN).toI());
  }

  attestationSecurityLevel(): SecurityLevel {
    return fetch(
      KeyDescription.SECURITY_LEVEL_ENUM,
      Number((this.sequence[KeyDescription.ATTESTATION_SECURITY_LEVEL_INDEX].value as BN).toI()),
    ) as SecurityLevel;
  }

  keymasterVersion(): number {
    return Number((this.sequence[KeyDescription.KEYMASTER_VERSION_INDEX].value as BN).toI());
  }

  keymasterSecurityLevel(): SecurityLevel {
    return fetch(
      KeyDescription.SECURITY_LEVEL_ENUM,
      Number((this.sequence[KeyDescription.KEYMASTER_SECURITY_LEVEL_INDEX].value as BN).toI()),
    ) as SecurityLevel;
  }

  attestationChallenge(): Uint8Array {
    return this.sequence[KeyDescription.ATTESTATION_CHALLENGE_INDEX].value as Uint8Array;
  }

  uniqueId(): Uint8Array {
    return this.sequence[KeyDescription.UNIQUE_ID_INDEX].value as Uint8Array;
  }

  teeEnforced(): AuthorizationList {
    return (this._teeEnforced ??= new AuthorizationList(
      this.sequence[KeyDescription.TEE_ENFORCED_INDEX].value as ASN1Data[],
    ));
  }

  softwareEnforced(): AuthorizationList {
    return (this._softwareEnforced ??= new AuthorizationList(
      this.sequence[KeyDescription.SOFTWARE_ENFORCED_INDEX].value as ASN1Data[],
    ));
  }
}

AndroidKeyAttestation.KeyDescription = KeyDescription;

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => KeyDescription, null, "AndroidKeyAttestation::KeyDescription"]]);
