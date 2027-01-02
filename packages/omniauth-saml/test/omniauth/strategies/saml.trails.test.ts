import { OmniAuth, Strategies } from "@blazetrails/omniauth";
import { Builder } from "@blazetrails/omniauth/builder.js";
import type { MockResponse } from "@blazetrails/rack";
import { Session } from "@blazetrails/rack-test";
import { Base64 } from "@blazetrails/ruby-compat/base64";
import { OpenSSL } from "@blazetrails/ruby-compat/openssl";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { SAML, ValidationError } from "../../../lib/omniauth-saml.js";
import { Response } from "../../../lib/ruby-saml/response.js";
import { ValidationError as RubySamlValidationError } from "../../../lib/ruby-saml/validation-error.js";
import { SecurityDocument } from "../../../lib/ruby-saml/xml-security.js";
import { SamlTestCase, type SamlOptions } from "../../helper.js";
import {
  ACS_URL,
  IDP,
  IDP_ENTITY_ID,
  NAME_ID,
  OTHER,
  SP,
  SP_ENTITY_ID,
  assertion,
  at,
  encode,
  encryptElement,
  fingerprint,
  response,
  sign,
} from "../../support/messages.js";

const SLO = "https://idp.example.com/slo";
const NAMESPACES =
  'xmlns:samlp="urn:oasis:names:tc:SAML:2.0:protocol" xmlns:saml="urn:oasis:names:tc:SAML:2.0:assertion"';

let options: SamlOptions;
let test: SamlTestCase;

beforeEach(() => {
  options = {
    idpSsoServiceUrl: "https://idp.example.com/sso",
    idpSloServiceUrl: SLO,
    idpCert: IDP.cert.toPem(),
    spEntityId: SP_ENTITY_ID,
    assertionConsumerServiceUrl: ACS_URL,
  };
  test = new SamlTestCase(options);
});

const signedResponse = (keys = IDP) =>
  encode(response({ body: sign(assertion(), "Assertion", keys) }));

const callback = (SAMLResponse?: string) =>
  test.post("/auth/saml/callback", SAMLResponse === undefined ? {} : { SAMLResponse });

describe("signing in", () => {
  it("goes through the mounted middleware", async () => {
    const builder = new Builder(null, {}, (b) => {
      (b as Builder).provider("saml", options);
      b.run(async (env: Record<string, unknown>) => [
        200,
        {},
        [JSON.stringify([(env["omniauth.auth"] as { uid: string }).uid, env["rack.session"]])],
      ]);
    });
    const env = { "rack.session": {} };
    const app = new Session(builder as never);
    await app.post("/auth/saml", {}, env);
    expect(app.lastResponse().location).toMatch(/^https:\/\/idp\.example\.com\/sso\?SAMLRequest=/);
    await app.post("/auth/saml/callback", { SAMLResponse: signedResponse() }, env);
    const [uid, session] = JSON.parse(app.lastResponse().body);
    expect(uid).toBe(NAME_ID);
    expect(session).toMatchObject({ saml_uid: NAME_ID, saml_session_index: "_session" });
  });

  it("is registered by name", () => {
    expect(Strategies.SAML).toBe(SAML);
    expect(OmniAuth.Utils.camelize("saml")).toBe("SAML");
  });

  it("fills the auth hash", async () => {
    await callback(signedResponse());
    const auth = test.lastRequest.env["omniauth.auth"];
    expect([auth.provider, auth.uid, auth.info.email]).toEqual(["saml", NAME_ID, NAME_ID]);
    expect(auth.extra.sessionIndex).toBe("_session");
    expect(auth.extra.responseObject.nameId).toBe(NAME_ID);
    expect(auth.extra.rawInfo.multi("email")).toEqual([NAME_ID]);
  });

  it.each<[string, () => [string | undefined, SamlOptions]]>([
    ["a bad signature", () => [signedResponse(OTHER), {}]],
    [
      "a bad fingerprint",
      () => [signedResponse(), { idpCert: null, idpCertFingerprint: fingerprint(OTHER) }],
    ],
    [
      "an expired response",
      () => [
        encode(
          response({ body: sign(assertion({ conditionTimes: `NotOnOrAfter="${at(-60)}"` })) }),
        ),
        {},
      ],
    ],
    ["no SAMLResponse", () => [undefined, {}]],
    ["a response that is not a string", () => [["a"] as unknown as string, {}]],
    ["another issuer", () => [signedResponse(), { idpEntityId: "https://other" }]],
  ])("leaves nothing behind after %s", async (_name, build) => {
    const [message, settings] = build();
    Object.assign(options, settings);
    const failed = await callback(message);
    expect(failed.location).toMatch(/^\/auth\/failure\?message=invalid-ticket/);
    expect(test.rackSession).not.toHaveProperty("saml_uid");
    expect(test.lastRequest.env).not.toHaveProperty("omniauth.auth");
    expect(test.lastRequest.env["omniauth.error.type"]).toBe("invalid-ticket");
  });

  it("waits for the response to be found valid", async () => {
    const isValid = vi.spyOn(Response.prototype, "isValid").mockResolvedValue(false);
    try {
      expect((await callback(signedResponse())).location).toMatch(/invalid-ticket/);
      expect(test.rackSession).not.toHaveProperty("saml_uid");
    } finally {
      isValid.mockRestore();
    }
  });

  it("passes the response options on", async () => {
    options.matchesRequestId = "_mine";
    expect((await callback(signedResponse())).location).toMatch(/invalid-ticket/);
  });

  it("answers the fingerprint of the certificate in the response", async () => {
    await callback(signedResponse());
    const strategy = new SAML(null, options);
    strategy.env = test.lastRequest.env;
    expect(strategy.responseFingerprint()).toBe(fingerprint(IDP));
  });
});

