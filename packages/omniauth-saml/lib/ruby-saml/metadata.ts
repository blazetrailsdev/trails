import { rbFArray } from "@blazetrails/ruby-compat/array";
import { Base64 } from "@blazetrails/ruby-compat/base64";
import { CGI } from "@blazetrails/ruby-compat/cgi";
import { rtest } from "@blazetrails/ruby-compat/object";
import type { Settings } from "./settings.js";
import { Utils, type Certificate } from "./utils.js";

function element(name: string, attributes: Record<string, unknown>, content = ""): string {
  const attrs = Object.entries(attributes)
    .filter(([, value]) => value != null)
    .map(([key, value]) => ` ${key}="${text(value)}"`)
    .join("");
  return content === "" ? `<${name}${attrs}/>` : `<${name}${attrs}>${content}</${name}>`;
}

function text(value: unknown): string {
  return CGI.escapeHTML(String(value));
}

/** @noRailsEquivalent PERMANENT */
export class Metadata {
  generate(settings: Settings): string {
    const spSso = element(
      "md:SPSSODescriptor",
      {
        protocolSupportEnumeration: "urn:oasis:names:tc:SAML:2.0:protocol",
        AuthnRequestsSigned: settings.security.authnRequestsSigned,
        WantAssertionsSigned: settings.security.wantAssertionsSigned,
      },
      this.spCertificates(settings) + this.spServiceElements(settings),
    );
    const root = element(
      "md:EntityDescriptor",
      {
        "xmlns:md": "urn:oasis:names:tc:SAML:2.0:metadata",
        "xmlns:saml": settings.attributeConsumingService.isConfigured()
          ? "urn:oasis:names:tc:SAML:2.0:assertion"
          : null,
        ID: Utils.uuid(),
        entityID: settings.spEntityId,
      },
      spSso,
    );
    return `<?xml version="1.0" encoding="UTF-8"?>${root}`;
  }

  private spCertificates(settings: Settings): string {
    const certs = settings.getSpCerts();
    const signing = certs.signing.map(([cert]) => this.spCertElement(cert, "signing"));
    const encryption = rtest(settings.security.wantAssertionsEncrypted)
      ? certs.encryption.map(([cert]) => this.spCertElement(cert, "encryption"))
      : [];
    return [...signing, ...encryption].join("");
  }

  private spCertElement(cert: Certificate | null, use: string): string {
    if (cert == null) return "";

    const x509 = element("ds:X509Certificate", {}, Base64.strictEncode64(cert.toDer()));
    const keyInfo = element(
      "ds:KeyInfo",
      { "xmlns:ds": "http://www.w3.org/2000/09/xmldsig#" },
      element("ds:X509Data", {}, x509),
    );
    return element("md:KeyDescriptor", { use }, keyInfo);
  }

  private spServiceElements(settings: Settings): string {
    let elements = "";

    if (settings.singleLogoutServiceUrl != null) {
      elements += element("md:SingleLogoutService", {
        Binding: settings.singleLogoutServiceBinding,
        Location: settings.singleLogoutServiceUrl,
        ResponseLocation: settings.singleLogoutServiceUrl,
      });
    }

    if (settings.nameIdentifierFormat != null) {
      elements += element("md:NameIDFormat", {}, text(settings.nameIdentifierFormat));
    }

    if (settings.assertionConsumerServiceUrl != null) {
      elements += element("md:AssertionConsumerService", {
        Binding: settings.assertionConsumerServiceBinding,
        Location: settings.assertionConsumerServiceUrl,
        isDefault: true,
        index: 0,
      });
    }

    const service = settings.attributeConsumingService;
    if (service.isConfigured()) {
      const requested = service.attributes.map((attribute) =>
        element(
          "md:RequestedAttribute",
          {
            NameFormat: attribute.nameFormat,
            Name: attribute.name,
            FriendlyName: attribute.friendlyName,
            isRequired: rtest(attribute.isRequired),
          },
          rbFArray(attribute.attributeValue ?? null)
            .map((value) => element("saml:AttributeValue", {}, text(value)))
            .join(""),
        ),
      );
      elements += element(
        "md:AttributeConsumingService",
        { isDefault: "true", index: service.index },
        element("md:ServiceName", { "xml:lang": "en" }, text(service.name)) + requested.join(""),
      );
    }

    return elements;
  }
}
