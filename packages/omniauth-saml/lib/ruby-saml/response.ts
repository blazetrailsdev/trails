import type { Document, Node } from "@blazetrails/nokogiri";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { Base64 } from "@blazetrails/ruby-compat/base64";
import { OpenSSL } from "@blazetrails/ruby-compat/openssl";
import { rtest } from "@blazetrails/ruby-compat/object";
import { Attributes, type AttributeValues } from "./attributes.js";
import { nodeSaml, responseOptions } from "./node-saml.js";
import { ReceivedMessage } from "./received-message.js";
import type { Settings } from "./settings.js";
import { Utils, type Certificate, type PrivateKey } from "./utils.js";
import { ValidationError } from "./validation-error.js";
import { BaseDocument } from "./xml-security.js";

const XSI = "http://www.w3.org/2001/XMLSchema-instance";
const STRUCTURE_ERROR = "Invalid SAML Response. Not match the saml-schema-protocol-2.0.xsd";

/** @noRailsEquivalent PERMANENT */
export interface ResponseOptions {
  settings?: Settings | null;
  allowedClockDrift?: number | string | null;
  checkDuplicatedAttributes?: boolean | null;
  matchesRequestId?: string | null;
  skipAudience?: boolean | null;
  skipAuthnstatement?: boolean | null;
  skipConditions?: boolean | null;
  skipDestination?: boolean | null;
  skipRecipientCheck?: boolean | null;
  skipSubjectConfirmation?: boolean | null;
}

/** @noRailsEquivalent PERMANENT */
export class Response extends ReceivedMessage {
  static readonly AVAILABLE_OPTIONS = [
    "allowedClockDrift",
    "checkDuplicatedAttributes",
    "matchesRequestId",
    "settings",
    "skipAudience",
    "skipAuthnstatement",
    "skipConditions",
    "skipDestination",
    "skipRecipientCheck",
    "skipSubjectConfirmation",
  ];

  readonly attributes = new Attributes();
  readonly response: string;
  readonly document: Document | null;

  private readonly drift: number;
  private signedAssertion: Node | null = null;
  private nameIdNode: Node | null = null;
  private attributeNodes: Node[] = [];
  private validated = false;

  constructor(
    response: string,
    readonly options: ResponseOptions = {},
  ) {
    super(options.settings ?? null);
    if (response == null) throw new ArgumentError("Response cannot be nil");

    this.drift = this.allowedClockDrift(options.allowedClockDrift);
    this.response = this.decodeRawSaml(response, this.settings);
    this.document = this.response === "" ? null : BaseDocument.safeLoadXml(this.response);
  }

  async isValid(collectErrors = false): Promise<boolean> {
    this.validated = false;
    this.errors = [];
    if (!this.validateResponseState()) return false;

    const received = await this.runValidations(
      [
        this.validateVersion,
        this.validateId,
        this.validateSuccessStatus,
        this.validateNumAssertion,
        this.validateSignedElements,
      ],
      collectErrors,
    );
    if (!received && !collectErrors) return false;
    if (!(await this.validateSignature())) return false;

    const valid = await this.runValidations(
      [
        this.validateSupported,
        this.validateStructure,
        this.validateEncryptedElements,
        this.validateNoDuplicatedAttributes,
        this.validateInResponseTo,
        this.validateOneConditions,
        this.validateConditions,
        this.validateOneAuthnstatement,
        this.validateAudience,
        this.validateDestination,
        this.validateIssuer,
        this.validateSessionExpiration,
        this.validateSubjectConfirmation,
        this.validateNameId,
      ],
      collectErrors,
    );
    this.validated = received && valid;
    if (this.validated) this.fillAttributes();
    return this.validated;
  }

  get nameId(): string | null {
    this.assertValidated("nameId");
    return Utils.elementText(this.nameIdNode);
  }

  get sessionindex(): string | null {
    this.assertValidated("sessionindex");
    return this.authnStatement()?.getAttribute("SessionIndex") ?? null;
  }

  isSuccess(): boolean {
    return this.statusCode === "urn:oasis:names:tc:SAML:2.0:status:Success";
  }

  get statusCode(): string | null {
    const nodes = this.xpathMatch(this.document, "/p:Response/p:Status/p:StatusCode");
    if (nodes.length !== 1) return null;

    const code = nodes[0].getAttribute("Value");
    if (code === "urn:oasis:names:tc:SAML:2.0:status:Success") return code;

    const statuses = this.xpathMatch(nodes[0], "./p:StatusCode").map((node) =>
      node.getAttribute("Value"),
    );
    return [code, ...statuses].join(" | ");
  }

