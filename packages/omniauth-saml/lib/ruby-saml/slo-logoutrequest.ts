import type { Document, Node } from "@blazetrails/nokogiri";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { ReceivedMessage, type QueryOptions } from "./received-message.js";
import type { Settings } from "./settings.js";
import { Utils } from "./utils.js";
import { ValidationError } from "./validation-error.js";
import { BaseDocument } from "./xml-security.js";

/** @noRailsEquivalent PERMANENT */
export interface SloLogoutrequestOptions extends QueryOptions {
  settings: Settings;
  allowedClockDrift?: number | string | null;
}

/** @noRailsEquivalent PERMANENT */
export class SloLogoutrequest extends ReceivedMessage {
  readonly request: string;
  readonly document: Document | null;

  private decryptedNameId: Node | null = null;

  constructor(
    request: string,
    readonly options: SloLogoutrequestOptions,
  ) {
    super(options.settings);
    if (request == null) throw new ArgumentError("Request cannot be nil");

    this.request = this.decodeRawSaml(request, options.settings);
    this.document = this.request === "" ? null : BaseDocument.safeLoadXml(this.request);
  }

  async isValid(collectErrors = false): Promise<boolean> {
    this.errors = [];
    this.decryptedNameId = null;
    if (this.document == null) return this.appendError("Blank logout request");

    return await this.runValidations(
      [
        this.validateId,
        this.validateVersion,
        this.validateStructure,
        this.validateNotOnOrAfter,
        this.validateIssuer,
        this.validateSignature,
        this.validateEncryptedId,
      ],
      collectErrors,
    );
  }

  get nameId(): string | null {
    if (this.encryptedIdNode() != null) {
      if (this.decryptedNameId == null) {
        throw new ValidationError("nameId was read before the EncryptedID was decrypted");
      }
      return Utils.elementText(this.decryptedNameId);
    }
    return Utils.elementText(this.xpathFirst(this.document, "/p:LogoutRequest/a:NameID"));
  }

  get id(): string | null {
    return this.xpathFirst(this.document, "/p:LogoutRequest")?.getAttribute("ID") ?? null;
  }

  get issuer(): string | null {
    return Utils.elementText(this.xpathFirst(this.document, "/p:LogoutRequest/a:Issuer"));
  }

  get notOnOrAfter(): Date | null {
    return this.parseTime(this.xpathFirst(this.document, "/p:LogoutRequest"), "NotOnOrAfter");
  }

  get sessionIndexes(): (string | null)[] {
    return this.xpathMatch(this.document, "/p:LogoutRequest/p:SessionIndex").map((node) =>
      Utils.elementText(node),
    );
  }

  private encryptedIdNode(): Node | null {
    return this.xpathFirst(this.document, "/p:LogoutRequest/a:EncryptedID");
  }

  private async validateEncryptedId(): Promise<boolean> {
    const encryptedNode = this.encryptedIdNode();
    if (encryptedNode == null) return true;

    try {
      this.decryptedNameId = await this.decryptNameid(encryptedNode);
    } catch (e) {
      if (!(e instanceof ValidationError)) throw e;
      return this.appendError(e.message);
    }
    return true;
  }

  private validateId(): boolean {
    if (!this.id) return this.appendError("Missing ID attribute on Logout Request");
    return true;
  }

  private validateVersion(): boolean {
    if (this.messageNode(this.document!)?.getAttribute("Version") !== "2.0") {
      return this.appendError("Unsupported SAML version");
    }
    return true;
  }

  private validateNotOnOrAfter(): boolean {
    const now = new Date();
    const { notOnOrAfter } = this;
    const drift = this.allowedClockDrift(this.options.allowedClockDrift);
    if (notOnOrAfter != null && now.getTime() >= notOnOrAfter.getTime() + drift * 1000) {
      return this.appendError(
        `Current time is on or after NotOnOrAfter (${this.formatTime(now)} >= ${this.formatTime(notOnOrAfter)}${this.formatDrift("+", drift)})`,
      );
    }
    return true;
  }

  private validateStructure(): boolean {
    return this.validateMessageStructure(
      this.document!,
      "Invalid SAML Logout Request. Not match the saml-schema-protocol-2.0.xsd",
    );
  }

  private validateIssuer(): boolean {
    return this.validateMessageIssuer(this.issuer);
  }

  private validateSignature(): boolean {
    return this.validateQuerySignature("SAMLRequest", this.options, "Logout Request");
  }
}
