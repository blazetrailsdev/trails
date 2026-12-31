import { File } from "@blazetrails/ruby-compat/file";
import { OpenSSL } from "@blazetrails/ruby-compat/openssl";
import type { ASN1Data } from "@blazetrails/ruby-compat/openssl-asn1";
import {
  CertificateVerificationError,
  ChallengeMismatchError,
  ExtensionMissingError,
  GEM_ROOT,
} from "./android-key-attestation.js";
import type { AuthorizationList } from "./authorization-list.js";
import { KeyDescription, type SecurityLevel } from "./key-description.js";
import { AndroidKeyAttestation } from "./namespaces.js";

export type Certificate = InstanceType<typeof OpenSSL.X509.Certificate>;

let googleRootCertificates: readonly Certificate[] | undefined;

export class Statement {
  static readonly EXTENSION_DATA_OID = "1.3.6.1.4.1.11129.2.1.17";

  static get GOOGLE_ROOT_CERTIFICATES(): readonly Certificate[] {
    if (googleRootCertificates === undefined) {
      const file = File.read(File.join(GEM_ROOT, "google-hardware-attestation-root.pem"));
      googleRootCertificates = Object.freeze([new OpenSSL.X509.Certificate(file)]);
    }
    return googleRootCertificates;
  }

  /** @internal */
  private readonly _certificates: Certificate[];
  private _keyDescription?: KeyDescription;

  constructor(...certificates: Certificate[]) {
    this._certificates = certificates;
  }

  attestationVersion(): number {
    return this.keyDescription().attestationVersion();
  }

  attestationSecurityLevel(): SecurityLevel {
    return this.keyDescription().attestationSecurityLevel();
  }

  keymasterVersion(): number {
    return this.keyDescription().keymasterVersion();
  }

  keymasterSecurityLevel(): SecurityLevel {
    return this.keyDescription().keymasterSecurityLevel();
  }

  uniqueId(): Uint8Array {
    return this.keyDescription().uniqueId();
  }

  teeEnforced(): AuthorizationList {
    return this.keyDescription().teeEnforced();
  }

  softwareEnforced(): AuthorizationList {
    return this.keyDescription().softwareEnforced();
  }

  attestationCertificate(): Certificate {
    return this._certificates[0];
  }

  verifyChallenge(challenge: Uint8Array | string): true {
    if (typeof challenge === "string") challenge = new TextEncoder().encode(challenge);
    const attestationChallenge = this.keyDescription().attestationChallenge();
    if (
      attestationChallenge.length === challenge.length &&
      OpenSSL.fixedLengthSecureCompare(attestationChallenge, challenge)
    ) {
      return true;
    }
    throw new ChallengeMismatchError();
  }

  verifyCertificateChain({
    rootCertificates = Statement.GOOGLE_ROOT_CERTIFICATES,
    time = new Date(),
  }: { rootCertificates?: readonly Certificate[]; time?: Date } = {}): true {
    const store = new OpenSSL.X509.Store();
    rootCertificates.forEach((cert) => store.addCert(cert));
    store.time = time;

    if (store.verify(this.attestationCertificate(), this._certificates.slice(1))) return true;
    throw new CertificateVerificationError(store.errorString ?? undefined);
  }

  keyDescription(): KeyDescription {
    if (this._keyDescription === undefined) {
      const extensionData = this.attestationCertificate().extensions.find(
        (ext) => ext.oid === Statement.EXTENSION_DATA_OID,
      );
      if (!extensionData) throw new ExtensionMissingError();

      const rawKeyDescription = (OpenSSL.ASN1.decode(extensionData).value as ASN1Data[]).at(-1)!;
      this._keyDescription = new KeyDescription(
        OpenSSL.ASN1.decode(rawKeyDescription.value as Uint8Array).value as ASN1Data[],
      );
    }
    return this._keyDescription;
  }
}

AndroidKeyAttestation.Statement = Statement;

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => Statement, null, "AndroidKeyAttestation::Statement"]]);
