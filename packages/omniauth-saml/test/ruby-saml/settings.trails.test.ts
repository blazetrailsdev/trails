import { readdirSync, readFileSync } from "node:fs";
import { XML } from "@blazetrails/nokogiri";
import { KeyStore } from "@blazetrails/omniauth/key-store.js";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { OpenSSL } from "@blazetrails/ruby-compat/openssl";
import { describe, expect, it } from "vitest";
import {
  authnRequestOptions,
  logoutRequestOptions,
  logoutResponseOptions,
  responseOptions,
} from "../../lib/ruby-saml/node-saml.js";
import { SamlMessage } from "../../lib/ruby-saml/saml-message.js";
import { SettingError } from "../../lib/ruby-saml/setting-error.js";
import { Settings } from "../../lib/ruby-saml/settings.js";
import { ValidationError } from "../../lib/ruby-saml/validation-error.js";
import { SecurityDocument } from "../../lib/ruby-saml/xml-security.js";
import "../helper.js";
import { EXPIRED, IDP, OTHER, SP, type KeyPair } from "../support/messages.js";

const SSO = "https://idp.example.com/sso";
const SLO = "https://idp.example.com/slo";
const BASE = { spEntityId: "sp", idpSsoServiceUrl: SSO, idpSloServiceUrl: SLO };
const REDIRECT = "urn:oasis:names:tc:SAML:2.0:bindings:HTTP-Redirect";
const POST = "urn:oasis:names:tc:SAML:2.0:bindings:HTTP-POST";

const build = (options: Record<string, unknown> = {}) => new Settings({ ...BASE, ...options });
const authn = (options: Record<string, unknown> = {}) => authnRequestOptions(build(options), "_id");
const pem = ({ key, cert }: KeyPair) => ({
  privateKey: key.toPem(),
  certificate: cert.toPem(),
});

