import { Nokogiri, type Document } from "@blazetrails/nokogiri";
import { Base64 } from "@blazetrails/ruby-compat/base64";
import { CGI } from "@blazetrails/ruby-compat/cgi";
import { OpenSSL } from "@blazetrails/ruby-compat/openssl";
import { Zlib } from "@blazetrails/ruby-compat/zlib";
import { describe, expect, it } from "vitest";
import { Logoutrequest } from "../../lib/ruby-saml/logoutrequest.js";
import { Logoutresponse } from "../../lib/ruby-saml/logoutresponse.js";
import { SamlMessage } from "../../lib/ruby-saml/saml-message.js";
import { Settings } from "../../lib/ruby-saml/settings.js";
import { SloLogoutrequest } from "../../lib/ruby-saml/slo-logoutrequest.js";
import { SloLogoutresponse } from "../../lib/ruby-saml/slo-logoutresponse.js";
import { ValidationError } from "../../lib/ruby-saml/validation-error.js";
import { SecurityDocument } from "../../lib/ruby-saml/xml-security.js";
import "../helper.js";
import {
  EXPIRED,
  IDP,
  IDP_ENTITY_ID,
  NAME_ID,
  OTHER,
  SP,
  at,
  encode,
  encryptElement,
  type KeyPair,
} from "../support/messages.js";

const SLO = "https://idp.example.com/slo?tenant=1";
const BASE = { spEntityId: "sp", idpSloServiceUrl: SLO, idpCert: IDP.cert.toPem() };
const NAMESPACES =
  'xmlns:samlp="urn:oasis:names:tc:SAML:2.0:protocol" xmlns:saml="urn:oasis:names:tc:SAML:2.0:assertion"';

const build = (options: Record<string, unknown> = {}) => new Settings({ ...BASE, ...options });

const request = ({
  attributes = 'ID="_request" Version="2.0"',
  body = `<saml:NameID>${NAME_ID}</saml:NameID><samlp:SessionIndex>s</samlp:SessionIndex>`,
} = {}) =>
  `<samlp:LogoutRequest ${NAMESPACES} ${attributes} IssueInstant="${at(0)}"><saml:Issuer>${IDP_ENTITY_ID}</saml:Issuer>${body}</samlp:LogoutRequest>`;

const answer = ({ code = "Success", message = "", body = "" } = {}) =>
  `<samlp:LogoutResponse ${NAMESPACES} ID="_answer" InResponseTo="_mine" Version="2.0" IssueInstant="${at(0)}"><saml:Issuer>${IDP_ENTITY_ID}</saml:Issuer><samlp:Status><samlp:StatusCode Value="urn:oasis:names:tc:SAML:2.0:status:${code}"/>${message}</samlp:Status>${body}</samlp:LogoutResponse>`;

function signedParams(
  type: "SAMLRequest" | "SAMLResponse",
  xml: string,
  { key }: KeyPair = IDP,
  { sigAlg = SecurityDocument.RSA_SHA256, lower = false } = {},
): Record<string, string> {
  const params: Record<string, string> = { [type]: encode(xml), RelayState: "/a b?c=1" };
  params.SigAlg = sigAlg;
  const query = Object.entries(params)
    .map(([name, value]) => `${name}=${CGI.escape(value)}`)
    .join("&");
  const signed = lower ? query.replace(/%[0-9A-F]{2}/g, (hex) => hex.toLowerCase()) : query;
  params.Signature = Base64.strictEncode64(key.sign(OpenSSL.Digest.SHA256, signed));
  return params;
}

const receive = (
  getParams: Record<string, unknown>,
  options: Record<string, unknown> = {},
  rest: object = {},
) =>
  new SloLogoutrequest(getParams.SAMLRequest as string, {
    settings: build(options),
    getParams,
    ...rest,
  });

async function errorsOf(message: { errors: string[] } & object): Promise<string[]> {
  const valid = await (message instanceof SloLogoutrequest
    ? message.isValid()
    : (message as Logoutresponse).validate());
  expect(valid).toBe(false);
  return message.errors;
}

