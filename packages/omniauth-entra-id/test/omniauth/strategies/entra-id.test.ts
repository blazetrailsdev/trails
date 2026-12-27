import { OmniAuth } from "@blazetrails/omniauth";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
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
    const anIntegrationAwareOfAdFs = (options: Params) => {
      const build = () =>
        new EntraId(app, {
          clientId: "id",
          clientSecret: "secret",
          tenantId: "adfs",
          baseUrl: "https://login.contoso.com",
          ...options,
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
    };

    describe(":adfs option variant", () => {
      anIntegrationAwareOfAdFs({ adfs: true });
    });

    describe(":adfs? option variant", () => {
      anIntegrationAwareOfAdFs({ isAdfs: true });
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