  get statusMessage(): string | null {
    const nodes = this.xpathMatch(this.document, "/p:Response/p:Status/p:StatusMessage");
    return nodes.length === 1 ? Utils.elementText(nodes[0]) : null;
  }

  get inResponseTo(): string | null {
    return this.responseNode()?.getAttribute("InResponseTo") ?? null;
  }

  get destination(): string | null {
    return this.responseNode()?.getAttribute("Destination") ?? null;
  }

  private async verifiedAssertionXml(): Promise<string> {
    const settings = this.settings!;
    const responseSigned = this.signatureOf("/p:Response") != null;
    this.rejectUndecryptable();

    const encryptedAssertionNode = this.encryptedAssertionNode();
    const [doc, privateKey] =
      encryptedAssertionNode == null
        ? [this.document!, null]
        : await this.decryptAssertion(encryptedAssertionNode);

    const idpCerts = this.trustedCerts(doc);
    if (!rtest(settings.security.checkIdpCertExpiration)) {
      return await this.verifyWith(idpCerts, responseSigned, privateKey);
    }

    const expired = idpCerts.filter((cert) => Utils.isCertExpired(cert));
    const active = idpCerts.filter((cert) => !expired.includes(cert));
    try {
      if (active.length > 0) return await this.verifyWith(active, responseSigned, privateKey);
    } catch (e) {
      if (expired.length === 0) throw e;
    }
    await this.verifyWith(expired, responseSigned, privateKey);
    throw new ValidationError("IdP x509 certificate expired");
  }

  private async verifyWith(
    idpCerts: Certificate[],
    responseSigned: boolean,
    privateKey: PrivateKey | null,
  ): Promise<string> {
    const saml = nodeSaml(responseOptions(this.settings!, idpCerts, responseSigned, privateKey));
    let assertionXml: string | undefined;
    try {
      const { profile } = await saml.validatePostResponseAsync({
        SAMLResponse: Base64.strictEncode64(this.response),
      });
      assertionXml = profile?.getAssertionXml?.();
    } catch (e) {
      throw new ValidationError(
        `Invalid Signature on SAML Response (${e instanceof Error ? e.message : String(e)})`,
      );
    }
    if (!assertionXml) throw new ValidationError("Invalid Signature on SAML Response");
    return assertionXml;
  }

  private rejectUndecryptable(): void {
    if (!this.isAssertionEncrypted()) return;

    if (this.settings!.getSpDecryptionKeys().length === 0) {
      throw new ValidationError(
        "An EncryptedAssertion found and no SP private key found on the settings to decrypt it. Be sure you provided the :settings parameter at the initialize method",
      );
    }

    const algorithm = this.xpathMatch(this.document, "//xenc:EncryptionMethod")
      .map((node) => node.getAttribute("Algorithm"))
      .find((name) => name?.includes("aes192"));
    if (algorithm != null) {
      throw new ValidationError(
        `The EncryptedAssertion uses AES-192 (${algorithm}), which is not supported`,
      );
    }
  }

  private async decryptAssertion(
    encryptedAssertionNode: Node,
  ): Promise<[doc: Document, privateKey: PrivateKey]> {
    let error: unknown = null;
    for (const privateKey of this.settings!.getSpDecryptionKeys()) {
      try {
        const plaintext = await Utils.decryptData(encryptedAssertionNode, privateKey);
        return [BaseDocument.safeLoadXml(plaintext), privateKey];
      } catch (e) {
        error ??= e;
      }
    }
    throw new ValidationError(
      `Invalid Signature on SAML Response (${error instanceof Error ? error.message : String(error)})`,
    );
  }