const unsigned = (xml: string) => ({ SAMLRequest: encode(xml) });

function parse(url: string, name: string) {
  const { searchParams, origin, pathname } = new URL(url);
  const bytes = Base64.decode64(searchParams.get(name)!);
  let xml: string;
  try {
    xml = new TextDecoder().decode(new Zlib.Inflate(-Zlib.MAX_WBITS).inflate(bytes));
  } catch {
    xml = new TextDecoder().decode(bytes);
  }
  const { root } = Nokogiri.XML(xml);
  const text = (path: string) => root!.atXpath(`//*[local-name(.)='${path}']`)?.text() ?? null;
  return { searchParams, base: origin + pathname, root: root!, text };
}

function isSignedBy(url: string, { key }: KeyPair): boolean {
  const query = new URL(url).search.slice(1);
  const from = /(?:^|&)(SAML(?:Request|Response)=.*)&Signature=([^&]*)/.exec(query)!;
  return key.publicKey.verify(
    OpenSSL.Digest.SHA256,
    Base64.decode64(decodeURIComponent(from[2])),
    from[1],
  );
}

describe("OneLogin::RubySaml::SloLogoutrequest", () => {
  it("reads the request", async () => {
    const received = receive(unsigned(request()));
    expect(await received.isValid()).toBe(true);
    expect([received.id, received.nameId, received.issuer, received.sessionIndexes]).toEqual([
      "_request",
      NAME_ID,
      IDP_ENTITY_ID,
      ["s"],
    ]);
  });

  it("is valid without a Signature parameter", async () => {
    const { Signature: _, ...params } = signedParams("SAMLRequest", request(), OTHER);
    expect(await receive(params).isValid()).toBe(true);
  });

  it("checks a Signature parameter", async () => {
    const invalid = ["Invalid Signature on Logout Request"];
    const good = signedParams("SAMLRequest", request());
    expect(await receive(good).isValid()).toBe(true);
    for (const params of [
      signedParams("SAMLRequest", request(), OTHER),
      signedParams("SAMLRequest", request(), IDP, { sigAlg: "urn:unknown#sha256" }),
      { ...good, RelayState: "/changed" },
      { ...good, Signature: "AAAA" },
      { ...good, Signature: "" },
      { ...good, Signature: ["a"] },
      { ...good, SigAlg: null },
      { ...good, SigAlg: SecurityDocument.RSA_SHA1 },
    ]) {
      expect(await errorsOf(receive(params))).toEqual(invalid);
    }
    const idpCertMulti = { signing: [OTHER.cert.toPem(), IDP.cert.toPem()] };
    expect(await receive(good, { idpCertMulti }).isValid()).toBe(true);
    expect(await errorsOf(receive(good, { idpCert: null }))).toEqual([
      "No certificate on settings to verify the Signature on Logout Request",
    ]);
  });

  it("reads lowercase percent-encoding with security.lowercaseUrlEncoding", async () => {
    const params = signedParams("SAMLRequest", request(), IDP, { lower: true });
    const security = { lowercaseUrlEncoding: true };
    expect(await receive(params, { security }).isValid()).toBe(true);
    expect(await receive(params).isValid()).toBe(false);
  });

  it("rejects an expired certificate with security.checkIdpCertExpiration", async () => {
    const params = signedParams("SAMLRequest", request(), EXPIRED);
    const idpCert = EXPIRED.cert.toPem();
    expect(await receive(params, { idpCert }).isValid()).toBe(true);
    const security = { checkIdpCertExpiration: true };
    expect(await errorsOf(receive(params, { idpCert, security }))).toEqual([
      "IdP x509 certificate expired",
    ]);
  });

  it("checks the message", async () => {
    const check = (parts: Parameters<typeof request>[0], options = {}) =>
      errorsOf(receive(unsigned(request(parts)), options));
    expect(await check({ attributes: 'Version="2.0"' })).toEqual([
      "Missing ID attribute on Logout Request",
    ]);
    expect(await check({ attributes: 'ID="_r" Version="1.1"' })).toEqual([
      "Unsupported SAML version",
    ]);
    expect(await check({ body: "" })).toEqual([
      "Invalid SAML Logout Request. Not match the saml-schema-protocol-2.0.xsd",
    ]);
    expect(await receive(unsigned(request()), { idpEntityId: IDP_ENTITY_ID }).isValid()).toBe(true);
    expect(await check({}, { idpEntityId: "https://other" })).toEqual([
      `Doesn't match the issuer, expected: <https://other>, but was: <${IDP_ENTITY_ID}>`,
    ]);
    expect(await errorsOf(receive({ SAMLRequest: "" }))).toEqual(["Blank logout request"]);
  });

  it("checks NotOnOrAfter with allowedClockDrift", async () => {
    const params = unsigned(
      request({ attributes: `ID="_r" Version="2.0" NotOnOrAfter="${at(-10)}"` }),
    );
    expect(await errorsOf(receive(params))).toEqual([
      expect.stringMatching(
        /^Current time is on or after NotOnOrAfter \(.* UTC >= .* UTC \+ 1s\)$/,
      ),
    ]);
    expect(await receive(params, {}, { allowedClockDrift: 60 }).isValid()).toBe(true);
    expect(await receive(params, {}, { allowedClockDrift: 5 }).isValid()).toBe(false);
  });

  it("raises when it is not soft", async () => {
    const received = receive(unsigned(request({ body: "" })), { soft: false });
    await expect(received.isValid()).rejects.toThrow(ValidationError);
  });

  it("collects every error when asked", async () => {
    const received = receive(unsigned(request({ attributes: 'Version="1.1"' })));
    expect(await received.isValid(true)).toBe(false);
    expect(received.errors).toHaveLength(3);
  });

  it("rejects a DOCTYPE and a message that is too large", () => {
    expect(() => receive(unsigned(`<!DOCTYPE a>${request()}`))).toThrow(
      new ValidationError("XML load failed: Dangerous XML detected. No Doctype nodes allowed"),
    );
    expect(() => receive(unsigned(request()), { messageMaxBytesize: 10 })).toThrow(
      new ValidationError("Encoded SAML Message exceeds 10 bytes, so was rejected"),
    );
  });

  it("extract the value of the name id element inside an EncryptedId", async () => {
    const body = await encryptElement("EncryptedID", `<saml:NameID>${NAME_ID}</saml:NameID>`);
    const params = signedParams("SAMLRequest", request({ body }));
    const received = receive(params, { privateKey: SP.key.toPem() });
    expect(() => received.nameId).toThrow(ValidationError);
    expect(await received.isValid()).toBe(true);
    expect(received.nameId).toBe(NAME_ID);

    for (const [options, error] of [
      [{ privateKey: OTHER.key.toPem() }, "The EncryptedID could not be decrypted"],
      [{}, "An EncryptedID found and no SP private key found on the settings to decrypt it"],
    ] as const) {
      const rejected = receive(params, options);
      expect(await errorsOf(rejected)).toEqual([error]);
      expect(() => rejected.nameId).toThrow(ValidationError);
    }
  });
});