describe("OneLogin::RubySaml::Settings", () => {
  describe("a mapped option", () => {
    it("idpSsoServiceUrl", () => {
      expect(authn().entryPoint).toBe(SSO);
      expect(authn({ idpSsoServiceUrl: null, idpSsoTargetUrl: "https://old" }).entryPoint).toBe(
        "https://old",
      );
      expect(() => authn({ idpSsoServiceUrl: null })).toThrow(SettingError);
    });

    it("idpSloServiceUrl and idpSloResponseServiceUrl", () => {
      const urls = (options: Record<string, unknown>) => [
        logoutRequestOptions(build(options), "_id").logoutUrl,
        logoutResponseOptions(build(options), "_id").logoutUrl,
      ];
      expect(urls({})).toEqual([SLO, SLO]);
      expect(urls({ idpSloServiceUrl: null, idpSloTargetUrl: "https://old" })).toEqual([
        "https://old",
        "https://old",
      ]);
      expect(urls({ idpSloResponseServiceUrl: "https://answer" })).toEqual([SLO, "https://answer"]);
      expect(() => urls({ idpSloServiceUrl: null })).toThrow(SettingError);
    });

    it("spEntityId", () => {
      expect(authn().issuer).toBe("sp");
      expect(authn({ spEntityId: null, issuer: "old" }).issuer).toBe("old");
      const assertionConsumerServiceUrl = "https://sp/callback";
      expect(authn({ spEntityId: null, assertionConsumerServiceUrl }).issuer).toBe(
        assertionConsumerServiceUrl,
      );
      expect(() => authn({ spEntityId: null })).toThrow(SettingError);
    });

    it("assertionConsumerServiceUrl", () => {
      expect(authn({ assertionConsumerServiceUrl: "https://sp/callback" })).toMatchObject({
        callbackUrl: "https://sp/callback",
        disableRequestAcsUrl: false,
      });
      expect(authn().disableRequestAcsUrl).toBe(true);
      expect(authn({ assertionConsumerServiceUrl: "" }).disableRequestAcsUrl).toBe(true);
    });

    it("idpCert and idpCertMulti.signing", () => {
      const bare = IDP.cert.toPem().replace(/-----.*?-----|\s/g, "");
      for (const idpCert of [IDP.cert.toPem(), bare]) {
        const settings = build({ idpCert });
        const { idpCert: mapped } = responseOptions(
          settings,
          settings.getIdpSigningCerts(),
          false,
          null,
        );
        expect(mapped).toEqual([IDP.cert.toPem()]);
      }
      const settings = build({
        idpCert: SP.cert.toPem(),
        idpCertMulti: { signing: [IDP.cert.toPem(), OTHER.cert.toPem()] },
      });
      expect(responseOptions(settings, settings.getIdpSigningCerts(), true, null).idpCert).toEqual([
        IDP.cert.toPem(),
        OTHER.cert.toPem(),
      ]);
    });

    it("privateKey, certificate and spCertMulti", () => {
      const security = { authnRequestsSigned: true };
      const { privateKey, certificate } = pem(SP);
      const pair = { certificate, privateKey };
      for (const keys of [pair, { spCertMulti: { signing: [pair], encryption: [pair, pair] } }]) {
        const mapped = authn({ ...keys, security });
        expect(mapped).toMatchObject({ privateKey, publicCert: certificate });
        const settings = build(keys);
        const decryptionKeys = settings.getSpDecryptionKeys();
        expect(decryptionKeys.map((key) => key.toPem())).toEqual([privateKey]);
        expect(responseOptions(settings, [], false, decryptionKeys[0]).decryptionPvk).toBe(
          privateKey,
        );
      }
      const short = { cert: certificate, key: privateKey };
      expect(authn({ spCertMulti: { signing: [short] }, security }).privateKey).toBe(privateKey);
      expect(() => build({ ...pair, spCertMulti: { signing: [pair] } }).getSpCerts()).toThrow(
        /^Cannot specify both spCertMulti and/,
      );
    });

    it("spCertMulti, whose pairs are checked when they are read", () => {
      const { certificate } = pem(SP);
      for (const [encryption, message] of [
        [{ certificate }, "spCertMulti encryption node must be an Array of Hashes"],
        [
          [{ certificate }],
          "spCertMulti encryption node Hashes must specify keys certificate and privateKey",
        ],
      ]) {
        const settings = build({ spCertMulti: { encryption } });
        expect(() => settings.getSpDecryptionKeys()).toThrow(new ArgumentError(message as string));
      }
      for (const encryption of [null, [], {}]) {
        expect(build({ spCertMulti: { encryption } }).getSpDecryptionKeys()).toEqual([]);
      }
    });

    it("nameIdentifierFormat, and not spNameQualifier", () => {
      const options = authn({ nameIdentifierFormat: "f", spNameQualifier: "q" });
      expect(options.identifierFormat).toBe("f");
      expect(options).not.toHaveProperty("spNameQualifier");
      expect(authn().identifierFormat).toBeNull();
    });

    it("passive, forceAuthn and attributesIndex", () => {
      expect(authn()).toMatchObject({ passive: false, forceAuthn: false });
      expect(authn()).not.toHaveProperty("attributeConsumingServiceIndex");
      expect(authn({ passive: true, forceAuthn: true, attributesIndex: 0 })).toMatchObject({
        passive: true,
        forceAuthn: true,
        attributeConsumingServiceIndex: "0",
      });
    });

    it("authnContext and authnContextComparison", () => {
      expect(authn().disableRequestedAuthnContext).toBe(true);
      expect(authn({ authnContext: "a" })).toMatchObject({
        authnContext: ["a"],
        racComparison: "exact",
      });
      expect(authn({ authnContext: ["a", "b"], authnContextComparison: "minimum" })).toMatchObject({
        authnContext: ["a", "b"],
        racComparison: "minimum",
      });
    });

    it("compressRequest", () => {
      expect(authn().skipRequestCompression).toBe(false);
      expect(authn({ compressRequest: false }).skipRequestCompression).toBe(true);
      const settings = build({ compressRequest: false });
      expect(logoutResponseOptions(settings, "_id").skipRequestCompression).toBe(false);
    });

    it("security.digestMethod and security.signatureMethod", () => {
      const { privateKey } = pem(SP);
      const algorithms = (security: object) => {
        const mapped = authn({ privateKey, security: { authnRequestsSigned: true, ...security } });
        return [mapped.signatureAlgorithm, mapped.digestAlgorithm];
      };
      const { RSA_SHA1, RSA_SHA256, RSA_SHA512, SHA1, SHA256, SHA512 } = SecurityDocument;
      expect(algorithms({})).toEqual(["sha1", "sha1"]);
      expect(algorithms({ signatureMethod: RSA_SHA1, digestMethod: SHA1 })).toEqual([
        "sha1",
        "sha1",
      ]);
      expect(algorithms({ signatureMethod: RSA_SHA256, digestMethod: SHA256 })).toEqual([
        "sha256",
        "sha256",
      ]);
      expect(algorithms({ signatureMethod: RSA_SHA512, digestMethod: SHA512 })).toEqual([
        "sha512",
        "sha512",
      ]);
    });

    it("security.wantAssertionsSigned", () => {
      const wanted = (security: object) =>
        responseOptions(build({ security }), [], false, null).wantAssertionsSigned;
      expect([wanted({}), wanted({ wantAssertionsSigned: true })]).toEqual([false, true]);
    });
  });

  describe("an unsupported option raises", () => {
    const signs = [
      { authnRequestsSigned: true },
      { logoutRequestsSigned: true },
      { logoutResponsesSigned: true },
    ];

    it.each<[string, Record<string, unknown>]>([
      ["nameIdentifierValueRequested", { nameIdentifierValueRequested: "n" }],
      ["authnContextDeclRef", { authnContextDeclRef: "d" }],
      ["protocolBinding", { protocolBinding: "redirect" }],
      ["assertionConsumerServiceBinding", { assertionConsumerServiceBinding: REDIRECT }],
      ["idpSsoServiceBinding", { idpSsoServiceBinding: "post", security: signs[0] }],
      ["idpSloServiceBinding", { idpSloServiceBinding: POST, security: signs[1] }],
      ["idpSloServiceBinding", { idpSloServiceBinding: ":post", security: signs[2] }],
      ...signs.map((sign): [string, Record<string, unknown>] => [
        "security.embedSign",
        { security: { embedSign: true, ...sign } },
      ]),
      ["compressResponse", { compressResponse: false }],
      ["checkMalformedDoc", { checkMalformedDoc: false }],
      ["security.metadataSigned", { security: { metadataSigned: true } }],
      ["security.digestMethod", { security: { digestMethod: SecurityDocument.SHA384 } }],
      ["security.digestMethod", { security: { digestMethod: "sha256" } }],
      ["security.signatureMethod", { security: { signatureMethod: SecurityDocument.RSA_SHA384 } }],
      ["security.signatureMethod", { security: { signatureMethod: "sha999" } }],
    ])("%s", (name, options) => {
      expect(() => build(options)).toThrow(SettingError);
      expect(() => build(options)).toThrow(`Unsupported setting ${name}: `);
    });

    it("only where the value is the unsupported one", () => {
      for (const options of [
        { protocolBinding: POST, assertionConsumerServiceBinding: "post" },
        { idpSsoServiceBinding: "post", idpSloServiceBinding: "post" },
        { idpSsoServiceBinding: "post", security: { logoutRequestsSigned: true } },
        { security: { embedSign: true } },
        { doubleQuoteXmlAttributeValues: true, idpAttributeNames: ["a"], validUntil: "2030" },
      ]) {
        expect(() => build(options)).not.toThrow();
      }
    });
  });

  it("ignores a name it does not know", () => {
    const settings = build({ bogus: 1, constructor: 1, getIdpCert: 1, attributes: 2 });
    expect(settings).not.toHaveProperty("bogus");
    expect(settings.getIdpCert).toBeTypeOf("function");
  });

  it("reads the options of a strategy", () => {
    const store = new KeyStore({
      ...BASE,
      security: { wantNameId: true },
      idpCertMulti: { signing: [IDP.cert.toPem()] },
    });
    const settings = new Settings(store);
    expect(settings.security).toEqual({ wantNameId: true });
    expect(settings.getIdpSigningCerts()).toHaveLength(1);
  });

  it("replaces the security defaults with the hash given", () => {
    expect(build().security).toEqual(Settings.DEFAULTS.security);
    expect(build({ security: { wantNameId: true } }).security).toEqual({ wantNameId: true });
  });

  it("passes the private key only to the message that is signed", () => {
    const { privateKey } = pem(SP);
    const signed = (security: object) => {
      const settings = build({ privateKey, security });
      return [
        authnRequestOptions(settings, "_id"),
        logoutRequestOptions(settings, "_id"),
        logoutResponseOptions(settings, "_id"),
        responseOptions(settings, [], false, null),
      ].map((options) => "privateKey" in options);
    };
    expect(signed({})).toEqual([false, false, false, false]);
    expect(signed({ authnRequestsSigned: true })).toEqual([true, false, false, false]);
    expect(signed({ logoutRequestsSigned: true })).toEqual([false, true, false, false]);
    expect(signed({ logoutResponsesSigned: true })).toEqual([false, false, true, false]);
  });

  describe("security.checkSpCertExpiration", () => {
    const security = { checkSpCertExpiration: true, authnRequestsSigned: true };
    const both = { signing: [pem(EXPIRED), pem(SP)] };

    it("skips an expired certificate", () => {
      expect(authn({ spCertMulti: both, security }).privateKey).toBe(SP.key.toPem());
    });

    it("skips the key of an expired encryption certificate", () => {
      const spCertMulti = { encryption: [pem(EXPIRED), pem(SP), pem(OTHER)] };
      const keys = build({ spCertMulti, security }).getSpDecryptionKeys();
      expect(keys.map((key) => key.toPem())).toEqual([SP.key.toPem(), OTHER.key.toPem()]);
    });

    it("raises when none is left", () => {
      const expired = { spCertMulti: { signing: [pem(EXPIRED)] }, security };
      expect(() => authn(expired)).toThrow(new ValidationError("The SP certificate expired."));
      expect(() => authn({ ...pem(EXPIRED), security })).toThrow("The SP certificate expired.");
    });

    it("raises for a message that is not signed too", () => {
      const expired = { ...pem(EXPIRED), security: { checkSpCertExpiration: true } };
      expect(() => authn(expired)).toThrow("The SP certificate expired.");
      expect(() => logoutRequestOptions(build(expired), "_id")).toThrow(ValidationError);
      expect(() => logoutResponseOptions(build(expired), "_id")).toThrow(ValidationError);
    });

    it("is off by default", () => {
      const signs = { authnRequestsSigned: true };
      expect(authn({ spCertMulti: both, security: signs }).privateKey).toBe(EXPIRED.key.toPem());
    });
  });
});

