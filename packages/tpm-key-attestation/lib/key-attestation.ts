import { uniq } from "@blazetrails/ruby-compat/array";
import { Dir } from "@blazetrails/ruby-compat/dir";
import { File } from "@blazetrails/ruby-compat/file";
import { constSet } from "@blazetrails/ruby-compat/include";
import { OpenSSL } from "@blazetrails/ruby-compat/openssl";
import type { ASN1Data, ObjectId } from "@blazetrails/ruby-compat/openssl-asn1";
import { StandardError } from "@blazetrails/ruby-compat/standard-error";
import { AIKCertificate } from "./aik-certificate.js";
import { CertifyValidator } from "./certify-validator.js";
import { ALG_RSASSA, ALG_SHA256 } from "./constants.js";
import { VERSION } from "./key-attestation/version.js";
import { TPM } from "./namespaces.js";
import { PublicArea } from "./public-area.js";

type Certificate = InstanceType<typeof OpenSSL.X509.Certificate>;
type Extension = InstanceType<typeof OpenSSL.X509.Extension>;
type Store = InstanceType<typeof OpenSSL.X509.Store>;

const __dir__ = File.dirname(decodeURIComponent(new URL(import.meta.url).pathname));

let trustedCertificates: Certificate[] | undefined;

class Error extends StandardError {}

export class KeyAttestation {
  /** @noRailsEquivalent PERMANENT */
  declare static VERSION: typeof VERSION;
  static readonly Error = Error;

  static get TRUSTED_CERTIFICATES(): Certificate[] {
    if (trustedCertificates === undefined) {
      const pattern = File.expandPath(File.join(__dir__, "certificates", "*", "RootCA", "*.*"));
      trustedCertificates = Dir.glob(pattern).map((filename) => {
        const file = File.binread(filename);
        return new OpenSSL.X509.Certificate(file);
      });
    }
    return trustedCertificates;
  }

  static readonly OID_TCG_KP_AIK_CERTIFICATE = "2.23.133.8.3";
  static readonly OID_ANY_EXTENDED_KEY_USAGE = "2.5.29.37.0";

  readonly certifyInfo: Uint8Array;
  readonly signature: Uint8Array;
  readonly certifiedKey: Uint8Array;
  readonly certificates: (Uint8Array | Certificate)[];
  readonly signatureAlgorithm: number;
  readonly hashAlgorithm: number;
  readonly qualifyingData: Uint8Array;
  readonly trustedCertificates: readonly Certificate[];
  private _certifyValidator?: CertifyValidator;
  private _trustStore?: Store;
  private _aikCertificate?: AIKCertificate;
  private _publicArea?: PublicArea;

  constructor(
    certifyInfo: Uint8Array,
    signature: Uint8Array,
    certifiedKey: Uint8Array,
    certificates: (Uint8Array | Certificate)[],
    qualifyingData: Uint8Array,
    {
      signatureAlgorithm = ALG_RSASSA,
      hashAlgorithm = ALG_SHA256,
      trustedCertificates = KeyAttestation.TRUSTED_CERTIFICATES,
    }: {
      signatureAlgorithm?: number;
      hashAlgorithm?: number;
      trustedCertificates?: readonly Certificate[];
    } = {},
  ) {
    this.certifyInfo = certifyInfo;
    this.signature = signature;

    this.certifiedKey = certifiedKey;
    this.certificates = certificates;
    this.signatureAlgorithm = signatureAlgorithm;
    this.hashAlgorithm = hashAlgorithm;
    this.qualifyingData = qualifyingData;
    this.trustedCertificates = trustedCertificates;
  }

  key(): ReturnType<PublicArea["key"]> {
    if (this.isValid()) {
      return this.publicArea().key();
    }
    return null;
  }

  isValid(): boolean {
    return (
      this.certifyValidator().isValid(this.aikCertificate().publicKey) &&
      this.aikCertificate().isConformant() &&
      this.isTrustworthy()
    );
  }

  /** @internal */
  private certifyValidator(): CertifyValidator {
    return (this._certifyValidator ??= new CertifyValidator(
      this.certifyInfo,
      this.signature,
      this.qualifyingData,
      this.publicArea(),
      { signatureAlgorithm: this.signatureAlgorithm, hashAlgorithm: this.hashAlgorithm },
    ));
  }

  /** @internal */
  private isTrustworthy(): boolean {
    const x509Certificates = this.certificates.map((c) => new OpenSSL.X509.Certificate(c));

    return (
      this.trustStore().verify(x509Certificates[0], x509Certificates.slice(1)) &&
      this.intermediateCertificates(this.trustStore().chain!).every((certificate) =>
        this.isAllowedToIssueAik(certificate),
      )
    );
  }

  /** @internal */
  private intermediateCertificates(verifiedChain: Certificate[]): Certificate[] {
    return verifiedChain.slice(1, -1);
  }

  /** @internal */
  private isAllowedToIssueAik(caCertificate: Certificate): boolean {
    const extension = caCertificate.extensions.find((ext) => ext.oid === "extendedKeyUsage");
    if (!extension) return true;

    const oids = this.extendedKeyUsageOids(extension);
    return (
      oids.includes(KeyAttestation.OID_TCG_KP_AIK_CERTIFICATE) ||
      oids.includes(KeyAttestation.OID_ANY_EXTENDED_KEY_USAGE)
    );
  }

  /** @internal */
  private extendedKeyUsageOids(extension: Extension): string[] {
    const { ASN1 } = OpenSSL;
    const extensionValue = (ASN1.decode(extension.toDer()).value as ASN1Data[]).at(-1)!
      .value as Uint8Array;

    return (ASN1.decode(extensionValue).value as ObjectId[]).map((id) => id.oid());
  }

  /** @internal */
  private trustStore(): Store {
    if (this._trustStore === undefined) {
      const trustStore = new OpenSSL.X509.Store();
      uniq(this.trustedCertificates, (certificate) => certificate.serial.toI()).forEach(
        (trustedCertificate) => trustStore.addCert(trustedCertificate),
      );
      this._trustStore = trustStore;
    }
    return this._trustStore;
  }

  /** @internal */
  private aikCertificate(): AIKCertificate {
    return (this._aikCertificate ??= AIKCertificate.fromDer(this.certificates[0]));
  }

  /** @internal */
  private publicArea(): PublicArea {
    return (this._publicArea ??= new PublicArea(this.certifiedKey));
  }
}

constSet(KeyAttestation, "VERSION", VERSION);
TPM.KeyAttestation = KeyAttestation;

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([
  [() => KeyAttestation, null, "TPM::KeyAttestation"],
  [() => Error, null, "TPM::KeyAttestation::Error"],
]);