  private trustedCerts(doc: Document): Certificate[] {
    const settings = this.settings!;
    const signature =
      this.signatureOf("/p:Response") ??
      this.signatureOf("/p:Response/a:Assertion", doc) ??
      this.signatureOf("/a:Assertion", doc);

    const multi = settings.getIdpCertMulti();
    if (multi != null && multi.signing.length > 0) {
      const cert = this.embeddedCert(signature);
      if (cert == null) return multi.signing;

      const matching = multi.signing.filter((idpCert) => idpCert.toPem() === cert.toPem());
      if (matching.length > 0) return matching;
      throw new ValidationError(
        "Certificate of the Signature element does not match provided certificate",
      );
    }

    const idpCert = settings.getIdpCert();
    if (idpCert == null && !settings.idpCertFingerprint) {
      throw new ValidationError("No fingerprint or certificate on settings");
    }

    const cert = this.embeddedCert(signature);
    if (cert == null && idpCert == null) {
      throw new ValidationError(
        "Certificate element missing in response (ds:X509Certificate) and not cert provided at settings",
      );
    }
    if (cert != null) this.verifyFingerprint(cert);
    if (cert != null && idpCert != null && cert.toPem() !== idpCert.toPem()) {
      throw new ValidationError("Fingerprint mismatch");
    }
    return [idpCert ?? cert!];
  }

  private embeddedCert(signature: Node | null): Certificate | null {
    const base64Cert = Utils.elementText(this.xpathFirst(signature, ".//ds:X509Certificate"));
    if (base64Cert == null) return null;

    try {
      return new OpenSSL.X509.Certificate(Base64.decode64(base64Cert));
    } catch {
      throw new ValidationError("Document Certificate Error");
    }
  }

  private verifyFingerprint(cert: Certificate): void {
    const { idpCertFingerprint, idpCertFingerprintAlgorithm } = this.settings!;
    if (!idpCertFingerprint) return;

    const fingerprint = BaseDocument.algorithm(idpCertFingerprintAlgorithm).hexdigest(cert.toDer());
    if (fingerprint !== idpCertFingerprint.replace(/[^a-zA-Z0-9]/g, "").toLowerCase()) {
      throw new ValidationError("Fingerprint mismatch");
    }
  }

  private signatureOf(path: string, doc = this.document): Node | null {
    return this.xpathFirst(doc, `${path}/ds:Signature`);
  }

  private encryptedAssertionNode(): Node | null {
    return this.xpathFirst(
      this.document,
      "/p:Response/EncryptedAssertion | /p:Response/a:EncryptedAssertion",
    );
  }

  private isAssertionEncrypted(): boolean {
    return this.encryptedAssertionNode() != null;
  }

  private assertValidated(name: string): void {
    if (this.validated) return;
    throw new ValidationError(`${name} was read before the SAML Response was found valid`);
  }

  private responseNode(): Node | null {
    return this.xpathFirst(this.document, "/p:Response");
  }

  private authnStatement(): Node | null {
    return this.xpathFirst(this.signedAssertion, "./a:AuthnStatement");
  }

  private conditions(): Node | null {
    return this.xpathFirst(this.signedAssertion, "./a:Conditions");
  }

  private decryptAttribute(encryptedAttributeNode: Node): Promise<Node> {
    return this.decryptElement(encryptedAttributeNode, "Attribute", /(.*<\/(\w+:)?Attribute>)/s);
  }

  private audiences(): string[] {
    return this.xpathMatch(this.signedAssertion, "./a:Conditions/a:AudienceRestriction/a:Audience")
      .map((node) => Utils.elementText(node)!)
      .filter((audience) => audience !== "");
  }

  private issuers(): string[] {
    const issuerResponseNodes = this.xpathMatch(this.document, "/p:Response/a:Issuer");
    if (issuerResponseNodes.length !== 1) {
      throw new ValidationError("Issuer of the Response not found or multiple.");
    }

    const issuerAssertionNodes = this.xpathMatch(this.signedAssertion, "./a:Issuer");
    if (issuerAssertionNodes.length !== 1) {
      throw new ValidationError("Issuer of the Assertion not found or multiple.");
    }

    const issuers = [...issuerResponseNodes, ...issuerAssertionNodes];
    return [...new Set(issuers.map((node) => Utils.elementText(node)!))];
  }

  private fillAttributes(): void {
    const written: [string, AttributeValues][] = [...this.attributes];
    for (const [name] of written) delete this.attributes.attributes[name];

    for (const [name, values] of this.verifiedAttributes()) this.attributes.set(name, values);
    for (const [name, values] of written) this.attributes.set(name, values);
  }

  private verifiedAttributes(): Attributes {
    const attributes = new Attributes();
    for (const node of this.attributeNodes) {
      const name = node.getAttribute("Name") ?? "";
      if (rtest(this.options.checkDuplicatedAttributes) && attributes.isInclude(name)) {
        throw new ValidationError("Found an Attribute element with duplicated Name");
      }

      attributes.add(
        name,
        this.xpathMatch(node, "./*").flatMap((value) => this.attributeValues(value)),
      );
    }
    return attributes;
  }

