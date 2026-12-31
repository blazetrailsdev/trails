import { SimpleDelegator } from "@blazetrails/ruby-compat/delegate";
import { OpenSSL } from "@blazetrails/ruby-compat/openssl";
import type { ASN1Data } from "@blazetrails/ruby-compat/openssl-asn1";
import { VENDOR_IDS } from "./constants.js";
import { TPM } from "./namespaces.js";
import { OpenSSLHelper } from "./openssl-helper.js";

type Certificate = InstanceType<typeof OpenSSL.X509.Certificate>;
type Extension = InstanceType<typeof OpenSSL.X509.Extension>;

const OID_TCG = "2.23.133";
const openssl35OrUp = OpenSSLHelper.isRunningOpensslVersion35OrUp();

/* eslint-disable-next-line @typescript-eslint/no-empty-object-type -- Ruby `SimpleDelegator`; the class/interface merge is how it surfaces on the type side. */
export interface AIKCertificate extends Pick<Certificate, keyof Certificate> {}

export class AIKCertificate extends SimpleDelegator {
  static readonly ASN_V3 = 2;
  static readonly EMPTY_NAME = Object.freeze(new OpenSSL.X509.Name([]));
  static readonly SAN_DIRECTORY_NAME = 4;

  static readonly OID_TCG = OID_TCG;
  static readonly OID_TCG_AT_TPM_MANUFACTURER = openssl35OrUp
    ? "tcg-at-tpmManufacturer"
    : `${OID_TCG}.2.1`;
  static readonly OID_TCG_AT_TPM_MODEL = openssl35OrUp ? "tcg-at-tpmModel" : `${OID_TCG}.2.2`;
  static readonly OID_TCG_AT_TPM_VERSION = openssl35OrUp ? "tcg-at-tpmVersion" : `${OID_TCG}.2.3`;
  static readonly OID_TCG_KP_AIK_CERTIFICATE = openssl35OrUp
    ? "Attestation Identity Key Certificate"
    : `${OID_TCG}.8.3`;

  static fromDer(certificateDer: Uint8Array | Certificate): AIKCertificate {
    return new this(new OpenSSL.X509.Certificate(certificateDer));
  }

  /** @noRailsEquivalent PERMANENT */
  constructor(certificate: Certificate) {
    super(certificate);
  }

  isConformant(): boolean {
    return Boolean(
      this.isInUse() &&
      this.isValidVersion() &&
      this.isValidExtendedKeyUsage() &&
      this.isValidBasicConstraints() &&
      this.isEmptySubject() &&
      this.isValidSubjectAlternativeName(),
    );
  }

  /** @internal */
  private isInUse(): boolean {
    const now = new Date();

    return this.notBefore! < now && now < this.notAfter!;
  }

  /** @internal */
  private isValidVersion(): boolean {
    return this.version === AIKCertificate.ASN_V3;
  }

  /** @internal */
  private isValidBasicConstraints(): boolean | null {
    const basicConstraints = this.extension("basicConstraints");

    return basicConstraints && basicConstraints.value === "CA:FALSE" && basicConstraints.critical;
  }

  /** @internal */
  private isValidExtendedKeyUsage(): boolean | null {
    const extendedKeyUsage = this.extension("extendedKeyUsage");

    return (
      extendedKeyUsage &&
      extendedKeyUsage.value === AIKCertificate.OID_TCG_KP_AIK_CERTIFICATE &&
      !extendedKeyUsage.critical
    );
  }

  /** @internal */
  private isEmptySubject(): boolean {
    return this.subject.eql(AIKCertificate.EMPTY_NAME);
  }

  /** @internal */
  private isValidSubjectAlternativeName(): boolean | null {
    const sanExtension = this.sanExtension();
    if (sanExtension) {
      return (
        sanExtension.critical &&
        this.tpmManufacturer() !== "" &&
        Object.hasOwn(VENDOR_IDS, this.tpmManufacturer() as string) &&
        this.tpmModel() !== "" &&
        this.tpmVersion() !== ""
      );
    }
    return null;
  }

  /** @internal */
  private extension(oid: string): Extension | null {
    return this.extensions.find((ext) => ext.oid === oid) ?? null;
  }

  /** @internal */
  private tpmManufacturer(): string | Uint8Array | null {
    const sanName = this.sanName();
    if (sanName) {
      return sanName.find(([oid]) => oid === AIKCertificate.OID_TCG_AT_TPM_MANUFACTURER)![1];
    }
    return null;
  }

  /** @internal */
  private tpmModel(): string | Uint8Array | null {
    const sanName = this.sanName();
    if (sanName) {
      return sanName.find(([oid]) => oid === AIKCertificate.OID_TCG_AT_TPM_MODEL)![1];
    }
    return null;
  }

  /** @internal */
  private tpmVersion(): string | Uint8Array | null {
    const sanName = this.sanName();
    if (sanName) {
      return sanName.find(([oid]) => oid === AIKCertificate.OID_TCG_AT_TPM_VERSION)![1];
    }
    return null;
  }

  /** @internal */
  private sanName(): [string, string | Uint8Array, number][] | null {
    const sanExtension = this.sanExtension();
    if (sanExtension) {
      const { ASN1, X509 } = OpenSSL;
      const sanAsn1 = (ASN1.decode(sanExtension).value as ASN1Data[]).find(
        (val) => val.tagClass === "UNIVERSAL" && val.tag === ASN1.OCTET_STRING,
      )!;

      const directoryName = (ASN1.decode(sanAsn1.value as Uint8Array).value as ASN1Data[]).find(
        (val) =>
          val.tagClass === "CONTEXT_SPECIFIC" && val.tag === AIKCertificate.SAN_DIRECTORY_NAME,
      )!;

      return new X509.Name((directoryName.value as ASN1Data[])[0]).toA();
    }
    return null;
  }

  /** @internal */
  private sanExtension(): Extension | null {
    return this.extension("subjectAltName");
  }
}

TPM.AIKCertificate = AIKCertificate;

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => AIKCertificate, null, "TPM::AIKCertificate"]]);
