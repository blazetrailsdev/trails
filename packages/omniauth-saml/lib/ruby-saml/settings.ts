import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { Hash, eachPair } from "@blazetrails/ruby-compat/hash";
import { isPlainHash, rtest } from "@blazetrails/ruby-compat/object";
import { AttributeService } from "./attribute-service.js";
import { SettingError } from "./setting-error.js";
import { Utils, type Certificate, type PrivateKey } from "./utils.js";
import { ValidationError } from "./validation-error.js";
import { SecurityDocument } from "./xml-security.js";

/** @noRailsEquivalent PERMANENT */
export interface Security {
  authnRequestsSigned?: boolean | null;
  logoutRequestsSigned?: boolean | null;
  logoutResponsesSigned?: boolean | null;
  wantAssertionsSigned?: boolean | null;
  wantAssertionsEncrypted?: boolean | null;
  wantNameId?: boolean | null;
  metadataSigned?: boolean | null;
  embedSign?: boolean | null;
  digestMethod?: string | null;
  signatureMethod?: string | null;
  checkIdpCertExpiration?: boolean | null;
  checkSpCertExpiration?: boolean | null;
  strictAudienceValidation?: boolean | null;
  lowercaseUrlEncoding?: boolean | null;
}

type CertPair = readonly [cert: Certificate | null, key: PrivateKey | null];
type CertUse = "signing" | "encryption";
type SpCerts = Record<CertUse, CertPair[]>;
type Overrides = Record<string, unknown> | Hash<unknown, unknown>;

const USES: readonly CertUse[] = ["signing", "encryption"];
const SIGNATURE_METHODS: readonly unknown[] = [
  SecurityDocument.RSA_SHA1,
  SecurityDocument.RSA_SHA256,
  SecurityDocument.RSA_SHA512,
];
const DIGEST_METHODS: readonly unknown[] = [
  SecurityDocument.SHA1,
  SecurityDocument.SHA256,
  SecurityDocument.SHA512,
];

function plain(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(plain);
  if (!(value instanceof Hash) && !isPlainHash(value)) return value ?? null;

  const object: Record<string, unknown> = {};
  eachPair(value as Hash<string, unknown>, (k, v) => {
    object[k] = plain(v);
  });
  return object;
}

function present(value: unknown): boolean {
  return value != null && value !== "" && !(isPlainHash(value) && Object.keys(value).length === 0);
}

/** @noRailsEquivalent PERMANENT */
export class Settings {
  static readonly DEFAULTS = {
    assertionConsumerServiceBinding: Utils.BINDINGS.post,
    singleLogoutServiceBinding: Utils.BINDINGS.redirect,
    idpCertFingerprintAlgorithm: SecurityDocument.SHA1,
    compressRequest: true,
    compressResponse: true,
    messageMaxBytesize: 250000,
    soft: true,
    checkMalformedDoc: true,
    doubleQuoteXmlAttributeValues: false,
    security: {
      authnRequestsSigned: false,
      logoutRequestsSigned: false,
      logoutResponsesSigned: false,
      wantAssertionsSigned: false,
      wantAssertionsEncrypted: false,
      wantNameId: false,
      metadataSigned: false,
      embedSign: false,
      digestMethod: SecurityDocument.SHA1,
      signatureMethod: SecurityDocument.RSA_SHA1,
      checkIdpCertExpiration: false,
      checkSpCertExpiration: false,
      strictAudienceValidation: false,
      lowercaseUrlEncoding: false,
    } satisfies Security,
  };

  idpEntityId: string | null = null;
  idpSloResponseServiceUrl: string | null = null;
  idpCert: string | null = null;
  idpCertFingerprint: string | null = null;
  idpCertFingerprintAlgorithm: string | null = null;
  idpCertMulti: { signing?: string[]; encryption?: string[] } | null = null;
  idpAttributeNames: unknown = null;
  idpNameQualifier: string | null = null;
  validUntil: unknown = null;
  assertionConsumerServiceUrl: string | null = null;
  spNameQualifier: string | null = null;
  nameIdentifierFormat: string | null = null;
  nameIdentifierValue: string | null = null;
  nameIdentifierValueRequested: string | null = null;
  sessionindex: string | null = null;
  compressRequest: boolean | null = null;
  compressResponse: boolean | null = null;
  doubleQuoteXmlAttributeValues: boolean | null = null;
  messageMaxBytesize = 0;
  checkMalformedDoc: boolean | null = null;
  passive: boolean | null = null;
  attributesIndex: string | number | null = null;
  forceAuthn: boolean | null = null;
  certificate: string | null = null;
  privateKey: string | null = null;
  spCertMulti: Partial<Record<CertUse, Record<string, string>[]>> | null = null;
  authnContext: string | string[] | null = null;
  authnContextComparison: string | null = null;
  authnContextDeclRef: string | string[] | null = null;
  security: Security = {};
  soft: boolean | null = null;
  certificateNew: string | null = null;
  assertionConsumerLogoutServiceUrl: string | null = null;
  issuer: string | null = null;
  idpSsoTargetUrl: string | null = null;
  idpSloTargetUrl: string | null = null;