  private attributeValues(value: Node): (string | null)[] {
    if (this.xpathFirst(value, "./*") == null) {
      const nil = value.attributeWithNs("nil", XSI)?.value ?? "";
      return [["true", "1"].includes(nil) ? null : Utils.elementText(value)];
    }

    return this.xpathMatch(value, "./a:NameID").map((nameId) => {
      const nameQualifier = nameId.getAttribute("NameQualifier");
      const basePath = nameQualifier == null ? "" : `${nameQualifier}/`;
      return `${basePath}${Utils.elementText(nameId)}`;
    });
  }

  private validateResponseState(): boolean {
    const { settings } = this;
    if (this.document == null) return this.appendError("Blank response");
    if (settings == null) return this.appendError("No settings on response");
    if (
      settings.idpCertFingerprint == null &&
      settings.idpCert == null &&
      settings.idpCertMulti == null
    ) {
      return this.appendError("No fingerprint or certificate on settings");
    }
    return true;
  }

  private validateVersion(): boolean {
    if (this.messageNode(this.document!)?.getAttribute("Version") !== "2.0") {
      return this.appendError("Unsupported SAML version");
    }
    return true;
  }

  private validateId(): boolean {
    if (!this.messageNode(this.document!)?.getAttribute("ID")) {
      return this.appendError("Missing ID attribute on SAML Response");
    }
    return true;
  }

  private validateSuccessStatus(): boolean {
    if (this.isSuccess()) return true;

    return this.appendError(
      Utils.statusErrorMsg(
        "The status code of the Response was not Success",
        this.statusCode,
        this.statusMessage,
      ),
    );
  }

  private validateNumAssertion(): boolean {
    if (this.xpathMatch(this.document, "//a:Assertion | //a:EncryptedAssertion").length !== 1) {
      return this.appendError("SAML Response must contain 1 assertion");
    }
    return true;
  }

  private validateSignedElements(): boolean {
    const signatureNodes = this.xpathMatch(this.document, "//ds:Signature");
    const signedElements: string[] = [];
    const verifiedIds: string[] = [];

    for (const signatureNode of signatureNodes) {
      const parent = signatureNode.parent as Node;
      const signedElement = parent.name!;
      if (signedElement !== "Response" && signedElement !== "Assertion") {
        return this.appendError(
          `Invalid Signature Element '${signedElement}'. SAML Response rejected`,
        );
      }

      const id = parent.getAttribute("ID");
      if (!id) {
        return this.appendError("Signed Element must contain an ID. SAML Response rejected");
      }
      if (verifiedIds.includes(id)) {
        return this.appendError("Duplicated ID. SAML Response rejected");
      }
      verifiedIds.push(id);

      const uri = this.xpathFirst(signatureNode, ".//ds:Reference")?.getAttribute("URI");
      if (uri != null && uri !== "" && uri.slice(1) !== id) {
        return this.appendError("Found an invalid Signed Element. SAML Response rejected");
      }

      signedElements.push(signedElement);
    }

    const signedInside = signedElements.length === 0 && this.isAssertionEncrypted();
    if (signatureNodes.length >= 3 || (signedElements.length === 0 && !signedInside)) {
      return this.appendError(
        "Found an unexpected number of Signature Element. SAML Response rejected",
      );
    }

    if (
      rtest(this.settings!.security.wantAssertionsSigned) &&
      !signedElements.includes("Assertion") &&
      !this.isAssertionEncrypted()
    ) {
      return this.appendError("The Assertion of the Response is not signed and the SP requires it");
    }
    return true;
  }

  private async validateSignature(): Promise<boolean> {
    this.signedAssertion = null;
    this.nameIdNode = null;
    this.attributeNodes = [];
    try {
      const { root } = BaseDocument.safeLoadXml(await this.verifiedAssertionXml());
      if (this.xpathFirst(root, "self::a:Assertion") == null) {
        throw new ValidationError("Invalid Signature on SAML Response");
      }
      this.signedAssertion = root;
    } catch (e) {
      if (!(e instanceof ValidationError)) throw e;
      return this.appendError(e.message);
    }
    return true;
  }

  private validateSupported(): boolean {
    const nested = this.xpathMatch(
      this.signedAssertion,
      ".//a:Assertion | .//a:EncryptedAssertion",
    );
    if (nested.length > 0) return this.appendError("SAML Response must contain 1 assertion");

    const signatures = this.xpathMatch(this.signedAssertion, "./*//ds:Signature");
    if (signatures.length > 0) {
      return this.appendError(
        `Invalid Signature Element '${(signatures[0].parent as Node).name}'. SAML Response rejected`,
      );
    }

    return true;
  }

