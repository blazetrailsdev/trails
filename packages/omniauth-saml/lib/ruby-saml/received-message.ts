import type { Document, Node } from "@blazetrails/nokogiri";
import { CGI } from "@blazetrails/ruby-compat/cgi";
import { rtest } from "@blazetrails/ruby-compat/object";
import { SamlMessage } from "./saml-message.js";
import type { Settings } from "./settings.js";
import { Utils, type Params } from "./utils.js";
import { ValidationError } from "./validation-error.js";
import { BaseDocument } from "./xml-security.js";

type Validation = () => boolean | Promise<boolean>;

/** @noRailsEquivalent PERMANENT */
export interface QueryOptions {
  getParams?: Params | null;
  rawGetParams?: Params | null;
}

/** @noRailsEquivalent PERMANENT */
export abstract class ReceivedMessage extends SamlMessage {
  errors: string[] = [];
  soft = true;

  constructor(readonly settings: Settings | null) {
    super();
    if (settings?.soft != null) this.soft = settings.soft;
  }

  protected appendError(errorMsg: string): false {
    this.errors.push(errorMsg);
    if (!this.soft) throw new ValidationError(errorMsg);
    return false;
  }

  protected async runValidations(
    validations: Validation[],
    collectErrors: boolean,
  ): Promise<boolean> {
    if (!collectErrors) {
      for (const validation of validations) {
        if (!(await validation.call(this))) return false;
      }
      return true;
    }

    for (const validation of validations) await validation.call(this);
    return this.errors.length === 0;
  }

  protected parseTime(node: Node | null, attribute: string): Date | null {
    const value = node?.getAttribute(attribute);
    if (value == null || value === "") return null;

    const time = new Date(value);
    if (Number.isNaN(time.getTime())) {
      throw new ValidationError(`${attribute} is not a valid time: ${value}`);
    }
    return time;
  }

  protected formatTime(time: Date): string {
    return time.toISOString().replace("T", " ").replace(/\..*/, " UTC");
  }

  protected allowedClockDrift(allowedClockDrift: unknown): number {
    const drift = Math.abs(Number(allowedClockDrift ?? 0));
    if (Number.isNaN(drift)) {
      throw new ValidationError(`allowedClockDrift is not a number: ${String(allowedClockDrift)}`);
    }
    return drift + Number.EPSILON;
  }

  protected formatDrift(sign: "+" | "-", drift: number): string {
    return ` ${sign} ${Math.ceil(drift)}s`;
  }

  protected decryptNameid(encryptedIdNode: Node): Promise<Node> {
    return this.decryptElement(encryptedIdNode, "NameID", /(.*<\/(\w+:)?NameID>)/s);
  }

  protected async decryptElement(encryptNode: Node, name: string, regexp: RegExp): Promise<Node> {
    const privateKeys = this.settings?.getSpDecryptionKeys() ?? [];
    if (privateKeys.length === 0) {
      throw new ValidationError(
        `An ${encryptNode.name} found and no SP private key found on the settings to decrypt it`,
      );
    }

    const nodeHeader =
      encryptNode.name === "EncryptedAttribute"
        ? '<node xmlns:saml="urn:oasis:names:tc:SAML:2.0:assertion" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">'
        : '<node xmlns:saml="urn:oasis:names:tc:SAML:2.0:assertion">';

    let element: Node | null = null;
    try {
      const elemPlaintext = regexp.exec(await Utils.decryptMulti(encryptNode, privateKeys))?.[0];
      const { root } = BaseDocument.safeLoadXml(`${nodeHeader}${elemPlaintext ?? ""}</node>`);
      const elements = this.xpathMatch(root, "./*");
      if (elements.length === 1) element = this.xpathFirst(root, `./a:${name}`);
    } catch {
      element = null;
    }
    if (element == null) {
      throw new ValidationError(`The ${encryptNode.name} could not be decrypted`);
    }
    return element;
  }

  protected validateMessageStructure(document: Document, errorMsg: string): boolean {
    if (!this.isValidSaml(document, this.soft)) return this.appendError(errorMsg);
    return true;
  }

  protected validateMessageIssuer(issuer: string | null): boolean {
    const idpEntityId = this.settings?.idpEntityId;
    if (idpEntityId == null || issuer == null) return true;

    if (!Utils.isUriMatch(issuer, idpEntityId)) {
      return this.appendError(
        `Doesn't match the issuer, expected: <${idpEntityId}>, but was: <${issuer}>`,
      );
    }
    return true;
  }

  protected validateQuerySignature(
    type: "SAMLRequest" | "SAMLResponse",
    options: QueryOptions,
    message: string,
  ): boolean {
    const getParams = options.getParams;
    if (getParams == null || !Object.hasOwn(getParams, "Signature")) return true;

    const settings = this.settings!;
    const rawGetParams = Utils.prepareRawGetParams(
      options.rawGetParams ?? null,
      getParams,
      rtest(settings.security.lowercaseUrlEncoding),
    );
    const sigAlg =
      getParams["SigAlg"] ??
      (rawGetParams["SigAlg"] == null ? null : CGI.unescape(String(rawGetParams["SigAlg"])));

    const idpCerts = settings.getIdpSigningCerts();
    if (idpCerts.length === 0) {
      return this.appendError(`No certificate on settings to verify the Signature on ${message}`);
    }

    const queryString = Utils.buildQueryFromRawParts(
      type,
      String(rawGetParams[type]),
      rawGetParams["RelayState"] == null ? null : String(rawGetParams["RelayState"]),
      String(rawGetParams["SigAlg"]),
    );
    const idpCert = idpCerts.find((cert) =>
      Utils.verifySignature(cert, sigAlg, getParams["Signature"], queryString),
    );
    if (idpCert === undefined) return this.appendError(`Invalid Signature on ${message}`);

    if (rtest(settings.security.checkIdpCertExpiration) && Utils.isCertExpired(idpCert)) {
      return this.appendError("IdP x509 certificate expired");
    }
    return true;
  }
}
