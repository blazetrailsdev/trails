import { XML, type Node } from "@blazetrails/nokogiri";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { Base64 } from "@blazetrails/ruby-compat/base64";
import { CGI } from "@blazetrails/ruby-compat/cgi";
import { OpenSSL } from "@blazetrails/ruby-compat/openssl";
import { SecureRandom } from "@blazetrails/ruby-compat/secure-random";
import { URI } from "@blazetrails/ruby-compat/uri";
import { decrypt } from "xml-encryption";
import { SecurityDocument } from "./xml-security.js";

/** @noRailsEquivalent PERMANENT */
export type Certificate = InstanceType<typeof OpenSSL.X509.Certificate>;
/** @noRailsEquivalent PERMANENT */
export type PrivateKey = InstanceType<typeof OpenSSL.PKey.RSA>;
/** @noRailsEquivalent PERMANENT */
export type Params = Record<string, unknown>;

const SIGNATURE_ALGORITHMS: readonly string[] = [
  SecurityDocument.RSA_SHA1,
  SecurityDocument.RSA_SHA256,
  SecurityDocument.RSA_SHA384,
  SecurityDocument.RSA_SHA512,
];

/** @noRailsEquivalent PERMANENT */
export class Utils {
  static readonly BINDINGS = {
    post: "urn:oasis:names:tc:SAML:2.0:bindings:HTTP-POST",
    redirect: "urn:oasis:names:tc:SAML:2.0:bindings:HTTP-Redirect",
  };

  static isCertExpired(cert: Certificate): boolean {
    return cert.notAfter!.getTime() < Date.now();
  }

  static isCertActive(cert: Certificate): boolean {
    const now = Date.now();
    return cert.notBefore!.getTime() <= now && cert.notAfter!.getTime() >= now;
  }

  static formatCert(cert: string): string {
    // eslint-disable-next-line no-control-regex
    if (cert === "" || /[^\x00-\x7f]/.test(cert)) return cert;

    if ((cert.match(/BEGIN CERTIFICATE/g) ?? []).length > 1) {
      return (
        cert.match(/-{5}BEGIN CERTIFICATE-{5}[\n\r]?[\s\S]*?-{5}END CERTIFICATE-{5}[\n\r]?/g) ?? []
      )
        .map((c) => this.formatCert(c))
        .join("\n");
    }

    const body = cert.replace(/-{5}\s?(BEGIN|END) CERTIFICATE\s?-{5}/g, "").replace(/\s/g, "");
    return `-----BEGIN CERTIFICATE-----\n${(body.match(/.{1,64}/g) ?? []).join("\n")}\n-----END CERTIFICATE-----`;
  }

  static formatPrivateKey(key: string): string {
    if (key === "" || key.includes("\r")) return key;

    const label = key.includes("RSA PRIVATE KEY") ? "RSA PRIVATE KEY" : "PRIVATE KEY";
    const body = key
      .replace(/-{5}\s?(BEGIN|END)( RSA)? PRIVATE KEY\s?-{5}/g, "")
      .replace(/\s/g, "");
    return `-----BEGIN ${label}-----\n${(body.match(/.{1,64}/g) ?? []).join("\n")}\n-----END ${label}-----`;
  }

  static buildCertObject(cert: string | null): Certificate | null {
    if (cert == null || cert === "") return null;

    return new OpenSSL.X509.Certificate(this.formatCert(cert));
  }

  static buildPrivateKeyObject(privateKey: string | null): PrivateKey | null {
    if (privateKey == null || privateKey === "") return null;

    return new OpenSSL.PKey.RSA(this.formatPrivateKey(privateKey));
  }

  static buildQueryFromRawParts(
    type: string,
    rawData: string,
    rawRelayState: string | null,
    rawSigAlg: string,
  ): string {
    let urlString = `${type}=${rawData}`;
    if (rawRelayState != null) urlString += `&RelayState=${rawRelayState}`;
    return `${urlString}&SigAlg=${rawSigAlg}`;
  }