describe("OneLogin::RubySaml::Logoutresponse", () => {
  const receiveAnswer = (xml: string, options = {}, rest = {}) =>
    new Logoutresponse(encode(xml), build(options), rest);

  it("is valid", async () => {
    const received = receiveAnswer(answer(), {}, { matchesRequestId: "_mine" });
    expect(await received.validate()).toBe(true);
    expect([received.inResponseTo, received.issuer]).toEqual(["_mine", IDP_ENTITY_ID]);
  });

  it("checks a signature only when given the parameters", async () => {
    const getParams = signedParams("SAMLResponse", answer(), OTHER);
    const received = (rest: object) => new Logoutresponse(getParams.SAMLResponse, build(), rest);
    expect(await received({}).validate()).toBe(true);
    expect(await errorsOf(received({ getParams }))).toEqual([
      "Invalid Signature on Logout Response",
    ]);
    const good = signedParams("SAMLResponse", answer());
    const verified = new Logoutresponse(good.SAMLResponse, build(), { getParams: good });
    expect(await verified.validate()).toBe(true);
  });

  it("checks the message", async () => {
    const message = "<samlp:StatusMessage>why</samlp:StatusMessage>";
    expect(await errorsOf(receiveAnswer(answer({ code: "Requester", message })))).toEqual([
      "The status code of the Logout Response was not Success, was Requester -> why",
    ]);
    expect(await errorsOf(receiveAnswer(answer({ body: "<samlp:Bogus/>" })))).toEqual([
      "Invalid SAML Logout Response. Not match the saml-schema-protocol-2.0.xsd",
    ]);
    expect(await errorsOf(receiveAnswer(answer(), {}, { matchesRequestId: "_other" }))).toEqual([
      "The InResponseTo of the Logout Response: _mine, does not match the ID of the Logout Request sent by the SP: _other",
    ]);
    expect(await errorsOf(receiveAnswer(answer(), { idpEntityId: "https://other" }))).toEqual([
      `Doesn't match the issuer, expected: <https://other>, but was: <${IDP_ENTITY_ID}>`,
    ]);
  });

  it("checks its settings", async () => {
    expect(await errorsOf(receiveAnswer(answer(), { spEntityId: null }))).toEqual([
      "No spEntityId in settings of the logout response",
    ]);
    expect(await errorsOf(receiveAnswer(answer(), { idpCert: null }))).toEqual([
      "No fingerprint or certificate on settings of the logout response",
    ]);
    expect(await errorsOf(new Logoutresponse("", build()))).toEqual(["Blank logout response"]);
    expect(await errorsOf(new Logoutresponse(encode(answer())))).toEqual([
      "No settings on logout response",
    ]);
  });

  it("raises when it is not soft", async () => {
    const received = receiveAnswer(answer({ code: "Requester" }));
    received.soft = false;
    await expect(received.validate()).rejects.toThrow(ValidationError);
  });

  it("rejects a DOCTYPE and a message that is too large", () => {
    expect(() => receiveAnswer(`<!DOCTYPE a>${answer()}`)).toThrow(ValidationError);
    expect(() => receiveAnswer(answer(), { messageMaxBytesize: 10 })).toThrow(ValidationError);
  });
});