  readonly attributeConsumingService = new AttributeService();

  private _idpSsoServiceUrl: string | null = null;
  private _idpSloServiceUrl: string | null = null;
  private _spEntityId: string | null = null;
  private _singleLogoutServiceUrl: string | null = null;
  private _idpSsoServiceBinding: string | null = null;
  private _idpSloServiceBinding: string | null = null;
  private _protocolBinding: string | null = null;
  private _assertionConsumerServiceBinding: string | null = null;
  private _singleLogoutServiceBinding: string | null = null;
  private _assertionConsumerLogoutServiceBinding: string | null = null;

  constructor(overrides: Overrides = {}) {
    const config = { ...Settings.DEFAULTS, ...(plain(overrides) as Record<string, unknown>) };

    for (const [k, v] of Object.entries(config)) {
      if (ACCESSORS.has(k)) (this as unknown as Record<string, unknown>)[k] = v;
    }
    this.security ??= {};

    this.validateSupported();
  }

  get idpSsoServiceUrl(): string | null {
    return this._idpSsoServiceUrl ?? this.idpSsoTargetUrl;
  }

  set idpSsoServiceUrl(value: string | null) {
    this._idpSsoServiceUrl = value;
  }

  get idpSloServiceUrl(): string | null {
    return this._idpSloServiceUrl ?? this.idpSloTargetUrl;
  }

  set idpSloServiceUrl(value: string | null) {
    this._idpSloServiceUrl = value;
  }

  get idpSsoServiceBinding(): string {
    return this._idpSsoServiceBinding ?? this.idpBindingFromEmbedSign();
  }

  set idpSsoServiceBinding(value: string | null) {
    this._idpSsoServiceBinding = this.getBinding(value);
  }

  get idpSloServiceBinding(): string {
    return this._idpSloServiceBinding ?? this.idpBindingFromEmbedSign();
  }

  set idpSloServiceBinding(value: string | null) {
    this._idpSloServiceBinding = this.getBinding(value);
  }

  get spEntityId(): string | null {
    return this._spEntityId ?? this.issuer;
  }

  set spEntityId(value: string | null) {
    this._spEntityId = value;
  }

  get protocolBinding(): string | null {
    return this._protocolBinding;
  }

  set protocolBinding(value: string | null) {
    this._protocolBinding = this.getBinding(value);
  }

  get assertionConsumerServiceBinding(): string | null {
    return this._assertionConsumerServiceBinding;
  }

  set assertionConsumerServiceBinding(value: string | null) {
    this._assertionConsumerServiceBinding = this.getBinding(value);
  }

  get singleLogoutServiceUrl(): string | null {
    return this._singleLogoutServiceUrl ?? this.assertionConsumerLogoutServiceUrl;
  }

  set singleLogoutServiceUrl(value: string | null) {
    this._singleLogoutServiceUrl = value;
  }

  get singleLogoutServiceBinding(): string | null {
    return this._singleLogoutServiceBinding ?? this.assertionConsumerLogoutServiceBinding;
  }

  set singleLogoutServiceBinding(value: string | null) {
    this._singleLogoutServiceBinding = this.getBinding(value);
  }

  get assertionConsumerLogoutServiceBinding(): string | null {
    return this._assertionConsumerLogoutServiceBinding;
  }

  set assertionConsumerLogoutServiceBinding(value: string | null) {
    this._assertionConsumerLogoutServiceBinding = this.getBinding(value);
  }

  getIdpCert(): Certificate | null {
    return Utils.buildCertObject(this.idpCert);
  }

