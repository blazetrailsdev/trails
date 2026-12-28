import { afterEach, beforeEach, describe, expect, it, vi, type Mock } from "vitest";
import { JWK } from "../../lib/json-jwt/jwk.js";
import { Config } from "../../lib/openid-connect/config.js";
import { DiscoveryFailed } from "../../lib/openid-connect/exception.js";
import { Provider } from "../../lib/openid-connect/provider.js";
import { rsaKey } from "../strategy-test-case.js";

type Params = Record<string, unknown>;

let fetched: Mock<typeof fetch>;
const urls = () => fetched.mock.calls.map(([url]) => String(url));

beforeEach(() => {
  fetched = vi.spyOn(globalThis, "fetch") as never;
});

afterEach(() => {
  vi.restoreAllMocks();
});

const document = (overrides: Params = {}, issuer = "https://op.test"): Params => ({
  issuer,
  authorization_endpoint: `${issuer}/authorize`,
  token_endpoint: `${issuer}/token`,
  userinfo_endpoint: `${issuer}/userinfo`,
  jwks_uri: `${issuer}/jwks`,
  end_session_endpoint: `${issuer}/logout`,
  response_types_supported: ["code"],
  subject_types_supported: ["public"],
  id_token_signing_alg_values_supported: ["RS256"],
  ...overrides,
});
const reply = (body: unknown, init?: ResponseInit) =>
  fetched.mockImplementation(async () => Response.json(body, init));

describe("OpenIDConnect::Discovery::Provider::Config", () => {
  it("reads the endpoints", async () => {
    reply(document());
    expect(await Config.discoverBang("https://op.test")).toMatchObject({
      issuer: "https://op.test",
      authorizationEndpoint: "https://op.test/authorize",
      tokenEndpoint: "https://op.test/token",
      userinfoEndpoint: "https://op.test/userinfo",
      jwksUri: "https://op.test/jwks",
      endSessionEndpoint: "https://op.test/logout",
    });
    expect(urls()).toEqual(["https://op.test/.well-known/openid-configuration"]);
  });

  it("keeps the issuer's path", async () => {
    reply(document({}, "https://op.test/tenant"));
    await Config.discoverBang("https://op.test/tenant");
    expect(urls()).toEqual(["https://op.test/tenant/.well-known/openid-configuration"]);
  });

  it("rejects an issuer that is not exactly the one asked for", async () => {
    for (const issuer of [
      "https://op.test/",
      "https://OP.test",
      "https://op.test:443",
      "https://x.test",
      null,
    ]) {
      reply(document({ issuer }));
      await expect(Config.discoverBang("https://op.test")).rejects.toThrow(DiscoveryFailed);
    }
    reply(document());
    for (const identifier of ["https://op.test/", "https://OP.test", "https://op.test:443"]) {
      await expect(Config.discoverBang(identifier)).rejects.toThrow(DiscoveryFailed);
    }
  });

  it.each([
    "issuer",
    "authorization_endpoint",
    "jwks_uri",
    "response_types_supported",
    "subject_types_supported",
    "id_token_signing_alg_values_supported",
  ])("requires %s", async (key) => {
    for (const value of [null, "", []]) {
      reply(document({ [key]: value }));
      await expect(Config.discoverBang("https://op.test")).rejects.toThrow(DiscoveryFailed);
    }
  });

  it("accepts a document without the optional endpoints", async () => {
    reply(document({ token_endpoint: undefined, end_session_endpoint: undefined }));
    expect(await Config.discoverBang("https://op.test")).toMatchObject({
      tokenEndpoint: null,
      endSessionEndpoint: null,
    });
  });

  it("rejects an endpoint that is not a URL, or not https", async () => {
    for (const key of [
      "authorization_endpoint",
      "token_endpoint",
      "userinfo_endpoint",
      "jwks_uri",
      "end_session_endpoint",
    ]) {
      for (const value of [
        "/path",
        "ftp://op.test/x",
        "javascript:alert(1)",
        1,
        "http://op.test/x",
      ]) {
        reply(document({ [key]: value }));
        await expect(Config.discoverBang("https://op.test")).rejects.toThrow(DiscoveryFailed);
      }
    }
    expect(urls().every((url) => url.startsWith("https://"))).toBe(true);
  });

  it("allows http for an issuer the app configured as http", async () => {
    reply(document({}, "http://localhost:3000"));
    expect((await Config.discoverBang("http://localhost:3000")).tokenEndpoint).toBe(
      "http://localhost:3000/token",
    );
  });

  it("raises DiscoveryFailed for a redirect, a failure and invalid JSON", async () => {
    for (const response of [
      () => new Response(null, { status: 302, headers: { Location: "https://op.test/x" } }),
      () => Response.json(document(), { status: 404 }),
      () => new Response("{", { headers: { "Content-Type": "application/json" } }),
      () => new Response("<html>", { headers: { "Content-Type": "text/html" } }),
      () => Response.json([]),
    ]) {
      fetched.mockImplementation(async () => response());
      await expect(Config.discoverBang("https://op.test")).rejects.toThrow(DiscoveryFailed);
    }
    expect(fetched.mock.calls.every(([, init]) => init?.redirect === "manual")).toBe(true);
  });

  it("raises DiscoveryFailed for an identifier that is not a URL", async () => {
    await expect(Config.discoverBang("op.test")).rejects.toThrow(DiscoveryFailed);
    await expect(Config.discoverBang("")).rejects.toThrow(DiscoveryFailed);
    expect(fetched).not.toHaveBeenCalled();
  });

  it("fetches the key set", async () => {
    reply(document());
    const config = await Config.discoverBang("https://op.test");
    const jwk = new JWK(rsaKey(0));
    reply({ keys: [jwk] });
    expect((await config.jwks()).get(jwk.kid)!.params).toEqual(jwk.params);
    expect(urls().at(-1)).toBe("https://op.test/jwks");
  });
});

