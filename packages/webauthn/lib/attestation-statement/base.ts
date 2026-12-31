import { hashAref } from "@blazetrails/ruby-compat/hash";
import { constSet } from "@blazetrails/ruby-compat/include";
import { NotImplementedError } from "@blazetrails/ruby-compat/not-implemented-error";
import { unpack1 } from "@blazetrails/ruby-compat/array";
import { OpenSSL } from "@blazetrails/ruby-compat/openssl";
import { rbEqual } from "@blazetrails/ruby-compat/rb-equal";
import { RuntimeError } from "@blazetrails/ruby-compat/runtime-error";
import { concat } from "@blazetrails/tpm-key-attestation/bin-data";
import type { AuthenticatorData } from "../authenticator-data.js";
import { COSE } from "../cose.js";
import { Error } from "../error.js";
import { WebAuthn } from "../namespaces.js";
import type { RelyingParty } from "../relying-party.js";
import "../cose/rsapkcs1-algorithm.js";
import { AttestationStatement } from "./namespaces.js";

export class UnsupportedAlgorithm extends Error {}

export const ATTESTATION_TYPE_NONE = constSet(
  AttestationStatement,
  "ATTESTATION_TYPE_NONE",
  "None" as const,
);
export const ATTESTATION_TYPE_BASIC = constSet(
  AttestationStatement,
  "ATTESTATION_TYPE_BASIC",
  "Basic" as const,
);
export const ATTESTATION_TYPE_SELF = constSet(
  AttestationStatement,
  "ATTESTATION_TYPE_SELF",
  "Self" as const,
);
export const ATTESTATION_TYPE_ATTCA = constSet(
  AttestationStatement,
  "ATTESTATION_TYPE_ATTCA",
  "AttCA" as const,
);
export const ATTESTATION_TYPE_BASIC_OR_ATTCA = constSet(
  AttestationStatement,
  "ATTESTATION_TYPE_BASIC_OR_ATTCA",
  "Basic_or_AttCA" as const,
);
export const ATTESTATION_TYPE_ANONCA = constSet(
  AttestationStatement,
  "ATTESTATION_TYPE_ANONCA",
  "AnonCA" as const,
);

export const ATTESTATION_TYPES_WITH_ROOT: readonly string[] = constSet(
  AttestationStatement,
  "ATTESTATION_TYPES_WITH_ROOT",
  Object.freeze([
    ATTESTATION_TYPE_BASIC,
    ATTESTATION_TYPE_BASIC_OR_ATTCA,
    ATTESTATION_TYPE_ATTCA,
    ATTESTATION_TYPE_ANONCA,
  ]),
);

export type Certificate = InstanceType<typeof OpenSSL.X509.Certificate>;
export type PKey = InstanceType<typeof OpenSSL.PKey.PKey>;
export type AttestationResult = false | [type: string, trustPath: Certificate[] | null];
type SignatureAlgorithm = NonNullable<ReturnType<typeof COSE.Algorithm.find>>;

export interface TrustArguments {
  aaguid?: string | null;
  attestationCertificateKeyId?: string | null;
}

export abstract class Base {
  static readonly AAGUID_EXTENSION_OID = "1.3.6.1.4.1.45724.1.1.4";

  /** @internal */
  protected readonly statement: object;
  /** @internal */
  protected readonly relyingParty: RelyingParty;
  private _certificates?: Certificate[] | null;
  /** @internal */
  protected _coseAlgorithm?: SignatureAlgorithm;

  constructor(
    statement: object,
    relyingParty: RelyingParty = WebAuthn.configuration().relyingParty,
  ) {
    this.statement = statement;
    this.relyingParty = relyingParty;
  }

  isValid(_authenticatorData: AuthenticatorData, _clientDataHash: Uint8Array): AttestationResult {
    throw new NotImplementedError();
  }

  format(): string {
    return [...AttestationStatement.FORMAT_TO_CLASS].find(
      ([_format, klass]) => klass === this.constructor,
    )![0];
  }

  attestationCertificate(): Certificate | null {
    return this.certificates()?.[0] ?? null;
  }

  attestationCertificateKeyId(): string | null {
    const subjectKeyIdentifier = this.attestationCertificate()!.subjectKeyIdentifier();
    return subjectKeyIdentifier && unpack1(subjectKeyIdentifier, "H*");
  }

  /** @internal */
  protected isMatchingAaguid(attestedCredentialDataAaguid: Uint8Array): boolean {
    const extension = this.attestationCertificate()?.findExtension(Base.AAGUID_EXTENSION_OID);
    if (extension) {
      const aaguidValue = OpenSSL.ASN1.decode(extension.valueDer).value;
      return rbEqual(aaguidValue, attestedCredentialDataAaguid);
    } else {
      return true;
    }
  }

  /** @internal */
  protected isMatchingPublicKey(authenticatorData: AuthenticatorData): boolean {
    return rbEqual(
      (this.attestationCertificate()!.publicKey as DerKey).toDer(),
      (authenticatorData.credential()!.publicKeyObject() as DerKey).toDer(),
    );
  }

