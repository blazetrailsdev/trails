import type { Document } from "@blazetrails/nokogiri";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { ReceivedMessage, type QueryOptions } from "./received-message.js";
import type { Settings } from "./settings.js";
import { Utils } from "./utils.js";
import { BaseDocument } from "./xml-security.js";

/** @noRailsEquivalent PERMANENT */
export interface LogoutresponseOptions extends QueryOptions {
  matchesRequestId?: string | null;
}

/** @noRailsEquivalent PERMANENT */
export class Logoutresponse extends ReceivedMessage {
  readonly response: string;
  readonly document: Document | null;

  constructor(
    response: string,
    settings: Settings | null = null,
    readonly options: LogoutresponseOptions = {},
  ) {
    super(settings);
    if (response == null) throw new ArgumentError("Logoutresponse cannot be nil");

    this.response = this.decodeRawSaml(response, settings);
    this.document = this.response === "" ? null : BaseDocument.safeLoadXml(this.response);
  }

  isSuccess(): boolean {
    return this.statusCode === "urn:oasis:names:tc:SAML:2.0:status:Success";
  }

  get inResponseTo(): string | null {
    return (
      this.xpathFirst(this.document, "/p:LogoutResponse")?.getAttribute("InResponseTo") ?? null
    );
  }

  get issuer(): string | null {
    return Utils.elementText(this.xpathFirst(this.document, "/p:LogoutResponse/a:Issuer"));
  }

  get statusCode(): string | null {
    const node = this.xpathFirst(this.document, "/p:LogoutResponse/p:Status/p:StatusCode");
    return node?.getAttribute("Value") ?? null;
  }

  get statusMessage(): string | null {
    return Utils.elementText(
      this.xpathFirst(this.document, "/p:LogoutResponse/p:Status/p:StatusMessage"),
    );
  }

  async validate(collectErrors = false): Promise<boolean> {
    this.errors = [];
    if (!this.isValidState()) return false;

    return await this.runValidations(
      [
        this.validateSuccessStatus,
        this.validateStructure,
        this.isValidInResponseTo,
        this.isValidIssuer,
        this.validateSignature,
      ],
      collectErrors,
    );
  }

  private validateSuccessStatus(): boolean {
    if (this.isSuccess()) return true;

    return this.appendError(
      Utils.statusErrorMsg(
        "The status code of the Logout Response was not Success",
        this.statusCode,
        this.statusMessage,
      ),
    );
  }

  private validateStructure(): boolean {
    return this.validateMessageStructure(
      this.document!,
      "Invalid SAML Logout Response. Not match the saml-schema-protocol-2.0.xsd",
    );
  }

  private isValidState(): boolean {
    const { settings } = this;
    if (this.response === "") return this.appendError("Blank logout response");
    if (settings == null) return this.appendError("No settings on logout response");
    if (settings.spEntityId == null) {
      return this.appendError("No spEntityId in settings of the logout response");
    }
    if (
      settings.idpCertFingerprint == null &&
      settings.idpCert == null &&
      settings.idpCertMulti == null
    ) {
      return this.appendError("No fingerprint or certificate on settings of the logout response");
    }
    return true;
  }

  private isValidInResponseTo(): boolean {
    const { matchesRequestId } = this.options;
    if (matchesRequestId == null || matchesRequestId === this.inResponseTo) return true;

    return this.appendError(
      `The InResponseTo of the Logout Response: ${this.inResponseTo ?? ""}, does not match the ID of the Logout Request sent by the SP: ${matchesRequestId}`,
    );
  }

  private isValidIssuer(): boolean {
    return this.validateMessageIssuer(this.issuer);
  }

  private validateSignature(): boolean {
    return this.validateQuerySignature("SAMLResponse", this.options, "Logout Response");
  }
}