const SIGNING = { privateKey: SP.key.toPem(), certificate: SP.cert.toPem() };
const SHA256 = {
  signatureMethod: SecurityDocument.RSA_SHA256,
  digestMethod: SecurityDocument.SHA256,
};

describe("OneLogin::RubySaml::Logoutrequest", () => {
  const send = async (options: Record<string, unknown> = {}, params = {}) => {
    const sent = new Logoutrequest();
    const url = await sent.create(build(options), params);
    return { sent, url, ...parse(url, "SAMLRequest") };
  };

  it("carries its id and who is leaving", async () => {
    const { sent, base, searchParams, root, text } = await send({
      nameIdentifierValue: NAME_ID,
      nameIdentifierFormat: "urn:f",
      sessionindex: "_session",
      idpNameQualifier: "idp",
      spNameQualifier: "q",
    });
    expect([base, searchParams.get("tenant")]).toEqual(["https://idp.example.com/slo", "1"]);
    expect(root.getAttribute("ID")).toBe(sent.uuid);
    expect([text("NameID"), text("SessionIndex"), text("Issuer")]).toEqual([
      NAME_ID,
      "_session",
      "sp",
    ]);
    const nameId = root.atXpath("//*[local-name(.)='NameID']")!;
    expect(
      ["Format", "NameQualifier", "SPNameQualifier"].map((name) => nameId.getAttribute(name)),
    ).toEqual(["urn:f", "idp", "q"]);
  });

  it("names nobody it does not know", async () => {
    const { root, text } = await send();
    expect(text("NameID")).toMatch(/^_[0-9a-f-]{36}$/);
    expect(text("SessionIndex")).toBeNull();
    expect(root.atXpath("//*[local-name(.)='NameID']")!.getAttribute("Format")).toBe(
      "urn:oasis:names:tc:SAML:2.0:nameid-format:transient",
    );
  });

  it("is signed with logoutRequestsSigned alone", async () => {
    const { url } = await send(
      { ...SIGNING, security: { ...SHA256, logoutRequestsSigned: true } },
      { RelayState: "/a b" },
    );
    expect([isSignedBy(url, SP), isSignedBy(url, OTHER)]).toEqual([true, false]);
    for (const security of [{}, { authnRequestsSigned: true, logoutResponsesSigned: true }]) {
      const { searchParams } = await send({ ...SIGNING, security: { ...SHA256, ...security } });
      expect([searchParams.has("Signature"), searchParams.has("SigAlg")]).toEqual([false, false]);
    }
  });

  it("carries an empty RelayState only when unsigned", async () => {
    const empty = { RelayState: "" };
    expect((await send({}, empty)).searchParams.get("RelayState")).toBe("");
    expect((await send({}, { RelayState: null })).searchParams.has("RelayState")).toBe(false);
    const signed = await send({ ...SIGNING, security: { logoutRequestsSigned: true } }, empty);
    expect(signed.searchParams.has("RelayState")).toBe(false);
  });
});