  /** @internal */
  protected certificates(): Certificate[] | null {
    return (this._certificates ??=
      this.rawCertificates()?.map(
        (rawCertificate) => new OpenSSL.X509.Certificate(rawCertificate),
      ) ?? null);
  }

  /** @internal */
  protected algorithm(): number | null {
    return hashAref(this.statement, "alg") as number | null;
  }

  /** @internal */
  protected rawCertificates(): Uint8Array[] | null {
    return hashAref(this.statement, "x5c") as Uint8Array[] | null;
  }

  /** @internal */
  protected signature(): Uint8Array {
    return hashAref(this.statement, "sig") as Uint8Array;
  }

  /** @internal */
  protected abstract attestationType(): string;

  /** @internal */
  protected attestationTrustPath(): Certificate[] | null {
    const certificates = this.certificates();
    if (certificates != null && certificates.length > 0) {
      return certificates;
    }
    return null;
  }

  /** @internal */
  protected isTrustworthy({
    aaguid = null,
    attestationCertificateKeyId = null,
  }: TrustArguments = {}): boolean {
    if (ATTESTATION_TYPES_WITH_ROOT.includes(this.attestationType())) {
      return (
        this.relyingParty.acceptableAttestationTypes.includes(this.attestationType()) &&
        this.isValidCertificateChain({ aaguid, attestationCertificateKeyId })
      );
    } else {
      return this.relyingParty.acceptableAttestationTypes.includes(this.attestationType());
    }
  }

  /** @internal */
  protected isValidCertificateChain({
    aaguid = null,
    attestationCertificateKeyId = null,
  }: TrustArguments = {}): boolean {
    const rootCertificates = this.rootCertificates({ aaguid, attestationCertificateKeyId });

    if (
      this.certificates()?.length === 1 &&
      rootCertificates.some((certificate) => certificate.equals(this.attestationCertificate()))
    ) {
      return true;
    }

    return this.attestationRootCertificatesStore({ aaguid, attestationCertificateKeyId }).verify(
      this.attestationCertificate()!,
      this.attestationTrustPath()!,
    );
  }

  /** @internal */
  protected attestationRootCertificatesStore({
    aaguid = null,
    attestationCertificateKeyId = null,
  }: TrustArguments = {}): InstanceType<typeof OpenSSL.X509.Store> {
    const store = new OpenSSL.X509.Store();
    for (const cert of this.rootCertificates({ aaguid, attestationCertificateKeyId })) {
      store.addCert(cert);
    }
    return store;
  }

  /** @internal */
  protected defaultRootCertificates?(): readonly Certificate[];

  /** @internal */
  protected rootCertificates({
    aaguid = null,
    attestationCertificateKeyId = null,
  }: TrustArguments = {}): readonly Certificate[] {
    const rootCertificates = this.relyingParty.attestationRootCertificatesFinders.reduce<
      readonly Certificate[]
    >((certs, finder) => {
      if (certs.length === 0) {
        return (
          finder.find({ attestationFormat: this.format(), aaguid, attestationCertificateKeyId }) ??
          []
        );
      } else {
        return certs;
      }
    }, []);

    if (rootCertificates.length === 0 && this.defaultRootCertificates !== undefined) {
      return this.defaultRootCertificates();
    } else {
      return rootCertificates;
    }
  }

  /** @internal */
  protected isValidSignature(
    authenticatorData: AuthenticatorData,
    clientDataHash: Uint8Array,
    publicKey: PKey = this.attestationCertificate()!.publicKey!,
  ): boolean {
    try {
      if (!this.coseAlgorithm().isCompatibleKey(publicKey)) {
        throw new RuntimeError("Incompatible algorithm and key");
      }

      return this.coseAlgorithm().verify(
        publicKey,
        this.signature(),
        this.verificationData(authenticatorData, clientDataHash),
      );
    } catch (e) {
      if (e instanceof COSE.Error) return false;
      throw e;
    }
  }

  /** @internal */
  protected verificationData(
    authenticatorData: AuthenticatorData,
    clientDataHash: Uint8Array,
  ): Uint8Array {
    return concat(authenticatorData.data(), clientDataHash);
  }

  /** @internal */
  protected coseAlgorithm(): SignatureAlgorithm {
    if (this._coseAlgorithm === undefined) {
      const alg = COSE.Algorithm.find(this.algorithm());
      if (!(alg && this.relyingParty.algorithms.includes(alg.name))) {
        throw new UnsupportedAlgorithm(`Unsupported algorithm ${this.algorithm() ?? ""}`);
      }
      this._coseAlgorithm = alg;
    }
    return this._coseAlgorithm;
  }
}

type DerKey = PKey & { toDer(): Uint8Array };

AttestationStatement.UnsupportedAlgorithm = UnsupportedAlgorithm;
AttestationStatement.Base = Base;

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([
  [() => Base, null, "WebAuthn::AttestationStatement::Base"],
  [() => UnsupportedAlgorithm, null, "WebAuthn::AttestationStatement::UnsupportedAlgorithm"],
]);