describe("the request to the identity provider", () => {
  const authnRequest = async (params: object = {}) => {
    const { location } = await test.post("/auth/saml", params);
    const { searchParams } = new URL(location!);
    const xml = new TextDecoder().decode(Base64.decode64(searchParams.get("SAMLRequest")!));
    return { location: location!, searchParams, xml };
  };

  beforeEach(() => {
    options.compressRequest = false;
  });

  it("has a RequestedAuthnContext only with authnContext", async () => {
    expect((await authnRequest()).xml).not.toContain("RequestedAuthnContext");
    test = new SamlTestCase({ ...options, authnContext: "urn:c" });
    expect((await authnRequest()).xml).toMatch(/RequestedAuthnContext.*urn:c/s);
  });

  it("is signed only with authnRequestsSigned", async () => {
    options.privateKey = SP.key.toPem();
    const { searchParams } = await authnRequest();
    expect([searchParams.has("SigAlg"), searchParams.has("Signature")]).toEqual([false, false]);

    const security = { authnRequestsSigned: true, signatureMethod: SecurityDocument.RSA_SHA256 };
    test = new SamlTestCase({ ...options, security });
    const signed = await authnRequest({ RelayState: "/a b" });
    const [, query, signature] = /\?(.*)&Signature=([^&]*)$/.exec(signed.location)!;
    const isSigned = ({ key }: typeof SP) =>
      key.publicKey.verify(
        OpenSSL.Digest.SHA256,
        Base64.decode64(decodeURIComponent(signature)),
        query,
      );
    expect([isSigned(SP), isSigned(OTHER)]).toEqual([true, false]);
    expect(signed.searchParams.get("RelayState")).toBe("/a b");
  });

  it("forwards the runtime params and no other", async () => {
    options.idpSsoServiceUrlRuntimeParams = { RelayState: "RelayState", login: "login_hint" };
    const { searchParams } = await authnRequest({ RelayState: "r", login: "l", other: "o" });
    expect([...searchParams.keys()]).toEqual(["SAMLRequest", "RelayState", "login_hint"]);
  });
});

const logoutRequest = (nameId = NAME_ID, attributes = 'ID="_request" Version="2.0"') =>
  encode(
    `<samlp:LogoutRequest ${NAMESPACES} ${attributes} IssueInstant="${at(0)}"><saml:Issuer>${IDP_ENTITY_ID}</saml:Issuer>${nameId.startsWith("<") ? nameId : nameId && `<saml:NameID>${nameId}</saml:NameID>`}</samlp:LogoutRequest>`,
  );

const logoutResponse = (inResponseTo: string) =>
  encode(
    `<samlp:LogoutResponse ${NAMESPACES} ID="_answer" InResponseTo="${inResponseTo}" Version="2.0" IssueInstant="${at(0)}"><saml:Issuer>${IDP_ENTITY_ID}</saml:Issuer><samlp:Status><samlp:StatusCode Value="urn:oasis:names:tc:SAML:2.0:status:Success"/></samlp:Status></samlp:LogoutResponse>`,
  );

