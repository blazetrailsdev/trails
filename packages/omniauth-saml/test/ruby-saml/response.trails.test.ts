import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { Base64 } from "@blazetrails/ruby-compat/base64";
import { OpenSSL } from "@blazetrails/ruby-compat/openssl";
import { Zlib } from "@blazetrails/ruby-compat/zlib";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Response, type ResponseOptions } from "../../lib/ruby-saml/response.js";
import { Settings } from "../../lib/ruby-saml/settings.js";
import { Utils } from "../../lib/ruby-saml/utils.js";
import { ValidationError } from "../../lib/ruby-saml/validation-error.js";
import { BaseDocument, SecurityDocument } from "../../lib/ruby-saml/xml-security.js";
import { loadXml, readXml } from "../helper.js";
import {
  ACS_URL,
  EXPIRED,
  IDP,
  IDP_ENTITY_ID,
  NAME_ID,
  OTHER,
  SP,
  SP_ENTITY_ID,
  assertion,
  at,
  attribute,
  confirmation,
  encode,
  encryptAssertion,
  encryptElement,
  fingerprint,
  keyPair,
  response,
  rubySaml,
  sign,
  value,
  type AssertionParts,
  type ResponseParts,
} from "../support/messages.js";

const BASE = {
  idpCert: IDP.cert.toPem(),
  spEntityId: SP_ENTITY_ID,
  assertionConsumerServiceUrl: ACS_URL,
};

const receive = (
  message: string,
  settings: Record<string, unknown> = {},
  options: ResponseOptions = {},
): Response =>
  new Response(message, { ...options, settings: new Settings({ ...BASE, ...settings }) });

async function errorsOf(...args: Parameters<typeof receive>): Promise<string[]> {
  const received = receive(...args);
  expect(await received.isValid()).toBe(false);
  expect(() => received.nameId).toThrow(ValidationError);
  expect(() => received.sessionindex).toThrow(ValidationError);
  expect(received.attributes.all()).toEqual({});
  return received.errors;
}

async function accept(...args: Parameters<typeof receive>): Promise<Response> {
  const received = receive(...args);
  expect([await received.isValid(), received.errors]).toEqual([true, []]);
  return received;
}

const signed = (parts: AssertionParts = {}, outer: ResponseParts = {}): string =>
  encode(response({ ...outer, body: sign(assertion(parts)) }));

