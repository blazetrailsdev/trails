import type {} from "@blazetrails/vitest-matchers";
import {
  JWT,
  ExpiredSignature,
  ImmatureSignature,
  InvalidAudError,
  InvalidIssuerError,
} from "@blazetrails/jwt";
import { OmniAuth } from "@blazetrails/omniauth";
import type { Options } from "@blazetrails/omniauth/strategy.js";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { File } from "@blazetrails/ruby-compat/file";
import { OpenSSL } from "@blazetrails/ruby-compat/openssl";
import { SecureRandom } from "@blazetrails/ruby-compat/secure-random";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { EntraId } from "../../../lib/omniauth-entra-id.js";
import "../../helper.js";

type Params = Record<string, unknown>;

describe("OmniAuth::Strategies::EntraId", () => {
  let request: { params: Params; cookies: Params; env: Params };
  const app = () => [200, {}, ["Hello."]];

  const allowRequest = (subject: EntraId, double = request) =>
    vi.spyOn(subject, "request").mockReturnValue(double as never);

  beforeEach(() => {
    request = { params: {}, cookies: {}, env: {} };
    OmniAuth.config().testMode = true;
  });

  afterEach(() => {
    OmniAuth.config().testMode = false;
    vi.restoreAllMocks();
  });

  describe("static configuration", () => {
    const build = (options: Params = {}) =>
      new EntraId(app, {
        clientId: "id",
        clientSecret: "secret",
        tenantId: "tenant",
        ...options,
      });

    describe("#client", () => {
      it("has correct authorize url", () => {
        const subject = build();
        allowRequest(subject);
        expect(subject.client().options.authorizeUrl).toBe(
          "https://login.microsoftonline.com/tenant/oauth2/v2.0/authorize",
        );
      });

      it("has correct authorize params", async () => {
        const subject = build();
        allowRequest(subject);
        subject.client();
        expect((await subject.authorizeParams()).get("domain_hint")).toBeNull();
      });

      it("has correct token url", () => {
        const subject = build();
        allowRequest(subject);
        expect(subject.client().options.tokenUrl).toBe(
          "https://login.microsoftonline.com/tenant/oauth2/v2.0/token",
        );
      });

      describe("when a custom policy and tenant name are present", () => {
        it("generates the B2C URL", () => {
          const subject = build({ customPolicy: "my_policy", tenantName: "my_tenant" });
          allowRequest(subject);
          expect(subject.client().options.tokenUrl).toBe(
            "https://my_tenant.b2clogin.com/my_tenant.onmicrosoft.com/my_policy/oauth2/v2.0/token",
          );
        });
      });

      it("supports authorization_params", async () => {
        const subject = build({ authorizeParams: { prompt: "select_account" } });
        allowRequest(subject);
        subject.client();
        expect((await subject.authorizeParams()).get("prompt")).toBe("select_account");
      });

      describe("using client secret flow without client secret", () => {
        it("raises exception", () => {
          const subject = new EntraId(app, { clientId: "id", tenantId: "tenant" });
          expect(() => subject.client()).toThrow(
            new ArgumentError(
              "You must provide either client_secret or certificate_path and tenant_id",
            ),
          );
        });
      });

      describe("using client assertion flow", () => {
        it("raises exception when tenant id is not given", () => {
          const subject = new EntraId(app, { clientId: "id", certificatePath: "path/to/cert.p12" });
          expect(() => subject.client()).toThrow(
            new ArgumentError(
              "You must provide either client_secret or certificate_path and tenant_id",
            ),
          );
        });

        it("raises exception when certificate_path is not given", () => {
          const subject = new EntraId(app, { clientId: "id", tenantId: "tenant" });
          expect(() => subject.client()).toThrow(
            new ArgumentError(
              "You must provide either client_secret or certificate_path and tenant_id",
            ),
          );
        });

        describe("#token_params with correctly formatted request", () => {
          let subject: EntraId;
          const tokenParams = () => subject.options.tokenParams as Options;

          beforeEach(() => {
            const key = new OpenSSL.PKey.RSA(2048);
            const cert = new OpenSSL.X509.Certificate();
            cert.subject = cert.issuer = OpenSSL.X509.Name.parse("/CN=test");
            cert.notBefore = new Date();
            cert.notAfter = new Date(Date.now() + 365 * 24 * 60 * 60 * 1000);
            cert.publicKey = key.publicKey;
            cert.serial = 0x0;
            cert.version = 2;
            cert.sign(key, OpenSSL.Digest.SHA256.new());

            subject = new EntraId(app, {
              clientId: "id",
              tenantId: "tenant",
              certificatePath: "path/to/cert.p12",
            });

            const pkcs12 = OpenSSL.PKCS12.create("pass", "name", key, cert);
            vi.spyOn(File, "read").mockReturnValue(null as never);
            vi.spyOn(OpenSSL, "PKCS12").mockImplementation(function () {
              return pkcs12;
            });
            vi.spyOn(SecureRandom, "uuid").mockReturnValue("unique-jti");

            allowRequest(subject);
            subject.client();
          });

          it("has correct tenant id", () => {
            expect(tokenParams().tenant).toBe("tenant");
          });

          it("has correct client id", () => {
            expect(tokenParams().client_id).toBe("id");
          });

          it("has correct client_assertion_type", () => {
            expect(tokenParams().client_assertion_type).toBe(
              "urn:ietf:params:oauth:client-assertion-type:jwt-bearer",
            );
          });

          describe("client assertion", () => {
            it("has correct claims", () => {
              const jwt = tokenParams().client_assertion as string;
              const decodedJwt = JWT.decode(jwt, null, false)[0] as Params;
              const now = Math.floor(Date.now() / 1000);

              expect(decodedJwt.aud).toBe(
                "https://login.microsoftonline.com/tenant/oauth2/v2.0/token",
              );
              expect(decodedJwt.exp).toBeWithinDelta(now + 300, 5);
              expect(decodedJwt.iss).toBe("id");
              expect(decodedJwt.jti).toBe("unique-jti");
              expect(decodedJwt.nbf).toBeWithinDelta(now, 5);
              expect(decodedJwt.sub).toBe("id");
            });

            it("contains x5c and x5t headers", () => {
              const jwt = tokenParams().client_assertion as string;
              const headers = JWT.decode(jwt, null, false).at(-1) as Params;

              expect(headers.x5c).toBeInstanceOf(Array);
              expect(headers.x5t).toBeTypeOf("string");
            });
          });
        });
      });

      describe("overrides", () => {
        it("should override domain_hint", async () => {
          const subject = build({ domainHint: "hint" });
          allowRequest(subject);
          subject.client();
          expect((await subject.authorizeParams()).get("domain_hint")).toBe("hint");
        });

        it("overrides prompt via query parameter", async () => {
          const subject = build({ authorizeParams: { prompt: "select_account" } });
          allowRequest(subject, { params: { prompt: "consent" }, cookies: {}, env: {} });
          subject.client();
          expect((await subject.authorizeParams()).get("prompt")).toBe("consent");
        });
      });
    });
  });

  describe("static configuration - german", () => {
    const build = (options: Params = {}) =>
      new EntraId(app, {
        clientId: "id",
        clientSecret: "secret",
        tenantId: "tenant",
        baseUrl: "https://login.microsoftonline.de",
        ...options,
      });

    describe("#client", () => {
      it("has correct authorize url", () => {
        const subject = build();
        allowRequest(subject);
        expect(subject.client().options.authorizeUrl).toBe(
          "https://login.microsoftonline.de/tenant/oauth2/v2.0/authorize",
        );
      });

      it("has correct authorize params", async () => {
        const subject = build();
        allowRequest(subject);
        subject.client();
        expect((await subject.authorizeParams()).get("domain_hint")).toBeNull();
      });

      it("has correct token url", () => {
        const subject = build();
        allowRequest(subject);
        expect(subject.client().options.tokenUrl).toBe(
          "https://login.microsoftonline.de/tenant/oauth2/v2.0/token",
        );
      });

      it("has correct authorize_params", async () => {
        const subject = build();
        allowRequest(subject);
        subject.client();
        expect((await subject.authorizeParams()).get("scope")).toBe("openid profile email");
      });

      describe("when a custom policy and tenant name are present", () => {
        it("generates the B2C URL (which does not include locale)", () => {
          const subject = build({ customPolicy: "my_policy", tenantName: "my_tenant" });
          allowRequest(subject);
          expect(subject.client().options.tokenUrl).toBe(
            "https://my_tenant.b2clogin.com/my_tenant.onmicrosoft.com/my_policy/oauth2/v2.0/token",
          );
        });
      });

      describe("overrides", () => {
        it("should override domain_hint", async () => {
          const subject = build({ domainHint: "hint" });
          allowRequest(subject);
          subject.client();
          expect((await subject.authorizeParams()).get("domain_hint")).toBe("hint");
        });
      });
    });
  });

  describe("static common configuration", () => {
    let subject: EntraId;

    beforeEach(() => {
      subject = new EntraId(app, { clientId: "id", clientSecret: "secret" });
      allowRequest(subject);
    });

    describe("#client", () => {
      it("has correct authorize url", () => {
        expect(subject.client().options.authorizeUrl).toBe(
          "https://login.microsoftonline.com/common/oauth2/v2.0/authorize",
        );
      });

      it("has correct token url", () => {
        expect(subject.client().options.tokenUrl).toBe(
          "https://login.microsoftonline.com/common/oauth2/v2.0/token",
        );
      });
    });
  });

  describe("static configuration with on premise AD FS", () => {
    describe(":adfs option variant", () => {
      const build = () =>
        new EntraId(app, {
          clientId: "id",
          clientSecret: "secret",
          tenantId: "adfs",
          baseUrl: "https://login.contoso.com",
          adfs: true,
        });

      describe("wherein #client", () => {
        it("has correct authorize url", () => {
          const subject = build();
          allowRequest(subject);
          expect(subject.client().options.authorizeUrl).toBe(
            "https://login.contoso.com/adfs/oauth2/authorize",
          );
        });

        it("has correct token url", () => {
          const subject = build();
          allowRequest(subject);
          expect(subject.client().options.tokenUrl).toBe(
            "https://login.contoso.com/adfs/oauth2/token",
          );
        });
      });
    });

    describe(":adfs? option variant", () => {
      const build = () =>
        new EntraId(app, {
          clientId: "id",
          clientSecret: "secret",
          tenantId: "adfs",
          baseUrl: "https://login.contoso.com",
          isAdfs: true,
        });

      describe("wherein #client", () => {
        it("has correct authorize url", () => {
          const subject = build();
          allowRequest(subject);
          expect(subject.client().options.authorizeUrl).toBe(
            "https://login.contoso.com/adfs/oauth2/authorize",
          );
        });

        it("has correct token url", () => {
          const subject = build();
          allowRequest(subject);
          expect(subject.client().options.tokenUrl).toBe(
            "https://login.contoso.com/adfs/oauth2/token",
          );
        });
      });
    });
  });

  describe("dynamic configuration", () => {
    class ProviderKlass {
      constructor(_strategy: EntraId) {}
      get clientId() {
        return "id";
      }
      get clientSecret() {
        return "secret";
      }
      get tenantId() {
        return "tenant";
      }
      get authorizeParams() {
        return { custom_option: "value" };
      }
    }

    let subject: EntraId;

    beforeEach(() => {
      subject = new EntraId(app, ProviderKlass);
      allowRequest(subject);
    });

    describe("#client", () => {
      it("has correct authorize url", () => {
        expect(subject.client().options.authorizeUrl).toBe(
          "https://login.microsoftonline.com/tenant/oauth2/v2.0/authorize",
        );
      });

      it("has correct authorize params", async () => {
        subject.client();
        expect((await subject.authorizeParams()).get("domain_hint")).toBeNull();
        expect((await subject.authorizeParams()).get("custom_option")).toBe("value");
      });

      it("has correct token url", () => {
        expect(subject.client().options.tokenUrl).toBe(
          "https://login.microsoftonline.com/tenant/oauth2/v2.0/token",
        );
      });

      it("has correct authorize_params", async () => {
        subject.client();
        expect((await subject.authorizeParams()).get("scope")).toBe("openid profile email");
      });
    });
  });

  describe("dynamic configuration - german", () => {
    class ProviderKlass {
      constructor(_strategy: EntraId) {}
      get clientId() {
        return "id";
      }
      get clientSecret() {
        return "secret";
      }
      get tenantId() {
        return "tenant";
      }
      get baseUrl() {
        return "https://login.microsoftonline.de";
      }
      get scope() {
        return "Calendars.ReadWrite email offline_access User.Read";
      }
    }

    let subject: EntraId;

    beforeEach(() => {
      subject = new EntraId(app, ProviderKlass);
      allowRequest(subject);
    });

    describe("#client", () => {
      it("has correct authorize url", () => {
        expect(subject.client().options.authorizeUrl).toBe(
          "https://login.microsoftonline.de/tenant/oauth2/v2.0/authorize",
        );
      });

      it("has correct authorize params", async () => {
        subject.client();
        expect((await subject.authorizeParams()).get("domain_hint")).toBeNull();
      });

      it("has correct token url", () => {
        expect(subject.client().options.tokenUrl).toBe(
          "https://login.microsoftonline.de/tenant/oauth2/v2.0/token",
        );
      });

      it("has correct scope", async () => {
        subject.client();
        expect((await subject.authorizeParams()).get("scope")).toBe(
          "Calendars.ReadWrite email offline_access User.Read",
        );
      });
    });
  });

  describe("dynamic common configuration", () => {
    class ProviderKlass {
      constructor(_strategy: EntraId) {}
      get clientId() {
        return "id";
      }
      get clientSecret() {
        return "secret";
      }
    }

    let subject: EntraId;

    beforeEach(() => {
      subject = new EntraId(app, ProviderKlass);
      allowRequest(subject);
    });

    describe("#client", () => {
      it("has correct authorize url", () => {
        expect(subject.client().options.authorizeUrl).toBe(
          "https://login.microsoftonline.com/common/oauth2/v2.0/authorize",
        );
      });

      it("has correct token url", () => {
        expect(subject.client().options.tokenUrl).toBe(
          "https://login.microsoftonline.com/common/oauth2/v2.0/token",
        );
      });

      it("has correct scope from request params", async () => {
        request.params["scope"] = "openid email offline_access Calendars.Read";
        subject.client();
        expect((await subject.authorizeParams()).get("scope")).toBe(
          "openid email offline_access Calendars.Read",
        );
      });
    });
  });

  describe("dynamic configuration with on premise AD FS", () => {
    class ProviderKlass {
      constructor(_strategy: EntraId) {}
      get clientId() {
        return "id";
      }
      get clientSecret() {
        return "secret";
      }
      get tenantId() {
        return "adfs";
      }
      get baseUrl() {
        return "https://login.contoso.com";
      }
      isAdfs() {
        return true;
      }
    }

    let subject: EntraId;

    beforeEach(() => {
      subject = new EntraId(app, ProviderKlass);
      allowRequest(subject);
    });

    describe("#client", () => {
      it("has correct authorize url", () => {
        expect(subject.client().options.authorizeUrl).toBe(
          "https://login.contoso.com/adfs/oauth2/authorize",
        );
      });

      it("has correct token url", () => {
        expect(subject.client().options.tokenUrl).toBe(
          "https://login.contoso.com/adfs/oauth2/token",
        );
      });
    });
  });

  describe("raw_info and validation", () => {
    let issuedAt: number;
    let expiresAt: number;
    let idTokenInfo: Params;

    const idTokenInfoWith = (overrides: Params = {}): Params => ({
      ver: "2.0",
      iss: "https://login.microsoftonline.com/9188040d-6c67-4c5b-b112-36a304b66dad/v2.0",
      sub: "sdfkjllAkdkWkeiidkcXKfjjsl",
      aud: "id",
      exp: expiresAt,
      iat: issuedAt,
      nbf: issuedAt,
      name: "Bob Doe",
      preferred_username: "bob@doe.com",
      oid: "my_id",
      email: "bob@doe.com",
      tid: "9188040d-6c67-4c5b-b112-36a304b66dad",
      aio: "KSslldiwDkfjjsoeiruosKD",
      unique_name: "bobby",
      ...overrides,
    });

    const build = (arg: unknown = {}, token: string = SecureRandom.uuid()): EntraId => {
      const subject =
        typeof arg === "function"
          ? new EntraId(app, arg)
          : new EntraId(app, { clientId: "id", clientSecret: "secret", ...(arg as Params) });
      subject.accessToken = {
        token,
        params: { id_token: JWT.encode(idTokenInfo, "secret") },
      } as unknown as EntraId["accessToken"];
      allowRequest(subject);
      return subject;
    };

    beforeEach(() => {
      issuedAt = Math.floor(Date.now() / 1000);
      expiresAt = issuedAt + 3600;
      idTokenInfo = idTokenInfoWith();
    });

    describe("with information only in the ID token", () => {
      it("returns correct info", async () => {
        expect(await build().info()).toEqual({
          name: "Bob Doe",
          email: "bob@doe.com",
          nickname: "bobby",
          firstName: null,
          lastName: null,
        });
      });

      it('returns correct "uid"', async () => {
        expect(await build().uid()).toBe("9188040d-6c67-4c5b-b112-36a304b66dadmy_id");
      });

      it('returns correct "oid" for V2 or earlier lazy migrations', () => {
        expect(build().rawInfo()["oid"]).toBe("my_id");
      });
    });

    describe("with a TID which is", () => {
      describe("missing", () => {
        it("returns a UID comprising of the OID only", async () => {
          delete idTokenInfo.tid;
          expect(await build().uid()).toBe("my_id");
        });
      });

      describe("blank", () => {
        it("returns a UID comprising of the OID only", async () => {
          idTokenInfo.tid = "";
          expect(await build().uid()).toBe("my_id");
        });
      });
    });

    describe("when configured to ignore the TID", () => {
      describe("using the :ignore_tid option variant", () => {
        it("returns a UID comprising of the OID only", async () => {
          expect(await build({ ignoreTid: true }).uid()).toBe("my_id");
        });
      });

      describe("using the :ignore_tid? option variant", () => {
        it("returns a UID comprising of the OID only", async () => {
          expect(await build({ isIgnoreTid: true }).uid()).toBe("my_id");
        });
      });

      describe("using a custom provider class", () => {
        class ProviderKlass {
          constructor(_strategy: EntraId) {}
          get clientId() {
            return "id";
          }
          get clientSecret() {
            return "secret";
          }
          isIgnoreTid() {
            return true;
          }
        }

        it("returns a UID comprising of the OID only", async () => {
          const subject = build(ProviderKlass);
          subject.client();
          expect(await subject.uid()).toBe("my_id");
        });
      });
    });

    describe("with extra information in the auth token", () => {
      const withAuthToken = () =>
        build(
          {},
          JWT.encode(
            {
              ver: "2.0",
              iss: "https://login.microsoftonline.com/9188040d-6c67-4c5b-b112-36a304b66dad/v2.0",
              sub: "sdfkjllAkdkWkeiidkcXKfjjsl",
              aud: "id",
              exp: expiresAt,
              iat: issuedAt,
              nbf: issuedAt,
              preferred_username: "bob@doe.com",
              oid: "overridden_id",
              email: "bob@doe.com",
              tid: "9188040d-6c67-4c5b-b112-36a304b66dad",
              aio: "KSslldiwDkfjjsoeiruosKD",
              unique_name: "Bobby Definitely Doe",
              given_name: "Bob",
              family_name: "Doe",
            },
            "secret",
          ),
        );

      it("returns correct info", async () => {
        expect(await withAuthToken().info()).toEqual({
          name: "Bob Doe",
          email: "bob@doe.com",
          nickname: "Bobby Definitely Doe",
          firstName: "Bob",
          lastName: "Doe",
        });
      });

      it('returns correct "uid"', async () => {
        expect(await withAuthToken().uid()).toBe(
          "9188040d-6c67-4c5b-b112-36a304b66dadoverridden_id",
        );
      });

      it('returns correct "oid" for V2 or earlier lazy migrations', () => {
        expect(withAuthToken().rawInfo()["oid"]).toBe("overridden_id");
      });
    });

    describe("with an invalid audience", () => {
      it("fails validation", async () => {
        idTokenInfo = idTokenInfoWith({ aud: "other-id" });
        await expect((async () => await build().info())()).rejects.toThrow(InvalidAudError);
      });
    });

    describe("issuers", () => {
      describe("when valid", () => {
        it("passes validation", async () => {
          const subject = build({ tenantId: "9188040d-6c67-4c5b-b112-36a304b66dad" });
          await expect((async () => await subject.info())()).resolves.not.toThrow();
        });
      });

      describe("when invalid", () => {
        it("fails validation", async () => {
          const subject = build({ tenantId: "a-mismatched-tenant-id" });
          await expect((async () => await subject.info())()).rejects.toThrow(InvalidIssuerError);
        });
      });

      describe("multi-tenant, AD FS", () => {
        beforeEach(() => {
          idTokenInfo.iss = "invalid issuer that should be ignored";
        });

        describe("no tenant specified", () => {
          it("skips issuer validation since tenant ID is unknown", async () => {
            const subject = build({ tenantId: null });
            await expect((async () => await subject.info())()).resolves.not.toThrow();
          });
        });

        describe('"common" tenant specified', () => {
          it("skips issuer validation since tenant ID is unknown", async () => {
            const subject = build({ tenantId: EntraId.COMMON_TENANT_ID });
            await expect((async () => await subject.info())()).resolves.not.toThrow();
          });
        });

        describe('"adfs" tenant specified', () => {
          it("skips issuer validation since tenant ID is unknown", async () => {
            const subject = build({ tenantId: EntraId.AD_FS_TENANT_ID });
            await expect((async () => await subject.info())()).resolves.not.toThrow();
          });
        });

        describe('"consumers" tenant specified', () => {
          it("raises an error as the issuer *is* checked", async () => {
            const subject = build({ tenantId: EntraId.CONSUMERS_TENANT_ID });
            await expect((async () => await subject.info())()).rejects.toThrow(InvalidIssuerError);
          });

          describe('with the "magic" tenant ID', () => {
            it("raises no error", async () => {
              idTokenInfo.iss =
                "https://login.microsoftonline.com/9188040d-6c67-4c5b-b112-36a304b66dad/v2.0";
              const subject = build({ tenantId: EntraId.CONSUMERS_TENANT_ID });
              await expect((async () => await subject.info())()).resolves.not.toThrow();
            });
          });
        });
      });
    });

    describe("with an invalid not_before", () => {
      it("fails validation", async () => {
        issuedAt = Math.floor(Date.now() / 1000) + 70;
        idTokenInfo = idTokenInfoWith();
        await expect((async () => await build().info())()).rejects.toThrow(ImmatureSignature);
      });
    });

    describe("with an expired token", () => {
      it("fails validation", async () => {
        issuedAt = Math.floor(Date.now() / 1000) - 3600;
        expiresAt = Math.floor(Date.now() / 1000) - 70;
        idTokenInfo = idTokenInfoWith();
        await expect((async () => await build().info())()).rejects.toThrow(ExpiredSignature);
      });
    });
  });

  describe("callback_url", () => {
    const baseUrl = "https://example.com";
    const build = () =>
      new EntraId(app, { clientId: "id", clientSecret: "secret", tenantId: "tenant" });

    it("has the correct default callback path", () => {
      const subject = build();
      vi.spyOn(subject, "fullHost").mockReturnValue(baseUrl);
      vi.spyOn(subject, "scriptName").mockReturnValue("");
      expect(subject.callbackUrl()).toBe(baseUrl + "/auth/entra_id/callback");
    });

    it("should set the callback path with script_name if present", () => {
      const subject = build();
      vi.spyOn(subject, "fullHost").mockReturnValue(baseUrl);
      vi.spyOn(subject, "scriptName").mockReturnValue("/v1");
      expect(subject.callbackUrl()).toBe(baseUrl + "/v1/auth/entra_id/callback");
    });
  });
});