  private async validateEncryptedElements(): Promise<boolean> {
    try {
      const encryptedNode = this.xpathFirst(this.signedAssertion, "./a:Subject/a:EncryptedID");
      this.nameIdNode =
        encryptedNode != null
          ? await this.decryptNameid(encryptedNode)
          : this.xpathFirst(this.signedAssertion, "./a:Subject/a:NameID");

      const elements = this.xpathMatch(
        this.signedAssertion,
        "./a:AttributeStatement/a:Attribute | ./a:AttributeStatement/a:EncryptedAttribute",
      );
      for (const node of elements) {
        this.attributeNodes.push(
          node.name === "EncryptedAttribute" ? await this.decryptAttribute(node) : node,
        );
      }
    } catch (e) {
      if (!(e instanceof ValidationError)) throw e;
      return this.appendError(e.message);
    }
    return true;
  }

  private validateStructure(): boolean {
    if (!this.validateMessageStructure(this.document!, STRUCTURE_ERROR)) return false;
    if (!this.isAssertionEncrypted()) return true;

    const assertion = BaseDocument.safeLoadXml(this.signedAssertion!.toString());
    const root = assertion.root!;
    const { namespace } = root;
    const declared = root.namespaceScopes.map((scope) => scope.prefix);
    for (const { prefix, href } of this.messageNode(this.document!)!.namespaceScopes) {
      if (!declared.includes(prefix)) root.addNamespaceDefinition(prefix, href);
    }
    root.namespace = namespace;
    if (this.signatureOf("/p:Response") != null) {
      return this.validateMessageStructure(assertion, STRUCTURE_ERROR);
    }

    for (const node of this.xpathMatch(assertion, "//*")) {
      const type = node.attributeWithNs("type", XSI);
      const prefix = type?.value?.split(":", 2).at(-2);
      if (prefix != null && !node.namespaceScopes.some((scope) => scope.prefix === prefix)) {
        type!.unlink();
      }
    }
    return this.validateMessageStructure(assertion, STRUCTURE_ERROR);
  }

  private validateNoDuplicatedAttributes(): boolean {
    if (!rtest(this.options.checkDuplicatedAttributes)) return true;

    try {
      this.verifiedAttributes();
    } catch (e) {
      if (!(e instanceof ValidationError)) throw e;
      return this.appendError(e.message);
    }
    return true;
  }

  private validateInResponseTo(): boolean {
    const { matchesRequestId } = this.options;
    if (matchesRequestId == null || matchesRequestId === this.inResponseTo) return true;

    return this.appendError(
      `The InResponseTo of the Response: ${this.inResponseTo ?? ""}, does not match the ID of the AuthNRequest sent by the SP: ${matchesRequestId}`,
    );
  }

  private validateAudience(): boolean {
    if (rtest(this.options.skipAudience)) return true;
    const { spEntityId, security } = this.settings!;
    if (spEntityId == null || spEntityId === "") return true;

    const audiences = this.audiences();
    if (audiences.length === 0) {
      if (!rtest(security.strictAudienceValidation)) return true;
      return this.appendError(
        `Invalid Audiences. The <AudienceRestriction> element contained only empty <Audience> elements. Expected audience ${spEntityId}.`,
      );
    }

    if (!audiences.includes(spEntityId)) {
      const s = audiences.length > 1 ? "s" : "";
      return this.appendError(
        `Invalid Audience${s}. The audience${s} ${audiences.join(",")}, did not match the expected audience ${spEntityId}`,
      );
    }
    return true;
  }

  private validateDestination(): boolean {
    const { destination } = this;
    if (destination == null) return true;
    if (rtest(this.options.skipDestination)) return true;

    if (destination === "") {
      return this.appendError("The response has an empty Destination value");
    }

    const { assertionConsumerServiceUrl } = this.settings!;
    if (assertionConsumerServiceUrl == null || assertionConsumerServiceUrl === "") return true;

    if (!Utils.isUriMatch(destination, assertionConsumerServiceUrl)) {
      return this.appendError(
        `The response was received at ${destination} instead of ${assertionConsumerServiceUrl}`,
      );
    }
    return true;
  }

