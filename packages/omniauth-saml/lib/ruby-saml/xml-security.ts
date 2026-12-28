import { XML, type Document } from "@blazetrails/nokogiri";
import type { DigestClass } from "@blazetrails/ruby-compat/digest";
import { OpenSSL } from "@blazetrails/ruby-compat/openssl";
import { ValidationError } from "./validation-error.js";

/** @noRailsEquivalent PERMANENT */
export class BaseDocument {
  static readonly DSIG = "http://www.w3.org/2000/09/xmldsig#";

  static safeLoadXml(document: string): Document {
    const dangerous = "XML load failed: Dangerous XML detected. No Doctype nodes allowed";
    if (document.includes("<!DOCTYPE")) throw new ValidationError(dangerous);

    let xml: Document;
    try {
      const { STRICT, NONET } = XML.ParseOptions;
      xml = XML(document, null, "UTF-8", STRICT | NONET);
    } catch (e) {
      if (!(e instanceof XML.SyntaxError)) throw e;
      throw new ValidationError(
        `XML load failed: There were XML errors when parsing: ${e.message}`,
      );
    }

    if (xml.internalSubset != null) throw new ValidationError(dangerous);
    if (xml.root == null) throw new ValidationError("XML load failed: The document is empty");
    return xml;
  }

  static algorithm(algorithm: string | null): DigestClass {
    switch (Number(/(?:rsa-)?sha(\d+)$/i.exec(algorithm ?? "")?.[1])) {
      case 256:
        return OpenSSL.Digest.SHA256;
      case 384:
        return OpenSSL.Digest.SHA384;
      case 512:
        return OpenSSL.Digest.SHA512;
      default:
        return OpenSSL.Digest.SHA1;
    }
  }
}

/** @noRailsEquivalent PERMANENT */
export class SecurityDocument extends BaseDocument {
  static readonly RSA_SHA1 = "http://www.w3.org/2000/09/xmldsig#rsa-sha1";
  static readonly RSA_SHA256 = "http://www.w3.org/2001/04/xmldsig-more#rsa-sha256";
  static readonly RSA_SHA384 = "http://www.w3.org/2001/04/xmldsig-more#rsa-sha384";
  static readonly RSA_SHA512 = "http://www.w3.org/2001/04/xmldsig-more#rsa-sha512";
  static readonly SHA1 = "http://www.w3.org/2000/09/xmldsig#sha1";
  static readonly SHA256 = "http://www.w3.org/2001/04/xmlenc#sha256";
  static readonly SHA384 = "http://www.w3.org/2001/04/xmldsig-more#sha384";
  static readonly SHA512 = "http://www.w3.org/2001/04/xmlenc#sha512";
}

/** @noRailsEquivalent PERMANENT */
export class SignedDocument extends SecurityDocument {
  readonly document: Document;

  constructor(response: string) {
    super();
    this.document = BaseDocument.safeLoadXml(response);
  }
}
