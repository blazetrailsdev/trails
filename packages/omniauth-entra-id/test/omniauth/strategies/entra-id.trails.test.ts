import { JWT } from "@blazetrails/jwt";
import { Builder as OmniAuthBuilder, OmniAuth, Strategies } from "@blazetrails/omniauth";
import { Builder, type RackApp } from "@blazetrails/rack";
import { Cookie } from "@blazetrails/rack-session";
import { Session } from "@blazetrails/rack-test";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { SecureRandom } from "@blazetrails/ruby-compat/secure-random";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useProvider } from "../../../../omniauth-oauth2/test/support/provider.js";
import { EntraId, type TenantProvider } from "../../../lib/omniauth-entra-id.js";
import "../../helper.js";

type Params = Record<string, unknown>;

const TENANT = "11111111-2222-3333-4444-555555555555";

const now = () => Math.floor(Date.now() / 1000);

describe("OmniAuth::Strategies::EntraId", () => {
  let validationPhase: unknown;
  let app: ReturnType<typeof vi.fn>;
  let claims: Params;
  let accessToken: string;
  let idToken: string | undefined;

  const provider = useProvider({
    token: () => ({
      body: {
        access_token: accessToken,
        token_type: "Bearer",
        expires_in: 3600,
        id_token: idToken ?? JWT.encode(claims, "secret"),
      },
    }),
  });

  const mount = (...args: unknown[]) =>
    new Session(
      new Builder(null, {}, (b) => {
        b.use(Cookie, { secret: SecureRandom.hex(64) });
        b.use(OmniAuthBuilder, {}, (builder: OmniAuthBuilder) => {
          builder.provider("entra_id", ...args);
        });
        b.run(app as unknown as RackApp);
      }).toApp() as RackApp,
    );

  const mountTenant = (options: Params = {}) =>
    mount({
      clientId: "id",
      clientSecret: "secret",
      tenantId: TENANT,
      baseUrl: provider.site,
      ...options,
    });

  async function start(session: Session, params: Record<string, string> = {}): Promise<URL> {
    await session.post("/auth/entra_id", params);
    return new URL(session.lastResponse().getHeader("Location"));
  }

  const finish = (session: Session, params: Record<string, string>) =>
    session.get("/auth/entra_id/callback", { code: "the-code", ...params });

  async function signIn(session: Session, params: Record<string, string> = {}): Promise<URL> {
    const authorize = await start(session, params);
    provider.tokenPath = authorize.pathname.replace(/authorize$/, "token");
    await finish(session, { state: authorize.searchParams.get("state")! });
    return authorize;
  }

  const change = (overrides: Params) => {
    for (const [name, value] of Object.entries(overrides)) {
      if (value === undefined) delete claims[name];
      else claims[name] = value;
    }
  };

  const errorType = (session: Session) => session.lastRequest().env["omniauth.error.type"];

  beforeEach(() => {
    validationPhase = OmniAuth.config().requestValidationPhase();
    OmniAuth.config().setRequestValidationPhase(null);
    app = vi.fn(async (env: Params) => [200, {}, [JSON.stringify(env["omniauth.auth"] ?? null)]]);
    accessToken = "opaque";
    idToken = undefined;
    claims = {
      iss: `${provider.site}/${TENANT}/v2.0`,
      aud: "id",
      exp: now() + 3600,
      nbf: now(),
      tid: TENANT,
      oid: "the-oid",
      name: "Ada",
      email: "ada@example.com",
      unique_name: "ada",
      given_name: "Ada",
      family_name: "Lovelace",
    };
  });

  afterEach(() => {
    OmniAuth.config().setRequestValidationPhase(validationPhase as never);
  });

  it("resolves from its provider name", () => {
    expect(OmniAuth.Utils.camelize("entra_id")).toBe("EntraId");
    expect(Strategies.EntraId).toBe(EntraId);
  });

  describe("configuration", () => {
    const authorizeUrl = async (...args: unknown[]) => {
      const { origin, pathname } = await start(mount(...args));
      return origin + pathname;
    };

    it.each([
      ["a tenant", { tenantId: "t" }, "https://login.microsoftonline.com/t/oauth2/v2.0"],
      ["no tenant", {}, "https://login.microsoftonline.com/common/oauth2/v2.0"],
      [
        "another base URL",
        { tenantId: "t", baseUrl: "https://login.microsoftonline.us" },
        "https://login.microsoftonline.us/t/oauth2/v2.0",
      ],
      [
        "a B2C policy",
        { tenantId: "t", tenantName: "acme", customPolicy: "b2c_1" },
        "https://acme.b2clogin.com/acme.onmicrosoft.com/b2c_1/oauth2/v2.0",
      ],
      [
        "adfs",
        { tenantId: "adfs", baseUrl: "https://fs.example", adfs: true },
        "https://fs.example/adfs/oauth2",
      ],
      [
        "isAdfs",
        { tenantId: "adfs", baseUrl: "https://fs.example", isAdfs: true },
        "https://fs.example/adfs/oauth2",
      ],
      [
        "adfs set to false",
        { tenantId: "t", adfs: false },
        "https://login.microsoftonline.com/t/oauth2/v2.0",
      ],
    ])("redirects to the endpoint for %s", async (_name, options, base) => {
      expect(await authorizeUrl({ clientId: "id", clientSecret: "secret", ...options })).toBe(
        `${base}/authorize`,
      );
    });

    it("reads a tenant provider's getters, methods and properties", async () => {
      class Provider implements TenantProvider {
        #tenant = "t";
        clientSecret = "secret";
        get clientId() {
          return "id";
        }
        tenantId() {
          return this.#tenant;
        }
        isAdfs() {
          return false;
        }
        isIgnoreTid() {
          return false;
        }
      }
      expect(await authorizeUrl(Provider)).toBe(
        "https://login.microsoftonline.com/t/oauth2/v2.0/authorize",
      );
      const strategy = new EntraId(null, Provider);
      strategy.env = {};
      strategy.client();
      expect(strategy.options.ignoreTid).toBe(false);
    });

    it("still takes a trailing block", () => {
      const strategy = new EntraId(null, (options: Params) => {
        options.clientId = "from block";
      });
      expect(strategy.options.clientId).toBe("from block");
      expect(strategy.options.tenantProvider).toBeNull();
    });

    it("raises without a secret or a certificate", () => {
      const strategy = new EntraId(null, { clientId: "id", tenantId: "t" });
      expect(() => strategy.client()).toThrow(
        new ArgumentError(
          "You must provide either client_secret or certificate_path and tenant_id",
        ),
      );
    });

    it("keeps overlapping requests apart", async () => {
      class Provider implements TenantProvider {
        clientId = "id";
        clientSecret = "secret";
        tenantId: string;
        authorizeParams = shared;
        constructor(strategy: EntraId) {
          this.tenantId = (strategy.request().params["tenant"] as string | undefined) ?? "default";
        }
      }
      const shared = { custom: "yes" };
      const session = mount(Provider);
      const sent = [
        { tenant: "a", prompt: "login", scope: "openid" },
        { tenant: "b", prompt: "consent", scope: "email" },
        { tenant: "c" },
      ];
      const urls = await Promise.all(
        sent.map(async (params) => {
          const response = await session.post("/auth/entra_id", params as never);
          return new URL((response as { getHeader(name: string): string }).getHeader("Location"));
        }),
      );
      const seen = (url: URL) => [
        url.pathname.split("/")[1],
        url.searchParams.get("prompt"),
        url.searchParams.get("scope"),
        url.searchParams.get("custom"),
      ];
      expect(urls.map(seen)).toEqual([
        ["a", "login", "openid", "yes"],
        ["b", "consent", "email", "yes"],
        ["c", null, "openid profile email", "yes"],
      ]);
      expect(seen(await start(session))).toEqual(["default", null, "openid profile email", "yes"]);
      expect(shared).toEqual({ custom: "yes" });
    });

    it("leaves no request's prompt or scope in the options it was mounted with", async () => {
      const session = mountTenant({ authorizeParams: { prompt: "select_account" } });
      const first = await start(session, { prompt: "consent", scope: "email" });
      expect(first.searchParams.get("prompt")).toBe("consent");
      expect(first.searchParams.get("scope")).toBe("email");
      const second = await start(session);
      expect(second.searchParams.get("prompt")).toBe("select_account");
      expect(second.searchParams.get("scope")).toBe("openid profile email");
    });
  });

  it.each([
    ["missing", {}],
    ["wrong", { state: "forged" }],
  ])("fails without a token request when the state is %s", async (_name, params) => {
    const session = mountTenant();
    await start(session);
    await finish(session, params);
    expect(errorType(session)).toBe("csrf-detected");
    expect(provider.requests).toEqual([]);
    expect(app).not.toHaveBeenCalled();
  });

  describe("signing in", () => {
    it("exchanges the code and gives the app the auth hash", async () => {
      const session = mountTenant();
      const authorize = await signIn(session);
      expect(authorize.pathname).toBe(`/${TENANT}/oauth2/v2.0/authorize`);
      const [{ form, headers }] = provider.requests;
      expect(form).toMatchObject({
        grant_type: "authorization_code",
        code: "the-code",
        redirect_uri: "http://example.org/auth/entra_id/callback",
      });
      expect(headers.authorization).toBe(`Basic ${btoa("id:secret")}`);
      const auth = JSON.parse(session.lastResponse().body) as Params;
      expect(auth).toMatchObject({
        provider: "entra_id",
        uid: `${TENANT}the-oid`,
        info: {
          name: "Ada",
          email: "ada@example.com",
          nickname: "ada",
          firstName: "Ada",
          lastName: "Lovelace",
        },
        credentials: { token: "opaque", expires: true },
        extra: { rawInfo: claims },
      });
    });

    it("signs in through a tenant provider", async () => {
      const site = () => provider.site;
      class Provider implements TenantProvider {
        clientId = "id";
        clientSecret = "secret";
        tenantId = TENANT;
        get baseUrl() {
          return site();
        }
      }
      const session = mount(Provider);
      await signIn(session);
      expect(JSON.parse(session.lastResponse().body)).toMatchObject({ uid: `${TENANT}the-oid` });
    });

    it("merges a JWT access token's claims over the ID token's, unchecked", async () => {
      accessToken = JWT.encode({ aud: "graph", oid: "other-oid", extra: 1 }, "secret");
      const session = mountTenant();
      await signIn(session);
      expect(JSON.parse(session.lastResponse().body)).toMatchObject({
        uid: `${TENANT}other-oid`,
        extra: { rawInfo: { ...claims, aud: "graph", oid: "other-oid", extra: 1 } },
      });
    });

    it.each([
      ["the audience is another client", {}, () => ({ aud: "other" }), "Invalid audience"],
      ["there is no audience", {}, () => ({ aud: undefined }), "Invalid audience"],
      ["it has expired", {}, () => ({ exp: now() - 70 }), "Signature has expired"],
      [
        "it is not valid yet",
        {},
        () => ({ nbf: now() + 70 }),
        "Signature nbf has not been reached",
      ],
      [
        "jwtLeeway is 0 and it expired a second ago",
        { jwtLeeway: 0 },
        () => ({ exp: now() - 1 }),
        "Signature has expired",
      ],
      [
        "the issuer is another tenant",
        {},
        () => ({ iss: `${provider.site}/other/v2.0` }),
        "Invalid issuer",
      ],
      ["there is no issuer", {}, () => ({ iss: undefined }), "Invalid issuer"],
      [
        "the tenant is organizations and the issuer is a tenant",
        { tenantId: "organizations" },
        () => ({}),
        "Invalid issuer",
      ],
      [
        "the tenant is consumers and the issuer is a tenant",
        { tenantId: "consumers" },
        () => ({}),
        "Invalid issuer",
      ],
    ])("fails when %s", async (_name, options, overrides, message) => {
      change(overrides());
      const session = mountTenant(options);
      await signIn(session);
      expect(provider.requests).toHaveLength(1);
      expect(session.lastRequest().env["omniauth.error"]).toMatchObject({
        message: expect.stringContaining(message) as string,
      });
      expect(session.lastRequest().env["omniauth.auth"]).toBeUndefined();
      expect(app).not.toHaveBeenCalled();
    });

    it.each(["", "not-a-jwt", "a.b.c"])("fails when the ID token is %j", async (token) => {
      idToken = token;
      const session = mountTenant();
      await signIn(session);
      expect(session.lastRequest().env["omniauth.error"]).toBeInstanceOf(JWT.InvalidAudError);
      expect(app).not.toHaveBeenCalled();
    });

    it("fails, and gives no uid, when the token has a tenant and no user", async () => {
      delete claims.oid;
      const session = mountTenant();
      await signIn(session);
      expect(session.lastRequest().env["omniauth.error"]).toMatchObject({
        message: "no implicit conversion of nil into String",
      });
      expect(app).not.toHaveBeenCalled();
    });

    it.each([
      ["within the default leeway", {}, () => ({ exp: now() - 30, nbf: now() + 30 })],
      ["without exp and nbf", {}, () => ({ exp: undefined, nbf: undefined })],
      ["for common, from any issuer", { tenantId: "common" }, () => ({ iss: "any" })],
      ["for adfs, from any issuer", { tenantId: "adfs" }, () => ({ iss: "any" })],
      [
        "for consumers, from Microsoft's own tenant",
        { tenantId: "consumers" },
        () => ({ iss: `${provider.site}/${EntraId.CONSUMERS_TENANT_GUID}/v2.0` }),
      ],
    ])("accepts a token %s", async (_name, options, overrides) => {
      change(overrides());
      const session = mountTenant(options);
      await signIn(session);
      expect(session.lastRequest().env["omniauth.error"]).toBeUndefined();
      expect(app).toHaveBeenCalledOnce();
    });
  });
});