  private validateOneConditions(): boolean {
    if (rtest(this.options.skipConditions)) return true;

    if (this.xpathMatch(this.signedAssertion, "./a:Conditions").length !== 1) {
      return this.appendError("The Assertion must include one Conditions element");
    }
    return true;
  }

  private validateOneAuthnstatement(): boolean {
    if (rtest(this.options.skipAuthnstatement)) return true;

    if (this.xpathMatch(this.signedAssertion, "./a:AuthnStatement").length !== 1) {
      return this.appendError("The Assertion must include one AuthnStatement element");
    }
    return true;
  }

  private validateConditions(): boolean {
    const conditions = this.conditions();
    if (conditions == null) return true;
    if (rtest(this.options.skipConditions)) return true;

    const now = new Date();
    const drift = this.drift * 1000;

    const notBefore = this.parseTime(conditions, "NotBefore");
    if (notBefore != null && now.getTime() < notBefore.getTime() - drift) {
      return this.appendError(
        `Current time is earlier than NotBefore condition (${this.formatTime(now)} < ${this.formatTime(notBefore)}${this.formatDrift("-", this.drift)})`,
      );
    }

    const notOnOrAfter = this.parseTime(conditions, "NotOnOrAfter");
    if (notOnOrAfter != null && now.getTime() >= notOnOrAfter.getTime() + drift) {
      return this.appendError(
        `Current time is on or after NotOnOrAfter condition (${this.formatTime(now)} >= ${this.formatTime(notOnOrAfter)}${this.formatDrift("+", this.drift)})`,
      );
    }
    return true;
  }

  private validateIssuer(): boolean {
    if (this.settings!.idpEntityId == null) return true;

    let obtainedIssuers: string[];
    try {
      obtainedIssuers = this.issuers();
    } catch (e) {
      if (!(e instanceof ValidationError)) throw e;
      return this.appendError(e.message);
    }

    return obtainedIssuers.every((issuer) => this.validateMessageIssuer(issuer));
  }

  private validateSessionExpiration(): boolean {
    const sessionExpiresAt = this.parseTime(this.authnStatement(), "SessionNotOnOrAfter");
    if (sessionExpiresAt == null) return true;

    if (!(Date.now() < sessionExpiresAt.getTime() + this.drift * 1000)) {
      return this.appendError(
        "The attributes have expired, based on the SessionNotOnOrAfter of the AuthnStatement of this Response",
      );
    }
    return true;
  }

  private validateSubjectConfirmation(): boolean {
    if (rtest(this.options.skipSubjectConfirmation)) return true;

    const now = Date.now();
    const drift = this.drift * 1000;
    const valid = this.xpathMatch(this.signedAssertion, "./a:Subject/a:SubjectConfirmation").some(
      (subjectConfirmation) => {
        const method = subjectConfirmation.getAttribute("Method");
        if (method != null && method !== "urn:oasis:names:tc:SAML:2.0:cm:bearer") return false;

        const data = this.xpathFirst(subjectConfirmation, "./a:SubjectConfirmationData");
        if (data == null) return false;

        const inResponseTo = data.getAttribute("InResponseTo");
        if (inResponseTo != null && inResponseTo !== this.inResponseTo) return false;

        const notBefore = this.parseTime(data, "NotBefore");
        if (notBefore != null && now < notBefore.getTime() - drift) return false;

        const notOnOrAfter = this.parseTime(data, "NotOnOrAfter");
        if (notOnOrAfter != null && now >= notOnOrAfter.getTime() + drift) return false;

        const recipient = data.getAttribute("Recipient");
        return (
          recipient == null ||
          rtest(this.options.skipRecipientCheck) ||
          recipient === this.settings!.assertionConsumerServiceUrl
        );
      },
    );

    if (!valid) {
      return this.appendError("A valid SubjectConfirmation was not found on this Response");
    }
    return true;
  }

  private validateNameId(): boolean {
    const { spEntityId, security } = this.settings!;
    const { nameIdNode } = this;
    if (nameIdNode == null) {
      if (rtest(security.wantNameId)) {
        return this.appendError("No NameID element found in the assertion of the Response");
      }
      return true;
    }

    if (!Utils.elementText(nameIdNode)) return this.appendError("An empty NameID value found");

    const spNameQualifier = nameIdNode.getAttribute("SPNameQualifier");
    if (spEntityId && spNameQualifier && spNameQualifier !== spEntityId) {
      return this.appendError("SPNameQualifier value does not match the SP entityID value.");
    }
    return true;
  }
}
