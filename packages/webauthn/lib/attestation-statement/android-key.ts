import {
  CertificateVerificationError,
  ChallengeMismatchError,
  Statement,
  type AuthorizationList,
} from "@blazetrails/android-key-attestation";
import { rbEqual } from "@blazetrails/ruby-compat/rb-equal";
import type { AuthenticatorData } from "../authenticator-data.js";
import {
  ATTESTATION_TYPE_BASIC,
  Base,
  type AttestationResult,
  type Certificate,
  type TrustArguments,
} from "./base.js";
import { AttestationStatement } from "./namespaces.js";

export class AndroidKey extends Base {
  private _androidKeyAttestation?: Statement;

  override isValid(
    authenticatorData: AuthenticatorData,
    clientDataHash: Uint8Array,
  ): AttestationResult {
    return (
      this.isValidSignature(authenticatorData, clientDataHash) &&
      this.isMatchingPublicKey(authenticatorData) &&
      this.isValidAttestationChallenge(clientDataHash) &&
      this.isAllApplicationsFieldsNotSet() &&
      this.isValidAuthorizationListOrigin() &&
      this.isValidAuthorizationListPurpose() &&
      this.isTrustworthy({ aaguid: authenticatorData.aaguid() }) && [
        this.attestationType(),
        this.attestationTrustPath(),
      ]
    );
  }

  /** @internal */
  private isValidAttestationChallenge(clientDataHash: Uint8Array): boolean {
    try {
      return this.androidKeyAttestation().verifyChallenge(clientDataHash);
    } catch (e) {
      if (e instanceof ChallengeMismatchError) return false;
      throw e;
    }
  }

  /** @internal */
  protected override isValidCertificateChain({
    aaguid = null,
    ..._
  }: TrustArguments = {}): boolean {
    try {
      return this.androidKeyAttestation().verifyCertificateChain({
        rootCertificates: this.rootCertificates({ aaguid }),
      });
    } catch (e) {
      if (e instanceof CertificateVerificationError) return false;
      throw e;
    }
  }

  /** @internal */
  private isAllApplicationsFieldsNotSet(): boolean {
    return !this.teeEnforced().allApplications() && !this.softwareEnforced().allApplications();
  }

  /** @internal */
  private isValidAuthorizationListOrigin(): boolean {
    return (
      this.teeEnforced().origin() === "generated" ||
      this.softwareEnforced().origin() === "generated"
    );
  }

  /** @internal */
  private isValidAuthorizationListPurpose(): boolean {
    return (
      rbEqual(this.teeEnforced().purpose(), ["sign"]) ||
      rbEqual(this.softwareEnforced().purpose(), ["sign"])
    );
  }

  /** @internal */
  private teeEnforced(): AuthorizationList {
    return this.androidKeyAttestation().teeEnforced();
  }

  /** @internal */
  private softwareEnforced(): AuthorizationList {
    return this.androidKeyAttestation().softwareEnforced();
  }

  /** @internal */
  protected attestationType(): string {
    return ATTESTATION_TYPE_BASIC;
  }

  /** @internal */
  protected override defaultRootCertificates(): readonly Certificate[] {
    return Statement.GOOGLE_ROOT_CERTIFICATES;
  }

  /** @internal */
  private androidKeyAttestation(): Statement {
    return (this._androidKeyAttestation ??= new Statement(...this.certificates()!));
  }
}

AttestationStatement.AndroidKey = AndroidKey;

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => AndroidKey, null, "WebAuthn::AttestationStatement::AndroidKey"]]);