  getIdpCertMulti(): Record<CertUse, Certificate[]> | null {
    if (!present(this.idpCertMulti)) return null;

    if (!isPlainHash(this.idpCertMulti)) {
      throw new ArgumentError("Invalid value for idpCertMulti");
    }

    const certs: Record<CertUse, Certificate[]> = { signing: [], encryption: [] };
    for (const type of USES) {
      for (const idpCert of this.idpCertMulti[type] ?? []) {
        const cert = Utils.buildCertObject(idpCert);
        if (cert != null) certs[type].push(cert);
      }
    }
    return certs;
  }

  getIdpSigningCerts(): Certificate[] {
    const idpCerts = this.getIdpCertMulti();
    if (idpCerts != null && idpCerts.signing.length > 0) return idpCerts.signing;

    const idpCert = this.getIdpCert();
    return idpCert == null ? [] : [idpCert];
  }

  getSpCerts(): SpCerts {
    const certs = this.getAllSpCerts();
    if (!rtest(this.security.checkSpCertExpiration)) return certs;

    const activeCerts: SpCerts = { signing: [], encryption: [] };
    for (const use of USES) {
      if (certs[use].length === 0) continue;
      const pairs = certs[use].filter(([cert]) => cert == null || Utils.isCertActive(cert));
      if (pairs.length === 0) throw new ValidationError("The SP certificate expired.");
      activeCerts[use] = pairs;
    }
    return activeCerts;
  }

  getSpSigningPair(): CertPair | null {
    return this.getSpCerts().signing[0] ?? null;
  }

  getSpDecryptionKeys(): PrivateKey[] {
    const keys = new Map<string, PrivateKey>();
    for (const [, key] of this.getSpCerts().encryption) {
      if (key != null && !keys.has(key.toPem())) keys.set(key.toPem(), key);
    }
    return [...keys.values()];
  }

  private idpBindingFromEmbedSign(): string {
    return rtest(this.security.embedSign) ? Utils.BINDINGS.post : Utils.BINDINGS.redirect;
  }

  private getBinding(value: string | null): string | null {
    if (value == null) return null;

    const name = value.replace(/^:/, "");
    return name === "post" || name === "redirect" ? Utils.BINDINGS[name] : value;
  }

  private getAllSpCerts(): SpCerts {
    this.validateSpCertsParams();
    return this.getSpCertsMulti() ?? this.getSpCertsSingle();
  }

  private validateSpCertsParams(): void {
    if (
      present(this.spCertMulti) &&
      (present(this.certificate) || present(this.certificateNew) || present(this.privateKey))
    ) {
      throw new ArgumentError(
        "Cannot specify both spCertMulti and certificate, certificateNew, privateKey parameters",
      );
    }
  }

  private getSpCertsSingle(): SpCerts {
    const certs: SpCerts = { signing: [], encryption: [] };

    const spKey = Utils.buildPrivateKeyObject(this.privateKey);
    const cert = Utils.buildCertObject(this.certificate);
    if (cert != null || spKey != null) {
      certs.signing.push([cert, spKey]);
      certs.encryption.push([cert, spKey]);
    }

    const certNew = Utils.buildCertObject(this.certificateNew);
    if (certNew != null) {
      certs.signing.push([certNew, spKey]);
      certs.encryption.push([certNew, spKey]);
    }

    return certs;
  }

  private spCertMultiPairs(type: CertUse): { cert: string; key: string }[] {
    const certsForType = this.spCertMulti![type];
    if (certsForType == null) return [];

    if (!Array.isArray(certsForType) || !certsForType.every((cert) => isPlainHash(cert))) {
      throw new ArgumentError(`spCertMulti ${type} node must be an Array of Hashes`);
    }

    return certsForType.map((pair) => {
      const cert = pair.certificate ?? pair.cert;
      const key = pair.privateKey ?? pair.key;
      if (cert == null || key == null) {
        throw new ArgumentError(
          `spCertMulti ${type} node Hashes must specify keys certificate and privateKey`,
        );
      }
      return { cert, key };
    });
  }

  private getSpCertsMulti(): SpCerts | null {
    if (!present(this.spCertMulti)) return null;

    if (!isPlainHash(this.spCertMulti)) throw new ArgumentError("spCertMulti must be a Hash");

    const certs: SpCerts = { signing: [], encryption: [] };
    for (const type of USES) {
      for (const { cert, key } of this.spCertMultiPairs(type)) {
        certs[type].push([Utils.buildCertObject(cert), Utils.buildPrivateKeyObject(key)]);
      }
    }
    return certs;
  }