describe("a logout started by the identity provider", () => {
  let destroyed: number;
  const slo = (params: object, session: object = { saml_uid: NAME_ID }) =>
    test.post("/auth/saml/slo", params, { "rack.session": { ...session } });

  beforeEach(() => {
    destroyed = 0;
    options.idpSloSessionDestroy = async (_env: unknown, session: Record<string, unknown>) => {
      await new Promise((resolve) => setImmediate(resolve));
      delete session.saml_uid;
      destroyed += 1;
    };
  });

  it("ends the session and answers the request", async () => {
    const { location } = await slo({ SAMLRequest: logoutRequest() });
    expect(destroyed).toBe(1);
    expect(test.rackSession).toEqual({});
    const { searchParams } = new URL(location!);
    expect(location).toMatch(/^https:\/\/idp\.example\.com\/slo\?SAMLResponse=/);
    expect(searchParams.has("Signature")).toBe(false);
  });

  it("clears the whole session by default", async () => {
    delete options.idpSloSessionDestroy;
    await slo({ SAMLRequest: logoutRequest() }, { saml_uid: NAME_ID, cart: 1 });
    expect(test.rackSession).toEqual({});
  });

  it("compares a decrypted EncryptedID with the session's", async () => {
    options.privateKey = SP.key.toPem();
    const encrypted = (text: string) =>
      encryptElement("EncryptedID", `<saml:NameID>${text}</saml:NameID>`);
    await expect(slo({ SAMLRequest: logoutRequest(await encrypted("other")) })).rejects.toThrow(
      new ValidationError("SAML failed to process LogoutRequest ()"),
    );
    expect(destroyed).toBe(0);
    test = new SamlTestCase(options);
    await slo({ SAMLRequest: logoutRequest(await encrypted(NAME_ID)) });
    expect(destroyed).toBe(1);
  });

  it("is rejected without running the callback", async () => {
    const failure = "SAML failed to process LogoutRequest";
    const forged = {
      SAMLRequest: logoutRequest(),
      SigAlg: SecurityDocument.RSA_SHA256,
      Signature: "AAAA",
    };
    for (const [params, session, message] of [
      [forged, undefined, `${failure} (Invalid Signature on Logout Request)`],
      [{ SAMLRequest: logoutRequest("other") }, undefined, `${failure} ()`],
      [{ SAMLRequest: logoutRequest() }, {}, `${failure} ()`],
      [
        { SAMLRequest: logoutRequest("") },
        {},
        `${failure} (Invalid SAML Logout Request. Not match the saml-schema-protocol-2.0.xsd)`,
      ],
      [
        { SAMLRequest: logoutRequest(NAME_ID, 'Version="2.0"') },
        undefined,
        `${failure} (Missing ID attribute on Logout Request)`,
      ],
    ] as const) {
      test = new SamlTestCase(options);
      await expect(slo(params, session)).rejects.toThrow(new ValidationError(message));
    }
    expect(destroyed).toBe(0);
  });

  it("is rejected with ruby-saml's error when soft is false", async () => {
    options.soft = false;
    await slo({ SAMLRequest: logoutRequest(NAME_ID, 'Version="2.0"') });
    const error = test.lastRequest.env["omniauth.error"];
    expect(error).toBeInstanceOf(RubySamlValidationError);
    expect(error.message).toBe("Missing ID attribute on Logout Request");
    expect(destroyed).toBe(0);
  });
});

describe("a logout started by the app", () => {
  const session = { saml_uid: NAME_ID, saml_session_index: "_session", kept: 1 };
  const spslo = (params: object = {}) =>
    test.post("/auth/saml/spslo", params, { "rack.session": { ...session } });
  const answer = (inResponseTo: string, params: object = {}) =>
    test.post("/auth/saml/slo", { SAMLResponse: logoutResponse(inResponseTo), ...params });

  it("ends the session when its own request is answered", async () => {
    options.sloDefaultRelayState = "/bye";
    const { location } = await spslo();
    expect(location).toMatch(/^https:\/\/idp\.example\.com\/slo\?SAMLRequest=/);
    const id = test.rackSession.saml_transaction_id as string;
    expect(id).toMatch(/^_[0-9a-f-]{36}$/);

    const pending = { ...session, saml_transaction_id: id };
    const rejected = await answer("_other");
    expect(rejected.location).toMatch(/^\/auth\/failure\?/);
    expect(test.lastRequest.env["omniauth.error"].message).toMatch(
      /^The InResponseTo of the Logout Response: _other, does not match/,
    );
    expect(test.rackSession).toEqual(pending);

    expect((await answer(id)).location).toBe("/bye");
    expect(test.rackSession).toEqual({ kept: 1 });
  });

  describe("follows RelayState", () => {
    const follow = async (RelayState: string): Promise<MockResponse["location"]> => {
      test = new SamlTestCase(options);
      return (await answer("_x", { RelayState })).location;
    };

    beforeEach(() => {
      options.sloDefaultRelayState = "/default";
    });

    it("to a relative path alone", async () => {
      expect(await follow("/team?a=1")).toBe("/team?a=1");
      for (const state of [
        "//evil.com",
        "/\\evil.com",
        "https://evil.com/",
        "javascript:alert(1)",
        "http://[",
        "team",
        "",
      ]) {
        expect([state, await follow(state)]).toEqual([state, "/default"]);
      }
    });

    it("as a validator says, once it has said it", async () => {
      options.sloRelayStateValidator = async (state: string) => {
        await new Promise((resolve) => setImmediate(resolve));
        return state === "/yes";
      };
      expect([await follow("/yes"), await follow("/no")]).toEqual(["/yes", "/default"]);
    });

    it("to a default that is awaited", async () => {
      options.sloDefaultRelayState = async () => "/later";
      expect(await follow("//evil.com")).toBe("/later");
    });
  });
});
