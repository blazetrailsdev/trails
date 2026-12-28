import { Nokogiri } from "@blazetrails/nokogiri";
import { OmniAuth } from "@blazetrails/omniauth";
import type { ClassMethodsHost } from "@blazetrails/omniauth/strategy/class-methods.js";
import { Utils, type MockResponse } from "@blazetrails/rack";
import { Base64 } from "@blazetrails/ruby-compat/base64";
import { OpenSSL } from "@blazetrails/ruby-compat/openssl";
import { URI } from "@blazetrails/ruby-compat/uri";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SAML, ValidationError } from "../../../lib/omniauth-saml.js";
import { Response } from "../../../lib/ruby-saml/response.js";
import { SloLogoutrequest } from "../../../lib/ruby-saml/slo-logoutrequest.js";
import { SecurityDocument } from "../../../lib/ruby-saml/xml-security.js";
import { loadXml, SamlTestCase, type SamlOptions } from "../../helper.js";

const NAME_FORMAT = "urn:oasis:names:tc:SAML:2.0:attrname-format:basic";

let test: SamlTestCase;
let samlOptions: SamlOptions;

const post = (uri: string, params: object = {}, env: Record<string, unknown> = {}) =>
  test.post(uri, params, env);
const authHash = () => test.lastRequest.env["omniauth.auth"];

function failWith(actual: MockResponse, message: string): boolean {
  return actual.isRedirect && new RegExp(`\\?.*message=${message}`).test(actual.location!);
}

beforeEach(() => {
  samlOptions = {
    assertionConsumerServiceUrl: "http://localhost:9080/auth/saml/callback",
    singleLogoutServiceUrl: "http://localhost:9080/auth/saml/slo",
    idpSsoServiceUrl: "https://idp.sso.example.com/signon/29490",
    idpSloServiceUrl: "https://idp.sso.example.com/signoff/29490",
    idpCertFingerprint: "C1:59:74:2B:E8:0C:6C:A9:41:0F:6E:83:F6:D1:52:25:45:58:89:FB",
    idpSsoServiceUrlRuntimeParams: { original_param_key: "mapped_param_key" },
    nameIdentifierFormat: "urn:oasis:names:tc:SAML:1.1:nameid-format:emailAddress",
    requestAttributes: [
      { name: "email", nameFormat: NAME_FORMAT, friendlyName: "Email address" },
      { name: "name", nameFormat: NAME_FORMAT, friendlyName: "Full name" },
      { name: "first_name", nameFormat: NAME_FORMAT, friendlyName: "Given name" },
      { name: "last_name", nameFormat: NAME_FORMAT, friendlyName: "Family name" },
    ],
    attributeServiceName: "Required attributes",
  };
  test = new SamlTestCase(samlOptions);
});