  private validateSupported(): void {
    const unsupported = (name: string, reason: string): never => {
      throw new SettingError(`Unsupported setting ${name}: ${reason}`);
    };
    const { post } = Utils.BINDINGS;
    const { security } = this;
    const signsLogout =
      rtest(security.logoutRequestsSigned) || rtest(security.logoutResponsesSigned);
    const embeds =
      "the signature would have to be embedded in the message, and it is sent in the URL";

    if (this.nameIdentifierValueRequested != null)
      unsupported("nameIdentifierValueRequested", "an AuthnRequest is sent without a Subject");
    if (this.authnContextDeclRef != null)
      unsupported("authnContextDeclRef", "use authnContext instead");
    if (this.protocolBinding != null && this.protocolBinding !== post)
      unsupported("protocolBinding", "only HTTP-POST is supported");
    if (
      this.assertionConsumerServiceBinding != null &&
      this.assertionConsumerServiceBinding !== post
    )
      unsupported("assertionConsumerServiceBinding", "only HTTP-POST is supported");
    if (rtest(security.embedSign) && (rtest(security.authnRequestsSigned) || signsLogout))
      unsupported("security.embedSign", embeds);
    if (this.idpSsoServiceBinding === post && rtest(security.authnRequestsSigned))
      unsupported("idpSsoServiceBinding", embeds);
    if (this.idpSloServiceBinding === post && signsLogout)
      unsupported("idpSloServiceBinding", embeds);
    if (!rtest(this.compressResponse))
      unsupported("compressResponse", "a LogoutResponse is always compressed");
    if (!rtest(this.checkMalformedDoc))
      unsupported("checkMalformedDoc", "a malformed document is always rejected");
    if (rtest(security.metadataSigned))
      unsupported("security.metadataSigned", "the metadata is not signed");
    if (security.signatureMethod != null && !SIGNATURE_METHODS.includes(security.signatureMethod))
      unsupported(
        "security.signatureMethod",
        `${security.signatureMethod} is not RSA with SHA-1, SHA-256 or SHA-512`,
      );
    if (security.digestMethod != null && !DIGEST_METHODS.includes(security.digestMethod))
      unsupported(
        "security.digestMethod",
        `${security.digestMethod} is not SHA-1, SHA-256 or SHA-512`,
      );
    if (isPlainHash(this.spCertMulti)) {
      const keys = this.spCertMultiPairs("encryption").map(({ key }) =>
        Utils.formatPrivateKey(key),
      );
      if (new Set(keys).size > 1)
        unsupported("spCertMulti", "only one decryption key can be used at a time");
    }
  }
}

const ACCESSORS: ReadonlySet<string> = new Set([
  "idpEntityId",
  "idpSsoServiceUrl",
  "idpSloServiceUrl",
  "idpSloResponseServiceUrl",
  "idpCert",
  "idpCertFingerprint",
  "idpCertFingerprintAlgorithm",
  "idpCertMulti",
  "idpAttributeNames",
  "idpNameQualifier",
  "idpSsoServiceBinding",
  "idpSloServiceBinding",
  "validUntil",
  "spEntityId",
  "assertionConsumerServiceUrl",
  "assertionConsumerServiceBinding",
  "singleLogoutServiceUrl",
  "singleLogoutServiceBinding",
  "spNameQualifier",
  "nameIdentifierFormat",
  "nameIdentifierValue",
  "nameIdentifierValueRequested",
  "sessionindex",
  "compressRequest",
  "compressResponse",
  "doubleQuoteXmlAttributeValues",
  "messageMaxBytesize",
  "checkMalformedDoc",
  "passive",
  "protocolBinding",
  "attributesIndex",
  "forceAuthn",
  "certificate",
  "privateKey",
  "spCertMulti",
  "authnContext",
  "authnContextComparison",
  "authnContextDeclRef",
  "security",
  "soft",
  "certificateNew",
  "assertionConsumerLogoutServiceUrl",
  "assertionConsumerLogoutServiceBinding",
  "issuer",
  "idpSsoTargetUrl",
  "idpSloTargetUrl",
]);