  static prepareRawGetParams(
    rawparams: Params | null,
    params: Params,
    lowercaseUrlEncoding = false,
  ): Params {
    rawparams = { ...rawparams };

    for (const name of ["SAMLRequest", "SAMLResponse", "RelayState", "SigAlg"]) {
      if (rawparams[name] == null && params[name] != null) {
        rawparams[name] = this.escapeRequestParam(String(params[name]), lowercaseUrlEncoding);
      }
    }

    return rawparams;
  }

  static escapeRequestParam(param: string, lowercaseUrlEncoding: boolean): string {
    const escaped = CGI.escape(param);
    if (!lowercaseUrlEncoding) return escaped;

    return escaped.replace(/%[A-Fa-f0-9]{2}/g, (match) => match.toLowerCase());
  }

  static verifySignature(
    cert: Certificate,
    sigAlg: unknown,
    signature: unknown,
    queryString: string,
  ): boolean {
    if (typeof signature !== "string" || typeof sigAlg !== "string") return false;
    if (!SIGNATURE_ALGORITHMS.includes(sigAlg)) return false;
    if (!(cert.publicKey instanceof OpenSSL.PKey.RSA)) return false;

    return cert.publicKey.verify(
      SecurityDocument.algorithm(sigAlg),
      Base64.decode64(signature),
      queryString,
    );
  }

  static async decryptMulti(encryptedNode: Node, privateKeys: PrivateKey[]): Promise<string> {
    if (privateKeys.length === 0) throw new ArgumentError("privateKeys must be specified");

    let error: unknown = null;
    for (const key of privateKeys) {
      try {
        return await this.decryptData(encryptedNode, key);
      } catch (e) {
        error ??= e;
      }
    }

    throw error;
  }

  static decryptData(encryptedNode: Node, privateKey: PrivateKey): Promise<string> {
    return new Promise((resolve, reject) => {
      decrypt(
        encryptedNode.canonicalize(XML.XML_C14N_EXCLUSIVE_1_0),
        { key: privateKey.toPem(), warnInsecureAlgorithm: false },
        (error, data) => (error ? reject(error) : resolve(data)),
      );
    });
  }

  static statusErrorMsg(
    errorMsg: string,
    rawStatusCode: string | null = null,
    statusMessage: string | null = null,
  ): string {
    if (rawStatusCode != null) {
      const printableCode = rawStatusCode
        .split(" | ")
        .map((statusCode) => statusCode.split(":").at(-1))
        .join(" => ");
      errorMsg += `, was ${printableCode}`;
    }

    if (statusMessage != null) errorMsg += ` -> ${statusMessage}`;

    return errorMsg;
  }

  static uuid(): string {
    return `_${SecureRandom.uuid()}`;
  }

  static isUriMatch(destinationUrl: string, settingsUrl: string): boolean {
    let destUri;
    let acsUri;
    try {
      destUri = URI.parse(destinationUrl);
      acsUri = URI.parse(settingsUrl);
    } catch (e) {
      if (!(e instanceof URI.InvalidURIError)) throw e;
      return destinationUrl === settingsUrl;
    }

    if (
      destUri.scheme == null ||
      acsUri.scheme == null ||
      destUri.host == null ||
      acsUri.host == null
    ) {
      return destinationUrl === settingsUrl;
    }

    return (
      destUri.scheme.toLowerCase() === acsUri.scheme.toLowerCase() &&
      destUri.host.toLowerCase() === acsUri.host.toLowerCase() &&
      destUri.path === acsUri.path &&
      destUri.query === acsUri.query
    );
  }

  static elementText(element: Node | null): string | null {
    if (element == null) return null;

    return element.children
      .toA()
      .filter((node) => node.isText() || node.isCdata())
      .map((node) => node.content)
      .join("");
  }
}