describe("OpenIDConnect::Discovery::Provider", () => {
  const REL = "http://openid.net/specs/connect/1.0/issuer";
  const found = (href: unknown) =>
    reply({
      subject: "x",
      links: [
        { rel: "other", href: "https://no.test" },
        { rel: REL, href },
      ],
    });

  it.each([
    ["example.com", "https://example.com", "https%3A%2F%2Fexample.com"],
    ["example.com:8443", "https://example.com:8443", "https%3A%2F%2Fexample.com%3A8443"],
    ["https://example.com:8443", "https://example.com:8443", "https%3A%2F%2Fexample.com%3A8443"],
    ["https://example.com:443", "https://example.com", "https%3A%2F%2Fexample.com%3A443"],
    ["acct:bob@example.com", "https://example.com", "acct%3Abob%40example.com"],
    ["acct:bob@example.com:8080", "https://example.com:8080", "acct%3Abob%40example.com%3A8080"],
    ["bob@example.com", "https://example.com", "acct%3Abob%40example.com"],
    ["acct:example.com", "https://example.com", "acct%3Aexample.com"],
  ])("finds the issuer for %s", async (identifier, site, resource) => {
    found("https://op.test");
    expect((await Provider.discoverBang(identifier)).issuer).toBe("https://op.test");
    expect(urls()).toEqual([
      `${site}/.well-known/webfinger?resource=${resource}&rel=http%3A%2F%2Fopenid.net%2Fspecs%2Fconnect%2F1.0%2Fissuer`,
    ]);
  });

  it("rejects an issuer that is not https", async () => {
    for (const href of ["http://op.test", "op.test", null, 1]) {
      found(href);
      await expect(Provider.discoverBang("example.com")).rejects.toThrow(DiscoveryFailed);
    }
  });

  it("raises DiscoveryFailed when there is no answer", async () => {
    for (const body of [{ links: [] }, {}, [], null, "x"]) {
      reply(body);
      await expect(Provider.discoverBang("example.com")).rejects.toThrow(DiscoveryFailed);
    }
    reply({}, { status: 404 });
    await expect(Provider.discoverBang("example.com")).rejects.toThrow(DiscoveryFailed);
    await expect(Provider.discoverBang("https://")).rejects.toThrow(DiscoveryFailed);
  });
});