describe("OneLogin::RubySaml::SloLogoutresponse", () => {
  const send = async (
    options: Record<string, unknown> = {},
    params = {},
    message: string | null = null,
  ) => {
    const sent = new SloLogoutresponse();
    const url = await sent.create(build(options), "_request", message, params);
    return { sent, url, ...parse(url, "SAMLResponse") };
  };

  it("answers the request it is given", async () => {
    const { sent, root, base } = await send();
    expect(["ID", "InResponseTo", "Destination"].map((name) => root.getAttribute(name))).toEqual([
      sent.uuid,
      "_request",
      SLO,
    ]);
    expect(base).toBe("https://idp.example.com/slo");
    expect(root.toString()).toContain("urn:oasis:names:tc:SAML:2.0:status:Success");
  });

  it("goes to idpSloResponseServiceUrl when it is set", async () => {
    const answered = await send({ idpSloResponseServiceUrl: "https://idp.example.com/answer" });
    expect(answered.base).toBe("https://idp.example.com/answer");
  });

  it("carries a StatusMessage after its StatusCode", async () => {
    const statusOf = ({ root }: Awaited<ReturnType<typeof send>>) => {
      expect(SamlMessage.schema().validate(root.document as Document)).toEqual([]);
      const status = root.xpath("p:Status/*", SamlMessage.SAML_NAMESPACES).toA();
      return status.map((node) => [node.name, node.content]);
    };
    expect(statusOf(await send())).toEqual([
      ["StatusCode", ""],
      ["StatusMessage", "Successfully Signed Out"],
    ]);
    const message = `</samlp:Status> & "$&" 'é'`;
    const signed = await send(
      { ...SIGNING, security: { ...SHA256, logoutResponsesSigned: true } },
      {},
      message,
    );
    expect(statusOf(signed)).toEqual([
      ["StatusCode", ""],
      ["StatusMessage", message],
    ]);
    expect(isSignedBy(signed.url, SP)).toBe(true);
  });

  it("is signed with logoutResponsesSigned alone", async () => {
    const { url } = await send({
      ...SIGNING,
      security: { ...SHA256, logoutResponsesSigned: true },
    });
    expect([isSignedBy(url, SP), isSignedBy(url, OTHER)]).toEqual([true, false]);
    const { searchParams } = await send({ ...SIGNING, security: { logoutRequestsSigned: true } });
    expect(searchParams.has("Signature")).toBe(false);
  });

  it("carries an empty RelayState only when unsigned", async () => {
    const empty = { RelayState: "" };
    expect((await send({}, empty)).searchParams.get("RelayState")).toBe("");
    const signed = await send({ ...SIGNING, security: { logoutResponsesSigned: true } }, empty);
    expect(signed.searchParams.has("RelayState")).toBe(false);
  });
});