describe("OmniAuth::Strategies::SAML", () => {
  const validatingRelayStateParam = (subject: (params: object) => Promise<MockResponse>) => {
    describe("when slo_relay_state_validator is not defined and default", () => {
      for (const [sloDefaultRelayState, relayStateParam, expectedRelayState] of [
        ["/signed-out", "//attacker.test", "%2Fsigned-out"],
        ["/signed-out", "javascript:alert(1)", "%2Fsigned-out"],
        ["/signed-out", "https://example.com/logout", "%2Fsigned-out"],
        ["/signed-out", "https://example.com/logout?param=1&two=two", "%2Fsigned-out"],
        ["/signed-out", "/", "%2F"],
        ["", "//attacker.test", ""],
        ["", "/team/logout", "%2Fteam%2Flogout"],
      ]) {
        describe(`when slo_default_relay_state: ${sloDefaultRelayState}, relay_state_param: ${relayStateParam}`, () => {
          it(`is expected to be_redirect.and have_attributes(location: a_string_including("RelayState=#{expected_relay_state}"))`, async () => {
            samlOptions.sloDefaultRelayState = sloDefaultRelayState;
            const response = await subject({ RelayState: relayStateParam });
            expect(response.isRedirect).toBeTruthy();
            expect(response.location).toContain(`RelayState=${expectedRelayState}`);
          });
        });
      }
    });

    describe("when slo_relay_state_validator is overridden", () => {
      const isTrusted = (state: string) => state.startsWith("https://trusted.example.com");
      const isRequested = (state: string, req: { params: Record<string, unknown> }) =>
        state === req.params["RelayState"];

      for (const [
        sloDefaultRelayState,
        sloRelayStateValidator,
        relayStateParam,
        expectedRelayState,
      ] of [
        [
          "/signed-out",
          isTrusted,
          "https://trusted.example.com/logout",
          "https%3A%2F%2Ftrusted.example.com%2Flogout",
        ],
        ["/signed-out", isTrusted, "https://attacker.test/logout", "%2Fsigned-out"],
        ["/signed-out", isTrusted, "/safe/path", "%2Fsigned-out"],
        ["/signed-out", isRequested, "/team/logout", "%2Fteam%2Flogout"],
        ["/signed-out", null, "//attacker.test", "%2Fsigned-out"],
        ["/signed-out", false, "//attacker.test", "%2Fsigned-out"],
        ["/signed-out", (_: string) => false, "//attacker.test", "%2Fsigned-out"],
        ["/signed-out", (_: string) => true, "javascript:alert(1)", "javascript%3Aalert%281%29"],
        [null, true, "https://example.com/logout", "https%3A%2F%2Fexample.com%2Flogout"],
        [null, true, "javascript:alert(1)", "javascript%3Aalert%281%29"],
        [null, true, "/", "%2F"],
      ] as const) {
        describe(`when slo_default_relay_state: ${sloDefaultRelayState}, slo_relay_state_validator: ${sloRelayStateValidator}, relay_state_param: ${relayStateParam}`, () => {
          it(`is expected to be_redirect.and have_attributes(location: a_string_including("RelayState=#{expected_relay_state}"))`, async () => {
            Object.assign(samlOptions, { sloDefaultRelayState, sloRelayStateValidator });
            const response = await subject({ RelayState: relayStateParam });
            expect(response.isRedirect).toBeTruthy();
            expect(response.location).toContain(`RelayState=${expectedRelayState}`);
          });
        });
      }
    });
  };

  describe("POST /auth/saml", () => {
    describe("without idp runtime params present", () => {
      beforeEach(async () => {
        await post("/auth/saml");
      });

      it("should get authentication page", () => {
        expect(test.lastResponse.isRedirect).toBeTruthy();
        expect(test.lastResponse.location).toMatch(/https:\/\/idp.sso.example.com\/signon\/29490/);
        expect(test.lastResponse.location).toMatch(/\?SAMLRequest=/);
        expect(test.lastResponse.location).not.toMatch(/mapped_param_key/);
        expect(test.lastResponse.location).not.toMatch(/original_param_key/);
      });
    });

    describe("with idp runtime params", () => {
      beforeEach(async () => {
        await post("/auth/saml", {
          original_param_key: "original_param_value",
          mapped_param_key: "mapped_param_value",
        });
      });

      it("should get authentication page", () => {
        expect(test.lastResponse.isRedirect).toBeTruthy();
        expect(test.lastResponse.location).toMatch(/https:\/\/idp.sso.example.com\/signon\/29490/);
        expect(test.lastResponse.location).toMatch(/\?SAMLRequest=/);
        expect(test.lastResponse.location).toMatch(/&mapped_param_key=original_param_value/);
        expect(test.lastResponse.location).not.toMatch(/original_param_key/);
      });
    });

    describe("with RelayState param", () => {
      const subject = () => post("/auth/saml", { RelayState: "RELAY_STATE_VALUE" });

      it("should get authentication page", async () => {
        await subject();
        expect(test.lastResponse.isRedirect).toBeTruthy();
        expect(test.lastResponse.location).toMatch(
          /^https:\/\/idp.sso.example.com\/signon\/29490\?SAMLRequest=.*&RelayState=RELAY_STATE_VALUE$/,
        );
      });

      describe("when test_mode is enabled", () => {
        beforeEach(() => {
          OmniAuth.config().testMode = true;
        });

        afterEach(() => {
          OmniAuth.config().testMode = false;
        });

        it("should redirect to local saml callback page", async () => {
          await subject();
          expect(test.lastResponse.isRedirect).toBeTruthy();
          expect(test.lastResponse.location).toEqual(
            "http://example.org/auth/saml/callback?RelayState=RELAY_STATE_VALUE",
          );
        });
      });
    });

    describe("when the assertion_consumer_service_url is the default", () => {
      beforeEach(() => {
        samlOptions.compressRequest = false;
        delete samlOptions.assertionConsumerServiceUrl;
      });

      it("should send the current callback_url as the assertion_consumer_service_url", async () => {
        for (const host of ["foo.example.com", "bar.example.com"]) {
          await post(`https://${host}/auth/saml`);

          expect(test.lastResponse.isRedirect).toBeTruthy();

          const location = URI.parse(test.lastResponse.location!);
          const query = Utils.parseQuery(location.query!);
          expect(query).toHaveProperty("SAMLRequest");

          const request = Nokogiri.XML(
            new TextDecoder().decode(Base64.decode64(query["SAMLRequest"] as string)),
          );
          expect(request.root).not.toBeNull();

          const acs = request.root!.getAttribute("AssertionConsumerServiceURL");
          expect(acs).toEqual(`https://${host}/auth/saml/callback`);
        }
      });
    });

    describe("when authn request signing is requested", () => {
      const subject = () => post("/auth/saml");

      const privateKey = OpenSSL.PKey.RSA.generate(2048);

      beforeEach(() => {
        samlOptions.compressRequest = false;

        samlOptions.privateKey = privateKey.toPem();
        samlOptions.security = {
          authnRequestsSigned: true,
          signatureMethod: SecurityDocument.RSA_SHA256,
        };
      });

      it("should sign the request", async () => {
        expect((await subject()).isRedirect).toBeTruthy();

        const location = URI.parse(test.lastResponse.location!);
        const query = Utils.parseQuery(location.query!);
        expect(query).toHaveProperty("SAMLRequest");
        expect(query).toHaveProperty("Signature");
        expect(query).toHaveProperty("SigAlg");

        expect(query["SigAlg"]).toEqual(SecurityDocument.RSA_SHA256);
      });
    });
  });

  describe("POST /auth/saml/callback", () => {
    let xml: string;

    const postCallbackResponse = (params: object = { SAMLResponse: loadXml(xml) }) =>
      post("/auth/saml/callback", params);

    const now = (...args: Parameters<typeof Date.UTC>) =>
      vi.useFakeTimers({ toFake: ["Date"], now: Date.UTC(...args) });

    beforeEach(() => {
      xml = "example_response";
      now(2012, 10, 8, 20, 40, 0);
    });

    afterEach(() => {
      vi.useRealTimers();
    });

    describe("when the response is valid", () => {
      it("should set the uid to the nameID in the SAML response", async () => {
        await postCallbackResponse();

        expect(authHash()["uid"]).toEqual("_1f6fcf6be5e13b08b1e3610e7ff59f205fbd814f23");
      });

      it("should set the raw info to all attributes", async () => {
        await postCallbackResponse();

        expect({ ...authHash()["extra"]["rawInfo"].all() }).toEqual({
          first_name: ["Rajiv"],
          last_name: ["Manglani"],
          email: ["user@example.com"],
          company_name: ["Example Company"],
          fingerprint: samlOptions.idpCertFingerprint,
        });
      });

      it("should set the response_object to the response object from ruby_saml response", async () => {
        await postCallbackResponse();

        expect(authHash()["extra"]["responseObject"]).toBeInstanceOf(Response);
      });
    });

    describe("when the assertion_consumer_service_url is the default", () => {
      beforeEach(() => {
        delete samlOptions.assertionConsumerServiceUrl;
        OmniAuth.config().fullHost = "http://localhost:9080";
      });

      afterEach(() => {
        OmniAuth.config().fullHost = null;
      });

      it("is expected not to fail_with(:invalid_ticket)", async () => {
        expect(failWith(await postCallbackResponse(), "invalid-ticket")).toBe(false);
      });
    });

    describe("when there is no SAMLResponse parameter", () => {
      it("is expected to fail_with(:invalid_ticket)", async () => {
        expect(failWith(await postCallbackResponse({}), "invalid-ticket")).toBe(true);
      });
    });

    describe("when there is no name id in the XML", () => {
      beforeEach(() => {
        xml = "no_name_id";
        now(2012, 10, 8, 23, 55, 0);
      });

      it("is expected to fail_with(:invalid_ticket)", async () => {
        expect(failWith(await postCallbackResponse(), "invalid-ticket")).toBe(true);
      });
    });

    describe("when the fingerprint is invalid", () => {
      beforeEach(() => {
        samlOptions.idpCertFingerprint =
          "00:00:00:00:00:0C:6C:A9:41:0F:6E:83:F6:D1:52:25:45:58:89:FB";
      });

      it("is expected to fail_with(:invalid_ticket)", async () => {
        expect(failWith(await postCallbackResponse(), "invalid-ticket")).toBe(true);
      });
    });

    describe("when the digest is invalid", () => {
      beforeEach(() => {
        xml = "digest_mismatch";
      });

      it("is expected to fail_with(:invalid_ticket)", async () => {
        expect(failWith(await postCallbackResponse(), "invalid-ticket")).toBe(true);
      });
    });

    describe("when the signature is invalid", () => {
      beforeEach(() => {
        xml = "invalid_signature";
      });

      it("is expected to fail_with(:invalid_ticket)", async () => {
        expect(failWith(await postCallbackResponse(), "invalid-ticket")).toBe(true);
      });
    });

    describe("when the response is stale", () => {
      beforeEach(() => {
        xml = "example_response";
        now(2012, 10, 8, 20, 45, 0);
      });

      describe("without :allowed_clock_drift option", () => {
        it("is expected to fail_with(:invalid_ticket)", async () => {
          expect(failWith(await postCallbackResponse(), "invalid-ticket")).toBe(true);
        });
      });

      describe("with :allowed_clock_drift option", () => {
        beforeEach(() => {
          samlOptions.allowedClockDrift = 60;
        });

        it("is expected not to fail_with(:invalid_ticket)", async () => {
          expect(failWith(await postCallbackResponse(), "invalid-ticket")).toBe(false);
        });
      });
    });

    describe("when response has custom attributes", () => {
      beforeEach(async () => {
        xml = "custom_attributes";
        samlOptions.attributeStatements = {
          email: ["http://schemas.xmlsoap.org/ws/2005/05/identity/claims/emailaddress"],
          firstName: ["http://schemas.xmlsoap.org/ws/2005/05/identity/claims/givenname"],
          lastName: ["http://schemas.xmlsoap.org/ws/2005/05/identity/claims/surname"],
        };

        await postCallbackResponse();
      });

      it("should obey attribute statements mapping", () => {
        expect(Object.fromEntries(authHash().get("info").entries())).toEqual({
          firstName: "Rajiv",
          lastName: "Manglani",
          email: "user@example.com",
          name: null,
        });
      });
    });

    describe("when using custom user id attribute", () => {
      beforeEach(async () => {
        xml = "custom_attributes";
        samlOptions.uidAttribute =
          "http://schemas.xmlsoap.org/ws/2005/05/identity/claims/emailaddress";

        await postCallbackResponse();
      });

      it("should return user id attribute", () => {
        expect(authHash().get("uid")).toEqual("user@example.com");
      });
    });

    describe("when using custom user id attribute, but it is missing", () => {
      beforeEach(() => {
        samlOptions.uidAttribute = "missing_attribute";
      });

      it("should fail to authenticate", async () => {
        expect(failWith(await postCallbackResponse(), "invalid-ticket")).toBe(true);
        expect(test.lastRequest.env["omniauth.error"].constructor).toBe(ValidationError);
        expect(test.lastRequest.env["omniauth.error"].message).toEqual(
          "SAML response missing 'missing_attribute' attribute",
        );
      });
    });
  });

  describe("POST /auth/saml/slo", () => {
    beforeEach(() => {
      samlOptions.spEntityId = "https://idp.sso.example.com/metadata/29490";
    });

    describe("when response is a logout response", () => {
      const postSloResponse = (relayState: string) =>
        post(
          "/auth/saml/slo",
          { SAMLResponse: loadXml("example_logout_response"), RelayState: relayState },
          {
            "rack.session": { saml_transaction_id: "_3fef1069-d0c6-418a-b68d-6f008a4787e9" },
          },
        );

      describe("when relay state is relative", () => {
        it("redirects to the relaystate", async () => {
          await postSloResponse("/signed-out");

          expect(test.lastResponse.isRedirect).toBeTruthy();
          expect(test.lastResponse.location).toEqual("/signed-out");
        });
      });

      describe("when relay state is an absolute https URL", () => {
        it("redirects without a location header", async () => {
          await postSloResponse("https://example.com/");

          expect(test.lastResponse.isRedirect).toBeTruthy();
          expect(test.lastResponse.headers).toHaveProperty("location", null);
        });
      });

      describe("when slo_default_relay_state is present", () => {
        beforeEach(() => {
          samlOptions.sloDefaultRelayState = "/signed-out";
        });

        describe("when response relay state is valid", () => {
          it("is expected to be_redirect.and have_attributes(location: '/safe/logout')", async () => {
            const response = await postSloResponse("/safe/logout");
            expect(response.isRedirect).toBeTruthy();
            expect(response.location).toBe("/safe/logout");
          });
        });

        describe("when response relay state is invalid", () => {
          it("is expected to be_redirect.and have_attributes(location: '/signed-out')", async () => {
            const response = await postSloResponse("javascript:alert(1)");
            expect(response.isRedirect).toBeTruthy();
            expect(response.location).toBe("/signed-out");
          });
        });
      });

      describe("when slo_default_relay_state is blank", () => {
        beforeEach(() => {
          samlOptions.sloDefaultRelayState = null;
        });

        describe("when response relay state is valid", () => {
          it("is expected to be_redirect.and have_attributes(location: '/safe/logout')", async () => {
            const response = await postSloResponse("/safe/logout");
            expect(response.isRedirect).toBeTruthy();
            expect(response.location).toBe("/safe/logout");
          });
        });

        describe("when response relay state is invalid", () => {
          it("is expected to be_redirect.and have_attributes(location: nil)", async () => {
            const response = await postSloResponse("javascript:alert(1)");
            expect(response.isRedirect).toBeTruthy();
            expect(response.location).toBeNull();
          });
        });
      });
    });

    describe("when request is a logout request", () => {
      const defaultParams = () => ({
        SAMLRequest: loadXml("example_logout_request"),
        RelayState: "https://example.com/",
      });
      const subject = (params: object = defaultParams()) =>
        post("/auth/saml/slo", params, { "rack.session": { saml_uid: "username@example.com" } });

      describe("when logout request is valid", () => {
        beforeEach(async () => {
          await subject({ ...defaultParams(), RelayState: "/logout" });
        });

        it("should redirect to logout response", () => {
          expect(test.lastResponse.isRedirect).toBeTruthy();
          expect(test.lastResponse.location).toMatch(
            /https:\/\/idp.sso.example.com\/signoff\/29490/,
          );
          expect(test.lastResponse.location).toMatch(/RelayState=%2Flogout/);
        });
      });

      validatingRelayStateParam((params) => subject({ ...defaultParams(), ...params }));

      describe("when slo_default_relay_state is blank", () => {
        beforeEach(() => {
          samlOptions.sloDefaultRelayState = null;
        });

        describe("when request relay state is invalid", () => {
          it("redirects without including a RelayState parameter", async () => {
            await subject({
              SAMLRequest: loadXml("example_logout_request"),
              RelayState: "javascript:alert(1)",
            });

            expect(test.lastResponse.isRedirect).toBeTruthy();
            expect(test.lastResponse.location).toMatch(
              /https:\/\/idp\.sso\.example\.com\/signoff\/29490/,
            );
            expect(test.lastResponse.location).not.toMatch(/RelayState=/);
          });
        });
      });

      describe("with a custom relay state validator", () => {
        beforeEach(() => {
          samlOptions.sloRelayStateValidator = (relayState: string, rackRequest: object) => {
            expect("params" in rackRequest).toBe(true);
            return relayState === "custom-state";
          };
        });

        it("is expected to be_redirect.and have_attributes(location: a_string_matching(/RelayState=custom-state/))", async () => {
          const response = await subject({ ...defaultParams(), RelayState: "custom-state" });
          expect(response.isRedirect).toBeTruthy();
          expect(response.location).toMatch(/RelayState=custom-state/);
        });
      });

      describe("when request is an invalid logout request", () => {
        beforeEach(() => {
          vi.spyOn(SloLogoutrequest.prototype, "isValid").mockImplementation(async function (
            this: SloLogoutrequest,
          ) {
            this.errors = ["Blank logout request"];
            return false;
          });
        });

        afterEach(() => {
          vi.restoreAllMocks();
        });

        it("should raise an exception", async () => {
          await expect(subject()).rejects.toThrow(
            new ValidationError("SAML failed to process LogoutRequest (Blank logout request)"),
          );
        });
      });

      describe("when request is a logout request but the request param is missing", () => {
        it("should raise an exception", async () => {
          await expect(subject({})).rejects.toThrow(
            new ValidationError("SAML logout response/request missing"),
          );
        });
      });
    });

    describe("when SLO is disabled", () => {
      beforeEach(async () => {
        samlOptions.sloEnabled = false;
        await post("/auth/saml/slo");
      });

      it("should return not implemented", () => {
        expect(test.lastResponse.status).toEqual(501);
        expect(test.lastResponse.body).toEqual("Not Implemented");
      });
    });
  });

  describe("POST /auth/saml/spslo", () => {
    const subject = (params: object = {}) => post("/auth/saml/spslo", params);

    const testDefaultRelayState = async (defaultRelayState: unknown) => {
      samlOptions.sloDefaultRelayState = defaultRelayState;
      await post("/auth/saml/spslo");

      expect(test.lastResponse.isRedirect).toBeTruthy();
      expect(test.lastResponse.location).toMatch(/https:\/\/idp.sso.example.com\/signoff\/29490/);
      expect(test.lastResponse.location).toMatch(/RelayState=https%3A%2F%2Fexample.com%2F/);
    };

    it("should redirect to logout request", async () => {
      await testDefaultRelayState("https://example.com/");
    });

    it("should redirect to logout request with a block", async () => {
      await testDefaultRelayState(() => "https://example.com/");
    });

    it("should redirect to logout request with a block with a request parameter", async () => {
      await testDefaultRelayState((_request: unknown) => "https://example.com/");
    });

    validatingRelayStateParam((params) => subject(params));

    describe("when slo_default_relay_state is blank", () => {
      beforeEach(() => {
        samlOptions.sloDefaultRelayState = null;
      });

      it("redirects without including a RelayState parameter", async () => {
        await subject({ RelayState: "//example.com" });

        expect(test.lastResponse.isRedirect).toBeTruthy();
        expect(test.lastResponse.location).toMatch(
          /https:\/\/idp\.sso\.example\.com\/signoff\/29490/,
        );
        expect(test.lastResponse.location).not.toMatch(/RelayState=/);
      });
    });

    it("should give not implemented without an idp_slo_service_url", async () => {
      delete samlOptions.idpSloServiceUrl;
      await post("/auth/saml/spslo");

      expect(test.lastResponse.status).toEqual(501);
      expect(test.lastResponse.body).toMatch(/Not Implemented/);
    });

    describe("when SLO is disabled", () => {
      beforeEach(async () => {
        samlOptions.sloEnabled = false;
        await post("/auth/saml/spslo");
      });

      it("should return not implemented", () => {
        expect(test.lastResponse.status).toEqual(501);
        expect(test.lastResponse.body).toEqual("Not Implemented");
      });
    });
  });

  describe("POST /auth/saml/metadata", () => {
    beforeEach(async () => {
      samlOptions.spEntityId = "http://example.com/SAML";
      await post("/auth/saml/metadata");
    });

    it("should get SP metadata page", () => {
      expect(test.lastResponse.status).toEqual(200);
      expect(test.lastResponse.headers["content-type"]).toEqual("application/xml");
    });

    it("should configure attributes consuming service", () => {
      expect(test.lastResponse.body).toMatch(/AttributeConsumingService/);
      expect(test.lastResponse.body).toMatch(/first_name/);
      expect(test.lastResponse.body).toMatch(/last_name/);
      expect(test.lastResponse.body).toMatch(/Required attributes/);
      expect(test.lastResponse.body).toMatch(/entityID/);
      expect(test.lastResponse.body).toMatch(/http:\/\/example.com\/SAML/);
    });
  });

  describe("when hitting an unknown route in our sub path", () => {
    beforeEach(async () => {
      await post("/auth/saml/unknown");
    });

    it("expect(last_response.status).to eql 404", () => {
      expect(test.lastResponse.status).toBe(404);
    });
  });

  describe("when hitting a completely unknown route", () => {
    beforeEach(async () => {
      await post("/unknown");
    });

    it("expect(last_response.status).to eql 404", () => {
      expect(test.lastResponse.status).toBe(404);
    });
  });

  describe("when hitting a route that contains a substring match for the strategy name", () => {
    beforeEach(async () => {
      await post("/auth/saml2/metadata");
    });

    it("should not set the strategy", () => {
      expect(test.lastRequest.env["omniauth.strategy"] ?? null).toBeNull();
      expect(test.lastResponse.status).toBe(404);
    });
  });

  describe("subclass behavior", () => {
    it("registers subclasses in OmniAuth.strategies", () => {
      const subclass = class extends SAML {};
      (subclass as unknown as ClassMethodsHost).defaultOptions();
      expect(OmniAuth.strategies()).toContain(SAML);
      expect(OmniAuth.strategies()).toContain(subclass);
    });
  });
});