const INVALID_SIGNATURE = /^Invalid Signature on SAML Response \(/;
const STRUCTURE = "Invalid SAML Response. Not match the saml-schema-protocol-2.0.xsd";

describe("the signature of a response", () => {
  it("accepts one on the Response, on the Assertion, and on both", async () => {
    const onAssertion = response({ body: sign(assertion()) });
    for (const xml of [sign(response(), "Response"), onAssertion, sign(onAssertion, "Response")]) {
      expect((await accept(encode(xml))).nameId).toBe(NAME_ID);
    }
  });

  it("rejects an unsigned response", async () => {
    expect(await errorsOf(encode(response()))).toEqual([
      "Found an unexpected number of Signature Element. SAML Response rejected",
    ]);
  });

  it.each(["Response", "Assertion"] as const)("rejects an edited %s", async (element) => {
    const xml =
      element === "Response" ? sign(response(), element) : response({ body: sign(assertion()) });
    const edited = xml.replace(`>${NAME_ID}<`, ">admin@example.com<");
    expect(await errorsOf(encode(edited))).toEqual([expect.stringMatching(INVALID_SIGNATURE)]);
  });

  it("rejects one made with another key, embedded certificate or not", async () => {
    const forged = { key: OTHER.key, cert: IDP.cert };
    for (const embedCert of [true, false]) {
      const xml = response({ body: sign(assertion(), "Assertion", forged, { embedCert }) });
      expect(await errorsOf(encode(xml))).toEqual([expect.stringMatching(INVALID_SIGNATURE)]);
    }
    const xml = response({ body: sign(assertion(), "Assertion", OTHER) });
    expect(await errorsOf(encode(xml))).toEqual(["Fingerprint mismatch"]);
  });

  it("rejects a broken Response signature around a good Assertion signature", async () => {
    const xml = sign(response({ body: sign(assertion()) }), "Response").replace(
      'InResponseTo="_request">',
      'InResponseTo="_other">',
    );
    expect(await errorsOf(encode(xml))).toEqual([expect.stringMatching(INVALID_SIGNATURE)]);
  });

  it("needs one on the Assertion with wantAssertionsSigned", async () => {
    const security = { wantAssertionsSigned: true };
    await accept(signed(), { security });
    expect(await errorsOf(encode(sign(response(), "Response")), { security })).toEqual([
      "The Assertion of the Response is not signed and the SP requires it",
    ]);
    const forged = sign(assertion(), "Assertion", OTHER);
    const both = encode(sign(response({ body: forged }), "Response"));
    await accept(both);
    expect(await errorsOf(both, { security })).toEqual([expect.stringMatching(INVALID_SIGNATURE)]);
  });

  it.each([1, 256, 512])("accepts RSA with SHA-%i", async (bits) => {
    await accept(encode(response({ body: sign(assertion(), "Assertion", IDP, { bits }) })));
  });

  it("is checked whatever is skipped", async () => {
    const skipped = Object.fromEntries(
      Response.AVAILABLE_OPTIONS.filter((name) => name.startsWith("skip")).map((n) => [n, true]),
    );
    const forged = { key: OTHER.key, cert: IDP.cert };
    const xml = response({ body: sign(assertion(), "Assertion", forged) });
    expect(await errorsOf(encode(xml), {}, skipped)).toEqual([
      expect.stringMatching(INVALID_SIGNATURE),
    ]);
    expect(await errorsOf(encode(response()), {}, skipped)).toHaveLength(1);
  });

  describe("on the gem's fixtures", () => {
    const settings = {
      idpCert: null,
      spEntityId: null,
      assertionConsumerServiceUrl: "http://localhost:9080/auth/saml/callback",
      idpCertFingerprint: "C1:59:74:2B:E8:0C:6C:A9:41:0F:6E:83:F6:D1:52:25:45:58:89:FB",
    };

    beforeEach(() => {
      vi.useFakeTimers({ toFake: ["Date"], now: Date.UTC(2012, 10, 8, 20, 40, 0) });
    });

    afterEach(() => {
      vi.useRealTimers();
    });

    it.each(["digest_mismatch", "invalid_signature"])("rejects %s", async (file) => {
      expect(await errorsOf(loadXml(file), settings)).toEqual([
        expect.stringMatching(INVALID_SIGNATURE),
      ]);
    });

    it.each(["example_response", "custom_attributes"])("accepts %s", async (file) => {
      await accept(loadXml(file), settings);
    });

    it("gets past it with no_name_id", async () => {
      vi.setSystemTime(Date.UTC(2012, 10, 8, 23, 55, 0));
      expect(await errorsOf(loadXml("no_name_id"), settings)).toEqual([
        expect.not.stringMatching(INVALID_SIGNATURE),
      ]);
    });
  });
});

describe("signature wrapping", () => {
  const forged = (id: string) => assertion({ id, nameId: "<saml:NameID>admin</saml:NameID>" });

  it("rejects a forged sibling assertion", async () => {
    for (const body of [forged("_forged") + sign(assertion()), sign(assertion()) + forged("_f")]) {
      expect(await errorsOf(encode(response({ body })))).toEqual([
        "SAML Response must contain 1 assertion",
      ]);
    }
  });

  it("rejects the signed assertion moved into another element", async () => {
    const status = `<samlp:Status><samlp:StatusCode Value="urn:oasis:names:tc:SAML:2.0:status:Success"/><samlp:StatusDetail>${sign(assertion())}</samlp:StatusDetail></samlp:Status>`;
    expect(await errorsOf(encode(response({ status, body: "" })))).toEqual([
      expect.stringMatching(/^Invalid Signature on SAML Response/),
    ]);
    expect(await errorsOf(encode(response({ status, body: forged("_forged") })))).toEqual([
      "SAML Response must contain 1 assertion",
    ]);
  });

  it("rejects a signature copied onto a forged assertion", async () => {
    const signature = /<ds:Signature.*<\/ds:Signature>/s.exec(sign(assertion()))![0];
    for (const [id, message] of [
      ["_assertion", INVALID_SIGNATURE],
      ["_forged", /^Found an invalid Signed Element\. SAML Response rejected$/],
    ] as const) {
      const body = forged(id).replace("</saml:Issuer>", `</saml:Issuer>${signature}`);
      expect(await errorsOf(encode(response({ body })))).toEqual([expect.stringMatching(message)]);
    }
  });

  it("rejects a signature on any other element", async () => {
    const signature = /<ds:Signature.*<\/ds:Signature>/s.exec(sign(assertion()))![0];
    const attributes = `<saml:AttributeStatement>${attribute("a", value(signature))}</saml:AttributeStatement>`;
    expect(await errorsOf(signed({ attributes }))).toEqual([
      "Invalid Signature Element 'AttributeValue'. SAML Response rejected",
    ]);
  });

  it.each([
    ["response_wrapped", "Invalid Signature Element 'EntityDescriptor'. SAML Response rejected"],
    ["response_assertion_wrapped", "SAML Response must contain 1 assertion"],
    ["signature_wrapping_attack", "SAML Response must contain 1 assertion"],
    ["encrypted_new_attack", "Found an invalid Signed Element. SAML Response rejected"],
    ["multiple_signed", "Duplicated ID. SAML Response rejected"],
  ])("rejects ruby-saml's %s", async (file, message) => {
    const encoded = rubySaml(`${file}.xml.base64`);
    const embedded = /X509Certificate>([^<]+)</.exec(
      new TextDecoder().decode(Base64.decode64(encoded)),
    )![1];
    expect(await errorsOf(encoded, { idpCert: embedded })).toEqual([message]);
  });

  it("rejects ruby-saml's response_with_concealed_signed_assertion", async () => {
    const xml = rubySaml("response_with_concealed_signed_assertion.xml");
    const idpCert = /X509Certificate>([^<]+)</.exec(xml)![1];
    expect(await errorsOf(encode(xml), { idpCert })).toEqual([
      "SAML Response must contain 1 assertion",
    ]);
  });
});

describe("the certificate of the identity provider", () => {
  it("is any of idpCertMulti.signing", async () => {
    const signing = [OTHER.cert.toPem(), IDP.cert.toPem()];
    await accept(signed(), { idpCert: null, idpCertMulti: { signing } });
    expect(await errorsOf(signed(), { idpCertMulti: { signing: [OTHER.cert.toPem()] } })).toEqual([
      "Certificate of the Signature element does not match provided certificate",
    ]);
  });

  it("is never the embedded one on its own", async () => {
    const without = { idpCert: null };
    expect(await errorsOf(signed(), without)).toEqual([
      "No fingerprint or certificate on settings",
    ]);
    for (const settings of [
      { idpCert: "" },
      { idpCert: null, idpCertFingerprint: "" },
      { idpCert: null, idpCertMulti: { signing: [] } },
      { idpCert: null, idpCertMulti: { encryption: [IDP.cert.toPem()] } },
    ]) {
      expect(await errorsOf(signed(), settings)).toEqual([
        "No fingerprint or certificate on settings",
      ]);
    }
  });

  it.each([
    [SecurityDocument.SHA1, OpenSSL.Digest.SHA1],
    [SecurityDocument.SHA256, OpenSSL.Digest.SHA256],
    [SecurityDocument.SHA384, OpenSSL.Digest.SHA384],
    [SecurityDocument.SHA512, OpenSSL.Digest.SHA512],
  ])("is compared by fingerprint with %s", async (idpCertFingerprintAlgorithm, digest) => {
    const settings = { idpCert: null, idpCertFingerprintAlgorithm };
    const right = { ...settings, idpCertFingerprint: fingerprint(IDP, digest) };
    await accept(signed(), right);
    await accept(encode(sign(response(), "Response")), right);
    const wrong = { ...settings, idpCertFingerprint: fingerprint(OTHER, digest) };
    expect(await errorsOf(signed(), wrong)).toEqual(["Fingerprint mismatch"]);
  });

  it("compared by fingerprint is the one that verifies", async () => {
    const settings = { idpCert: null, idpCertFingerprint: fingerprint(IDP) };
    const body = sign(assertion(), "Assertion", { key: OTHER.key, cert: IDP.cert });
    expect(await errorsOf(encode(response({ body })), settings)).toEqual([
      expect.stringMatching(INVALID_SIGNATURE),
    ]);
    const stuffed = sign(response({ body: sign(assertion()) }), "Response", OTHER);
    expect(await errorsOf(encode(stuffed), settings)).toEqual(["Fingerprint mismatch"]);
    const bare = sign(assertion(), "Assertion", IDP, { embedCert: false });
    expect(await errorsOf(encode(response({ body: bare })), settings)).toEqual([
      "Certificate element missing in response (ds:X509Certificate) and not cert provided at settings",
    ]);
  });

  it("must match the fingerprint too when both are given", async () => {
    const idpCertFingerprint = fingerprint(OTHER);
    const message = signed();
    await accept(message, { idpCertFingerprint: fingerprint(IDP) });
    expect(await errorsOf(message, { idpCertFingerprint })).toEqual(["Fingerprint mismatch"]);
    expect(await errorsOf(message, { idpCert: OTHER.cert.toPem(), idpCertFingerprint })).toEqual([
      "Fingerprint mismatch",
    ]);
    const hidden = encode(response({ body: await encryptAssertion(sign(assertion())) }));
    const privateKey = SP.key.toPem();
    await accept(hidden, { privateKey, idpCertFingerprint: fingerprint(IDP) });
    expect(await errorsOf(hidden, { privateKey, idpCertFingerprint })).toEqual([
      "Fingerprint mismatch",
    ]);
    const bare = sign(assertion(), "Assertion", IDP, { embedCert: false });
    await accept(encode(response({ body: bare })), { idpCertFingerprint });
    const idpCertMulti = { signing: [IDP.cert.toPem()] };
    await accept(message, { idpCertMulti, idpCertFingerprint });
  });

  it("is compared by fingerprint inside an EncryptedAssertion", async () => {
    const privateKey = SP.key.toPem();
    const hidden = async (...args: Parameters<typeof sign>) =>
      encode(response({ body: await encryptAssertion(sign(...args)) }));
    const settings = { idpCert: null, idpCertFingerprint: fingerprint(IDP), privateKey };
    expect((await accept(await hidden(assertion()), settings)).nameId).toBe(NAME_ID);
    expect(await errorsOf(await hidden(assertion(), "Assertion", OTHER), settings)).toEqual([
      "Fingerprint mismatch",
    ]);
    const forger = { key: OTHER.key, cert: IDP.cert };
    expect(await errorsOf(await hidden(assertion(), "Assertion", forger), settings)).toEqual([
      expect.stringMatching(INVALID_SIGNATURE),
    ]);
    for (const body of [assertion(), sign(assertion(), "Assertion", IDP, { embedCert: false })]) {
      const message = encode(response({ body: await encryptAssertion(body) }));
      expect(await errorsOf(message, settings)).toEqual([
        "Certificate element missing in response (ds:X509Certificate) and not cert provided at settings",
      ]);
    }
  });

  it("must be the embedded one when there is one", async () => {
    const other = { key: IDP.key, cert: OTHER.cert };
    const idpCertMulti = { signing: [IDP.cert.toPem()] };
    for (const message of [
      encode(response({ body: sign(assertion(), "Assertion", other) })),
      encode(sign(response(), "Response", other)),
    ]) {
      expect(await errorsOf(message)).toEqual(["Fingerprint mismatch"]);
      expect(await errorsOf(message, { idpCertMulti })).toEqual([
        "Certificate of the Signature element does not match provided certificate",
      ]);
      const both = { signing: [IDP.cert.toPem(), OTHER.cert.toPem()] };
      expect(await errorsOf(message, { idpCertMulti: both })).toEqual([
        expect.stringMatching(INVALID_SIGNATURE),
      ]);
    }
    const bare = sign(assertion(), "Assertion", IDP, { embedCert: false });
    await accept(encode(response({ body: bare })), { idpCertMulti });
    const malformed = sign(response(), "Response").replace(
      /<ds:X509Certificate>[^<]*</,
      "<ds:X509Certificate>AAAA<",
    );
    expect(await errorsOf(encode(malformed))).toEqual(["Document Certificate Error"]);
  });

  it("may not be an expired one that a renewed one shares its key with", async () => {
    const renewed = keyPair();
    const old = keyPair(Date.now() - 86_400_000, renewed.key);
    const settings = {
      idpCertMulti: { signing: [old.cert.toPem(), renewed.cert.toPem()] },
      security: { checkIdpCertExpiration: true },
    };
    const from = (pair: typeof old) =>
      encode(response({ body: sign(assertion(), "Assertion", pair) }));
    await accept(from(renewed), settings);
    expect(await errorsOf(from(old), settings)).toEqual(["IdP x509 certificate expired"]);
  });

  it("is compared inside an EncryptedAssertion", async () => {
    const privateKey = SP.key.toPem();
    const from = async (pair: typeof IDP, embedCert = true) => {
      const body = sign(assertion(), "Assertion", pair, { embedCert });
      return encode(response({ body: await encryptAssertion(body) }));
    };
    const idpCertMulti = { signing: [IDP.cert.toPem()] };
    const other = await from({ key: IDP.key, cert: OTHER.cert });
    expect(await errorsOf(other, { privateKey })).toEqual(["Fingerprint mismatch"]);
    expect(await errorsOf(other, { privateKey, idpCertMulti })).toEqual([
      "Certificate of the Signature element does not match provided certificate",
    ]);
    for (const message of [await from(IDP), await from(IDP, false)]) {
      await accept(message, { privateKey });
      await accept(message, { privateKey, idpCertMulti });
    }

    const renewed = keyPair();
    const old = keyPair(Date.now() - 86_400_000, renewed.key);
    const settings = {
      privateKey,
      idpCertMulti: { signing: [old.cert.toPem(), renewed.cert.toPem()] },
      security: { checkIdpCertExpiration: true },
    };
    await accept(await from(renewed), settings);
    expect(await errorsOf(await from(old), settings)).toEqual(["IdP x509 certificate expired"]);
  });

  it("is found when the Response declares the namespaces of the encrypted data", async () => {
    const xenc = ' xmlns:xenc="http://www.w3.org/2001/04/xmlenc#"';
    const xml = response({ body: await encryptAssertion(sign(assertion())) })
      .replaceAll(xenc, "")
      .replace("<samlp:Response", `<samlp:Response${xenc}`);
    const settings = {
      idpCert: null,
      idpCertFingerprint: fingerprint(IDP),
      privateKey: SP.key.toPem(),
    };
    await accept(encode(xml), settings);
  });

  it("may be expired unless checkIdpCertExpiration is on", async () => {
    const message = encode(response({ body: sign(assertion(), "Assertion", EXPIRED) }));
    const idpCert = EXPIRED.cert.toPem();
    const security = { checkIdpCertExpiration: true };
    await accept(message, { idpCert });
    expect(await errorsOf(message, { idpCert, security })).toEqual([
      "IdP x509 certificate expired",
    ]);
    const idpCertMulti = { signing: [idpCert, IDP.cert.toPem()] };
    expect(await errorsOf(message, { idpCertMulti, security })).toEqual([
      "IdP x509 certificate expired",
    ]);
    await accept(signed(), { idpCertMulti, security });
    const forger = { key: OTHER.key, cert: IDP.cert };
    const forged = encode(response({ body: sign(assertion(), "Assertion", forger) }));
    expect(await errorsOf(forged, { idpCertMulti, security })).toEqual([
      expect.stringMatching(INVALID_SIGNATURE),
    ]);
  });
});

describe("an encrypted assertion", () => {
  const privateKey = SP.key.toPem();
  const encrypted = async (xml: string, ...args: [algorithm?: string]) =>
    response({ body: await encryptAssertion(xml, SP, ...args) });

  it.each([
    "http://www.w3.org/2009/xmlenc11#aes128-gcm",
    "http://www.w3.org/2009/xmlenc11#aes256-gcm",
    "http://www.w3.org/2001/04/xmlenc#aes128-cbc",
    "http://www.w3.org/2001/04/xmlenc#aes256-cbc",
  ])("is decrypted with %s", async (algorithm) => {
    const typed = `<saml:AttributeStatement>${attribute("n", value("1", ' xsi:type="xs:string"'))}</saml:AttributeStatement>`;
    const xml = await encrypted(sign(assertion({ attributes: typed })), algorithm);
    const received = await accept(encode(xml), { privateKey });
    expect([received.nameId, received.attributes.multi("n")]).toEqual([NAME_ID, ["1"]]);
  });

  it("needs the service provider's key and certificate, and no other does", async () => {
    const certificate = EXPIRED.cert.toPem();
    const expired = { privateKey, certificate, security: { checkSpCertExpiration: true } };
    await accept(signed(), expired);
    await accept(signed(), { privateKey: "malformed" });
    const message = encode(await encrypted(sign(assertion())));
    expect(await errorsOf(message, expired)).toEqual(["The SP certificate expired."]);
  });

  it("resolves an xsi:type prefix from the Response", async () => {
    const typed = (type: string, text = "1") => {
      const attributes = `<saml:AttributeStatement>${attribute("n", value(text, ` xsi:type="${type}"`))}</saml:AttributeStatement>`;
      return assertion({ attributes }).replace(' xmlns:xs="http://www.w3.org/2001/XMLSchema"', "");
    };
    const outer = async (body: string) =>
      (await encrypted(body)).replace(
        "<samlp:Response",
        '<samlp:Response xmlns:xs="http://www.w3.org/2001/XMLSchema"',
      );
    const inResponse = async (body: string) => encode(sign(await outer(body), "Response"));
    await accept(await inResponse(typed("xs:integer")), { privateKey });
    await accept(encode(await outer(sign(typed("xs:integer")))), { privateKey });
    for (const message of [
      await inResponse(typed("xs:integer", "one")),
      await inResponse(typed("undeclared:integer")),
      encode(await outer(sign(typed("xs:integer", "one")))),
    ]) {
      expect(await errorsOf(message, { privateKey })).toEqual([STRUCTURE]);
    }
  });

  it("keeps its namespace in a Response with a default one", async () => {
    const protocol = (xml: string) =>
      xml.replaceAll("samlp:", "").replace("xmlns:samlp=", "xmlns=");
    await accept(encode(protocol(await encrypted(sign(assertion())))), { privateKey });
    await accept(encode(sign(protocol(await encrypted(assertion())), "Response")), { privateKey });

    const typed = (type: string) =>
      assertion({
        attributes: `<saml:AttributeStatement>${attribute("n", value("1", ` xsi:type="${type}"`))}</saml:AttributeStatement>`,
      });
    const schema = async (type: string) =>
      sign(
        (await encrypted(typed(type))).replace(
          "<samlp:Response",
          '<samlp:Response xmlns="http://www.w3.org/2001/XMLSchema"',
        ),
        "Response",
      );
    await accept(encode(await schema("integer")), { privateKey });
    expect(await errorsOf(encode(await schema("undefined")), { privateKey })).toEqual([STRUCTURE]);
  });

  it("must declare its own saml prefix", async () => {
    const bare = (xml: string) =>
      xml.replace(' xmlns:saml="urn:oasis:names:tc:SAML:2.0:assertion"', "");
    for (const xml of [
      await encrypted(bare(sign(assertion()))),
      sign(await encrypted(bare(assertion())), "Response"),
    ]) {
      expect(await errorsOf(encode(xml), { privateKey })).toEqual([
        expect.stringMatching(/^Invalid Signature on SAML Response/),
      ]);
    }
  });

  it("may be unsigned in a signed Response, and in no other", async () => {
    const xml = await encrypted(assertion());
    await accept(encode(sign(xml, "Response")), { privateKey });
    expect(await errorsOf(encode(xml), { privateKey })).toEqual([
      expect.stringMatching(INVALID_SIGNATURE),
    ]);
  });

  it("is rejected with the wrong key and with none", async () => {
    const message = encode(await encrypted(sign(assertion())));
    expect(await errorsOf(message, { privateKey: OTHER.key.toPem() })).toEqual([
      expect.stringMatching(INVALID_SIGNATURE),
    ]);
    expect(await errorsOf(message)).toEqual([
      expect.stringMatching(/^An EncryptedAssertion found and no SP private key found/),
    ]);
  });

  it("is checked like one in the clear", async () => {
    const check = async (parts: AssertionParts) =>
      await errorsOf(encode(await encrypted(sign(assertion(parts)))), { privateKey });
    expect(await check({ confirmations: "" })).toEqual([
      "A valid SubjectConfirmation was not found on this Response",
    ]);
    expect(await check({ attributes: "<saml:Bogus/>" })).toEqual([STRUCTURE]);
  });

  it("names AES-192 as unsupported", async () => {
    const xml = (await encrypted(sign(assertion()))).replace("aes256-gcm", "aes192-gcm");
    expect(await errorsOf(encode(xml), { privateKey })).toEqual([
      "The EncryptedAssertion uses AES-192 (http://www.w3.org/2009/xmlenc11#aes192-gcm), which is not supported",
    ]);
  });
});

describe("several service provider decryption keys", () => {
  const pair = ({ key, cert }: typeof SP) => ({
    privateKey: key.toPem(),
    certificate: cert.toPem(),
  });
  const spCertMulti = { encryption: [pair(EXPIRED), pair(SP)] };

  afterEach(() => {
    vi.restoreAllMocks();
  });

  const messages = async (
    ...args: [pair: typeof SP, algorithm?: string, keyAlgorithm?: string]
  ) => [
    encode(sign(response({ body: await encryptAssertion(assertion(), ...args) }), "Response")),
    encode(response({ body: await encryptAssertion(sign(assertion()), ...args) })),
  ];

  it.each([
    "http://www.w3.org/2001/04/xmlenc#rsa-oaep-mgf1p",
    "http://www.w3.org/2001/04/xmlenc#rsa-1_5",
  ])("each decrypt an assertion encrypted for it with %s", async (keyAlgorithm) => {
    for (const recipient of [EXPIRED, SP]) {
      for (const message of await messages(recipient, undefined, keyAlgorithm)) {
        expect((await accept(message, { spCertMulti })).nameId).toBe(NAME_ID);
      }
    }
  });

  it("reject an assertion encrypted for none of them", async () => {
    for (const message of await messages(OTHER)) {
      expect(await errorsOf(message, { spCertMulti })).toEqual([
        expect.stringMatching(INVALID_SIGNATURE),
      ]);
      await expect(receive(message, { spCertMulti, soft: false }).isValid()).rejects.toThrow(
        ValidationError,
      );
    }
  });

  it("are tried until the plaintext is XML", async () => {
    for (const message of await messages(SP)) {
      const decryptData = vi.spyOn(Utils, "decryptData").mockResolvedValueOnce("garbage");
      expect((await accept(message, { spCertMulti })).nameId).toBe(NAME_ID);
      expect(decryptData.mock.calls.map(([, key]) => key.toPem())).toEqual([
        EXPIRED.key.toPem(),
        SP.key.toPem(),
      ]);
      vi.restoreAllMocks();
    }
  });

  it("leave out an expired one with checkSpCertExpiration", async () => {
    const settings = { spCertMulti, security: { checkSpCertExpiration: true } };
    for (const message of await messages(SP)) await accept(message, settings);
    for (const message of await messages(EXPIRED)) {
      expect(await errorsOf(message, settings)).toEqual([expect.stringMatching(INVALID_SIGNATURE)]);
    }
  });

  it("each decrypt an EncryptedID", async () => {
    const nameId = `<saml:NameID>${NAME_ID}</saml:NameID>`;
    for (const recipient of [EXPIRED, SP]) {
      const message = signed({ nameId: await encryptElement("EncryptedID", nameId, recipient) });
      expect((await accept(message, { spCertMulti })).nameId).toBe(NAME_ID);
    }
    const message = signed({ nameId: await encryptElement("EncryptedID", nameId, OTHER) });
    expect(await errorsOf(message, { spCertMulti })).toEqual([
      "The EncryptedID could not be decrypted",
    ]);
  });

  it("raise the error of the first when none decrypts", async () => {
    const xml = await encryptElement("EncryptedID", "<a/>", OTHER);
    const { root } = BaseDocument.safeLoadXml(xml);
    const first = new Error("first");
    const decryptData = vi.spyOn(Utils, "decryptData").mockRejectedValueOnce(first);
    await expect(Utils.decryptMulti(root!, [EXPIRED.key, SP.key])).rejects.toBe(first);
    expect(decryptData).toHaveBeenCalledTimes(2);
    await expect(Utils.decryptMulti(root!, [])).rejects.toThrow(
      new ArgumentError("privateKeys must be specified"),
    );
  });
});

describe("an EncryptedID and an EncryptedAttribute", () => {
  const privateKey = SP.key.toPem();
  const nameIdOf = (text: string, attributes = "") =>
    encryptElement("EncryptedID", `<saml:NameID${attributes}>${text}</saml:NameID>`);
  const statement = (...elements: string[]) =>
    `<saml:AttributeStatement>${elements.join("")}</saml:AttributeStatement>`;

  it("are decrypted, in the clear and inside an EncryptedAssertion", async () => {
    const nil = '<saml:AttributeValue xsi:nil="true"/>';
    const attributes = statement(
      attribute("a", value("1")),
      await encryptElement("EncryptedAttribute", attribute("b", value("2"), nil)),
      attribute("c", value("3")),
    );
    const xml = sign(assertion({ nameId: await nameIdOf(NAME_ID), attributes }));
    for (const body of [xml, await encryptAssertion(xml)]) {
      const received = await accept(encode(response({ body })), { privateKey });
      expect(received.nameId).toBe(NAME_ID);
      expect(received.attributes.all()).toEqual({ a: ["1"], b: ["2", null], c: ["3"] });
    }
  });

  it("are rejected with the wrong key, with none and with another element inside", async () => {
    const id = signed({ nameId: await nameIdOf(NAME_ID) });
    const inside = await encryptElement("EncryptedAttribute", attribute("b", value("2")));
    const attributes = signed({ attributes: statement(inside) });
    const wrong = { privateKey: OTHER.key.toPem() };
    for (const [message, name] of [
      [id, "EncryptedID"],
      [attributes, "EncryptedAttribute"],
    ] as const) {
      expect(await errorsOf(message, wrong)).toEqual([`The ${name} could not be decrypted`]);
      expect(await errorsOf(message)).toEqual([
        `An ${name} found and no SP private key found on the settings to decrypt it`,
      ]);
      await expect(receive(message, { soft: false }).isValid()).rejects.toThrow(ValidationError);
    }
    const nameId = await encryptElement("EncryptedID", "<saml:Issuer>i</saml:Issuer>");
    expect(await errorsOf(signed({ nameId }), { privateKey })).toEqual([
      "The EncryptedID could not be decrypted",
    ]);
  });

  it("are checked like those in the clear", async () => {
    const empty = signed({ nameId: await nameIdOf("") });
    expect(await errorsOf(empty, { privateKey })).toEqual(["An empty NameID value found"]);
    const qualified = signed({ nameId: await nameIdOf(NAME_ID, ' SPNameQualifier="other"') });
    expect(await errorsOf(qualified, { privateKey, spEntityId: SP_ENTITY_ID })).toEqual([
      "SPNameQualifier value does not match the SP entityID value.",
    ]);
    const attributes = statement(
      attribute("b", value("1")),
      await encryptElement("EncryptedAttribute", attribute("b", value("2"))),
    );
    const message = signed({ attributes });
    expect(await errorsOf(message, { privateKey }, { checkDuplicatedAttributes: true })).toEqual([
      "Found an Attribute element with duplicated Name",
    ]);
  });

  it("are not decrypted outside the signed assertion", async () => {
    const message = encode(response({ body: sign(assertion()) + (await nameIdOf("forged")) }));
    expect(await errorsOf(message, { privateKey })).toEqual([STRUCTURE]);
  });
});

describe("the document of a response", () => {
  const DOCTYPE = "XML load failed: Dangerous XML detected. No Doctype nodes allowed";

  it("may not have a DOCTYPE", () => {
    const nested =
      '<!DOCTYPE r [<!ENTITY a "aaaa"><!ENTITY b "&a;&a;&a;&a;"><!ENTITY c "&b;&b;&b;&b;">]><r>&c;</r>';
    const external = `<!DOCTYPE r [<!ENTITY x SYSTEM "file:///etc/passwd">]>${response()}`;
    for (const xml of [rubySaml("attackxee.xml"), nested, external, `<!DOCTYPE r>${response()}`]) {
      expect(() => receive(encode(xml))).toThrow(new ValidationError(DOCTYPE));
    }
  });

  it("is rejected with a ValidationError when it cannot be read", async () => {
    for (const message of [
      encode(response().slice(0, -5)),
      encode("this is not XML at all"),
      "%%%",
      Base64.strictEncode64(new Uint8Array([...new TextEncoder().encode(response()), 0xff])),
      { a: 1 } as unknown as string,
      ["x"] as unknown as string,
    ]) {
      expect(() => receive(message)).toThrow(ValidationError);
    }
    expect(await errorsOf("")).toEqual(["Blank response"]);
    expect(await errorsOf(encode("<some-other-document/>"))).toEqual(["Unsupported SAML version"]);
  });

  it("may be raw, base64, or deflated base64", async () => {
    const xml = response({ body: sign(assertion()) });
    const deflated = new Zlib.Deflate(9, -Zlib.MAX_WBITS).deflate(xml, Zlib.FINISH);
    for (const message of [
      xml,
      encode(xml),
      Base64.encode64(xml),
      Base64.strictEncode64(deflated),
    ]) {
      expect((await accept(message)).nameId).toBe(NAME_ID);
    }
    expect(receive(rubySaml("valid_response.xml.base64")).isSuccess()).toBe(true);
  });

  it("may not exceed messageMaxBytesize, as received or inflated", () => {
    expect(() => receive(signed(), { messageMaxBytesize: 1000 })).toThrow(
      new ValidationError("Encoded SAML Message exceeds 1000 bytes, so was rejected"),
    );
    const bomb = Base64.strictEncode64(
      new Zlib.Deflate(9, -Zlib.MAX_WBITS).deflate("a".repeat(5_000_000), Zlib.FINISH),
    );
    const inflate = vi.spyOn(Zlib.Inflate.prototype, "inflate");
    expect(() => receive(bomb)).toThrow(
      new ValidationError("SAML Message exceeds 250000 bytes, so was rejected"),
    );
    const inflated = inflate.mock.results.reduce(
      (total, result) => total + (result.value as Uint8Array).length,
      0,
    );
    inflate.mockRestore();
    expect(inflated).toBeLessThan(1_000_000);
  });

  it("keeps a NameID whole around a comment", async () => {
    const nameId = "<saml:NameID>user@example.com<!-- x -->.evil.com</saml:NameID>";
    expect((await accept(signed({ nameId }))).nameId).toBe("user@example.com.evil.com");
  });

  it.each([
    ["response_node_text_attack", "support@onelogin.com"],
    ["response_node_text_attack2", "test@onelogin.com"],
    ["response_node_text_attack3", "test@onelogin.com.evil.com"],
  ])("reads the whole NameID of ruby-saml's %s", async (file, whole) => {
    const xml = new TextDecoder().decode(Base64.decode64(rubySaml(`${file}.xml.base64`)));
    const nameId = /<saml:NameID.*?<\/saml:NameID>/s.exec(xml)![0];
    expect((await accept(signed({ nameId }))).nameId).toBe(whole);
  });

  it("is checked against the schema", async () => {
    expect(
      await errorsOf(
        signed(
          {},
          {
            status:
              response()
                .match(/<samlp:Status>.*?<\/samlp:Status>/)![0]
                .repeat(1) + "<samlp:Bogus/>",
          },
        ),
      ),
    ).toEqual([STRUCTURE]);
    const loud = receive(signed({ attributes: "<saml:Bogus/>" }));
    loud.soft = false;
    await expect(loud.isValid()).rejects.toThrow(/Bogus.*\n\n<\?xml/s);
  });
});

describe("a verified response", () => {
  it("gives up its identity only once valid", async () => {
    const received = receive(signed());
    expect(() => received.nameId).toThrow(
      new ValidationError("nameId was read before the SAML Response was found valid"),
    );
    expect(() => received.sessionindex).toThrow(ValidationError);
    expect(received.attributes.all()).toEqual({});
    received.attributes.set("fingerprint", "f");
    expect(await received.isValid()).toBe(true);
    expect([received.nameId, received.sessionindex]).toEqual([NAME_ID, "_session"]);
    expect(Object.entries(received.attributes.all())).toEqual([
      ["email", [NAME_ID]],
      ["fingerprint", "f"],
    ]);
  });

  it("keeps the attribute written first over one of that name", async () => {
    const attributes = `<saml:AttributeStatement>${attribute("fingerprint", value("forged"))}</saml:AttributeStatement>`;
    const received = receive(signed({ attributes }));
    received.attributes.set("fingerprint", null);
    await received.isValid();
    await received.isValid();
    expect(received.attributes.all()).toEqual({ fingerprint: null });
  });

  it("reads its attribute values", async () => {
    const nameId = '<saml:NameID NameQualifier="q">n</saml:NameID>';
    const attributes = `<saml:AttributeStatement>${attribute("several", value("a"), value("b"))}${attribute("none")}${attribute("empty", value(""))}${attribute("nil", value("", ' xsi:nil="true"'), value("", ' xsi:nil="1"'))}${attribute("id", value(nameId), value("<saml:NameID>m</saml:NameID>"))}${attribute("__proto__", value("p"))}${attribute("several", value("c"))}</saml:AttributeStatement>`;
    const { attributes: read } = await accept(signed({ attributes }));
    expect(Object.entries(read.all())).toEqual([
      ["several", ["a", "b", "c"]],
      ["none", []],
      ["empty", [""]],
      ["nil", [null, null]],
      ["id", ["q/n", "m"]],
      ["__proto__", ["p"]],
    ]);
  });

  it("may be answering no request, and may be sent twice", async () => {
    const message = signed(
      { confirmations: confirmation({ data: `NotOnOrAfter="${at(300)}" Recipient="${ACS_URL}"` }) },
      { inResponseTo: "_never_sent" },
    );
    await accept(message);
    await accept(message);
  });

  it("collects every error when asked", async () => {
    const received = receive(
      signed({ audience: "", nameId: "" }, { destination: ' Destination=""' }),
      {
        security: { wantNameId: true, strictAudienceValidation: true },
      },
    );
    expect(await received.isValid(true)).toBe(false);
    expect(received.errors).toHaveLength(3);
  });

  it("collects past a check of the message, and stays invalid", async () => {
    const status =
      '<samlp:Status><samlp:StatusCode Value="urn:oasis:names:tc:SAML:2.0:status:Requester"/></samlp:Status>';
    const settings = { idpEntityId: "https://other" };
    const received = receive(signed({}, { status }), settings);
    expect(await received.isValid(true)).toBe(false);
    expect(received.errors).toEqual([
      expect.stringMatching(/^The status code of the Response was not Success/),
      expect.stringMatching(/^Doesn't match the issuer/),
    ]);
    expect(() => received.nameId).toThrow(ValidationError);
    expect(received.attributes.all()).toEqual({});

    const unsigned = receive(encode(response({ status })), settings);
    expect(await unsigned.isValid(true)).toBe(false);
    expect(unsigned.errors).toEqual([
      expect.stringMatching(/^The status code of the Response was not Success/),
      "Found an unexpected number of Signature Element. SAML Response rejected",
      expect.stringMatching(INVALID_SIGNATURE),
    ]);
    expect(() => unsigned.nameId).toThrow(ValidationError);
    expect(await receive(signed({}, { status }), settings).isValid()).toBe(false);
  });

  it("raises when it is not soft", async () => {
    const received = receive(encode(response()));
    received.soft = false;
    await expect(received.isValid()).rejects.toThrow(ValidationError);
    await expect(receive(encode(response()), { soft: false }).isValid()).rejects.toThrow(
      "Found an unexpected number of Signature Element. SAML Response rejected",
    );
  });
});

describe("the checks after the signature", () => {
  const status = (code: string, rest = "") =>
    `<samlp:Status><samlp:StatusCode Value="urn:oasis:names:tc:SAML:2.0:status:${code}">${rest}</samlp:StatusCode>${rest && "<samlp:StatusMessage>why</samlp:StatusMessage>"}</samlp:Status>`;

  it("status", async () => {
    const message = "The status code of the Response was not Success";
    expect(await errorsOf(signed({}, { status: status("Responder") }))).toEqual([
      `${message}, was Responder`,
    ]);
    const nested = '<samlp:StatusCode Value="urn:oasis:names:tc:SAML:2.0:status:AuthnFailed"/>';
    expect(await errorsOf(signed({}, { status: status("Requester", nested) }))).toEqual([
      `${message}, was Requester => AuthnFailed -> why`,
    ]);
    expect(await errorsOf(signed({}, { status: "" }))).toEqual([message]);
  });

  it("version and ID", async () => {
    expect(await errorsOf(signed({}, { attributes: 'ID="_r" Version="1.1"' }))).toEqual([
      "Unsupported SAML version",
    ]);
    expect(await errorsOf(signed({}, { attributes: 'Version="2.0"' }))).toEqual([
      "Missing ID attribute on SAML Response",
    ]);
  });

  it("duplicated attributes", async () => {
    const attributes = `<saml:AttributeStatement>${attribute("a", value("1"))}${attribute("a", value("2"))}</saml:AttributeStatement>`;
    await accept(signed({ attributes }));
    expect(await errorsOf(signed({ attributes }), {}, { checkDuplicatedAttributes: true })).toEqual(
      ["Found an Attribute element with duplicated Name"],
    );
    await accept(signed(), {}, { checkDuplicatedAttributes: true });
  });

  it("InResponseTo", async () => {
    await accept(signed(), {}, { matchesRequestId: "_request" });
    expect(await errorsOf(signed(), {}, { matchesRequestId: "_mine" })).toEqual([
      "The InResponseTo of the Response: _request, does not match the ID of the AuthNRequest sent by the SP: _mine",
    ]);
  });

  it("audience", async () => {
    const audience = (...names: string[]) =>
      `<saml:AudienceRestriction>${names.map((n) => `<saml:Audience>${n}</saml:Audience>`).join("")}</saml:AudienceRestriction>`;
    await accept(signed({ audience: audience("https://other", SP_ENTITY_ID) }));
    expect(await errorsOf(signed({ audience: audience("https://other") }))).toEqual([
      `Invalid Audience. The audience https://other, did not match the expected audience ${SP_ENTITY_ID}`,
    ]);
    expect(await errorsOf(signed({ audience: audience("https://a", "https://b") }))).toEqual([
      `Invalid Audiences. The audiences https://a,https://b, did not match the expected audience ${SP_ENTITY_ID}`,
    ]);
    await accept(signed({ audience: audience("https://other") }), { spEntityId: null });
    await accept(signed({ audience: audience("https://other") }), {}, { skipAudience: true });
    await accept(signed({ audience: "" }));
    expect(
      await errorsOf(signed({ audience: "" }), { security: { strictAudienceValidation: true } }),
    ).toEqual([
      `Invalid Audiences. The <AudienceRestriction> element contained only empty <Audience> elements. Expected audience ${SP_ENTITY_ID}.`,
    ]);
  });

  it("destination", async () => {
    const to = (destination: string) => signed({}, { destination });
    const wrong = to(' Destination="https://other.example.com/"');
    expect(await errorsOf(wrong)).toEqual([
      `The response was received at https://other.example.com/ instead of ${ACS_URL}`,
    ]);
    await accept(wrong, {}, { skipDestination: true });
    expect(await errorsOf(to(' Destination=""'))).toEqual([
      "The response has an empty Destination value",
    ]);
    await accept(to(""));
    await accept(to(' Destination="HTTPS://SP.example.com/auth/saml/callback"'));
  });

  it("Conditions", async () => {
    expect(await errorsOf(signed({ conditions: "" }))).toEqual([
      "The Assertion must include one Conditions element",
    ]);
    await accept(signed({ conditions: "" }), {}, { skipConditions: true });
  });

  it("AuthnStatement", async () => {
    expect(await errorsOf(signed({ authnStatement: "" }))).toEqual([
      "The Assertion must include one AuthnStatement element",
    ]);
    await accept(signed({ authnStatement: "" }), {}, { skipAuthnstatement: true });
  });

  it("issuer", async () => {
    const idpEntityId = IDP_ENTITY_ID;
    const issuer = "<saml:Issuer>https://other.example.com/</saml:Issuer>";
    const wrong = `Doesn't match the issuer, expected: <${idpEntityId}>, but was: <https://other.example.com/>`;
    await accept(signed(), { idpEntityId });
    for (const message of [signed({ issuer }), signed({}, { issuer })]) {
      await accept(message);
      expect(await errorsOf(message, { idpEntityId })).toEqual([wrong]);
    }
    await accept(signed({}, { issuer: "" }));
    expect(await errorsOf(signed({}, { issuer: "" }), { idpEntityId })).toEqual([
      "Issuer of the Response not found or multiple.",
    ]);
  });

  describe("times", () => {
    const NOW = Date.UTC(2030, 0, 1);

    beforeEach(() => {
      vi.useFakeTimers({ toFake: ["Date"], now: NOW });
    });

    afterEach(() => {
      vi.useRealTimers();
    });

    const check = async (parts: AssertionParts, inside: number, outside: number, error: string) => {
      const message = signed(parts);
      const allowed = async (allowedClockDrift: number | string | null, offset: number) => {
        vi.setSystemTime(NOW + offset);
        await accept(message, {}, { allowedClockDrift });
      };
      const denied = async (allowedClockDrift: number | string | null, offset: number) => {
        vi.setSystemTime(NOW + offset);
        const [message0] = await errorsOf(message, {}, { allowedClockDrift });
        expect(message0).toContain(error);
      };
      const step = Math.sign(outside - inside);
      await allowed(null, inside);
      await denied(null, outside);
      await allowed(5, inside + step * 5000);
      await denied(5, outside + step * 5000);
      await allowed("5", inside + step * 5000);
    };

    it("NotBefore", async () => {
      const conditionTimes = `NotBefore="${at(0)}" NotOnOrAfter="${at(300)}"`;
      await check({ conditionTimes }, 0, -1, "Current time is earlier than NotBefore condition (");
      vi.setSystemTime(NOW - 2000);
      expect(await errorsOf(signed({ conditionTimes }))).toEqual([
        "Current time is earlier than NotBefore condition (2029-12-31 23:59:58 UTC < 2030-01-01 00:00:00 UTC - 1s)",
      ]);
    });

    it("NotOnOrAfter", async () => {
      await check(
        { conditionTimes: `NotOnOrAfter="${at(0)}"` },
        -1,
        0,
        "Current time is on or after NotOnOrAfter condition (2030-01-01 00:00:0",
      );
    });

    it("SessionNotOnOrAfter", async () => {
      await check(
        { sessionTimes: `SessionNotOnOrAfter="${at(0)}"` },
        -1,
        0,
        "The attributes have expired, based on the SessionNotOnOrAfter of the AuthnStatement of this Response",
      );
    });

    it("of a subject confirmation", async () => {
      const error = "A valid SubjectConfirmation was not found on this Response";
      const data = `Recipient="${ACS_URL}" InResponseTo="_request"`;
      const until = `NotOnOrAfter="${at(0)}" ${data}`;
      await check({ confirmations: confirmation({ data: until }) }, -1, 0, error);
      vi.setSystemTime(NOW);
      const from = `NotBefore="${at(0)}" NotOnOrAfter="${at(300)}" ${data}`;
      await check({ confirmations: confirmation({ data: from }) }, 0, -1, error);
    });

    it("that are not times", async () => {
      expect(await errorsOf(signed({ conditionTimes: 'NotOnOrAfter="tomorrow"' }))).toEqual([
        expect.stringContaining("'tomorrow' is not a valid date"),
      ]);
      expect(() => receive(signed(), {}, { allowedClockDrift: "soon" })).toThrow(ValidationError);
    });
  });

  it("subject confirmation", async () => {
    const good = confirmation();
    const until = `NotOnOrAfter="${at(300)}"`;
    const bad = [
      confirmation({ data: `${until} Recipient="https://other" InResponseTo="_request"` }),
      confirmation({ data: `${until} Recipient="${ACS_URL}" InResponseTo="_other"` }),
      confirmation({ data: `${until} NotBefore="${at(100)}" Recipient="${ACS_URL}"` }),
      confirmation({ method: "urn:oasis:names:tc:SAML:2.0:cm:holder-of-key" }),
    ];
    for (const confirmations of bad) {
      expect(await errorsOf(signed({ confirmations }))).toEqual([
        "A valid SubjectConfirmation was not found on this Response",
      ]);
      await accept(signed({ confirmations: confirmations + good }));
      await accept(signed({ confirmations }), {}, { skipSubjectConfirmation: true });
    }
    await accept(signed({ confirmations: bad[0] }), {}, { skipRecipientCheck: true });
    const expired = confirmation({ data: `NotOnOrAfter="${at(-1)}" Recipient="${ACS_URL}"` });
    await errorsOf(signed({ confirmations: expired }));
    const bearer = 'Method="urn:oasis:names:tc:SAML:2.0:cm:bearer"';
    for (const confirmations of [
      `<saml:SubjectConfirmation ${bearer}/>`,
      `<saml:SubjectConfirmation ${bearer}><saml:SubjectConfirmationData/></saml:SubjectConfirmation>`,
    ]) {
      expect(
        await errorsOf(signed({ confirmations }), {}, { skipSubjectConfirmation: true }),
      ).toEqual([expect.stringMatching(INVALID_SIGNATURE)]);
    }
  });

  it("NameID", async () => {
    const security = { wantNameId: true };
    expect(await errorsOf(signed({ nameId: "<saml:NameID/>" }))).toEqual([
      "An empty NameID value found",
    ]);
    expect((await accept(signed({ nameId: "" }))).nameId).toBeNull();
    expect(await errorsOf(signed({ nameId: "" }), { security })).toEqual([
      "No NameID element found in the assertion of the Response",
    ]);
    const qualified = (by: string) => ({
      nameId: `<saml:NameID SPNameQualifier="${by}">n</saml:NameID>`,
    });
    await accept(signed(qualified(SP_ENTITY_ID)));
    expect(await errorsOf(signed(qualified("https://other")))).toEqual([
      "SPNameQualifier value does not match the SP entityID value.",
    ]);
  });

  it("settings", async () => {
    const received = new Response(encode(readXml()));
    expect([await received.isValid(), received.errors]).toEqual([
      false,
      ["No settings on response"],
    ]);
  });
});