describe("the schema files", () => {
  const shipped = new URL("../../lib/ruby-saml/schemas/", import.meta.url);
  const fixtures = new URL("../fixtures/schemas/", import.meta.url);

  const xsds = [shipped, fixtures].flatMap((directory) =>
    readdirSync(directory).map((name) => ({
      name,
      xsd: readFileSync(new URL(name, directory)),
    })),
  );
  const isOasis = ({ name }: { name: string }) => name.startsWith("saml-");

  it("are ruby-saml's own from OASIS", () => {
    const assertion = "08e0ca7c3eb68c2e8b8d36f038e8c1f4b9e88d6a3b8633e48475dd56762d1717";
    const digests = xsds
      .filter(isOasis)
      .map(({ name, xsd }) => [name, OpenSSL.Digest.SHA256.hexdigest(xsd)]);
    expect(digests.sort()).toEqual([
      ["saml-schema-assertion-2.0.xsd", assertion],
      ["saml-schema-assertion-2.0.xsd", assertion],
      [
        "saml-schema-metadata-2.0.xsd",
        "85a51fab6bc4dbf707edcf5e0bceb002b6e58c71be11bac97d07a4e59a0a5173",
      ],
      [
        "saml-schema-protocol-2.0.xsd",
        "68339b6f6d45a89a5f8bfa133e07640be2479041e8d61071527fc913bc027c8a",
      ],
    ]);
  });

  it("are one line each from the W3C", () => {
    for (const { xsd } of xsds.filter((file) => !isOasis(file))) {
      expect(xsd.toString()).toMatch(/^<[^\n]*>\n$/);
    }
    expect(readdirSync(shipped)).toHaveLength(4);
    expect(readdirSync(fixtures)).toHaveLength(5);
  });

  it("compile", () => {
    expect(SamlMessage.schema().errors).toEqual([]);
    expect(SamlMessage.schema()).toBeInstanceOf(XML.Schema);
  });
});
