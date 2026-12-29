import type {} from "@blazetrails/vitest-matchers";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { toH } from "@blazetrails/ruby-compat/array";
import { Hash } from "@blazetrails/ruby-compat/hash";
import { JSON } from "@blazetrails/ruby-compat/json";
import { RuntimeError } from "@blazetrails/ruby-compat/runtime-error";
import { kernelURI as URI } from "@blazetrails/ruby-compat/uri";
import { rbObjEncoding } from "@blazetrails/ruby-compat/string/force-encoding";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  Connection,
  ConnectionFailed,
  FlatParamsEncoder,
  Headers,
  TimeoutError,
  UrlEncoded,
} from "../lib/connection.js";
import type { ClientOptions, Params, RequestOptions } from "../lib/client.js";
import { OAuth2, SnakyHash } from "../lib/oauth2.js";
import { capture } from "./support/capture.js";
import { NotFound, authHeader, isHash, testAdapter, type Stubs } from "./support/test-adapter.js";
import { raising } from "./support/raising.js";

type Client = InstanceType<typeof OAuth2.Client>;
type AccessToken = InstanceType<typeof OAuth2.AccessToken>;
type Options = Partial<ClientOptions> & { site?: string; ssl?: Record<string, unknown> };
type Location = ReturnType<typeof URI>;
type Privates = {
  sanitizeRedirectOptions(
    reqOpts: RequestOptions,
    currentLocation: Location,
    nextLocation: Location,
  ): RequestOptions;
  resolveRedirectLocation(currentLocation: Location, location: string): Location;
};

const errorValue = "invalid_token";
const errorDescriptionValue = "bad bad token";
const JSON_TYPE = { "Content-Type": "application/json" };
const TEXT = { "Content-Type": "text/plain" };
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- a parsed document, read by key
const parse = (body: unknown) => JSON.parse(body as string) as Record<string, any>;
const url = (response: { response: unknown }) =>
  String((response.response as { env: { url: unknown } }).env.url);

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- a parsed document, read by key
const rescue = async (block: () => unknown): Promise<any> => {
  try {
    await block();
  } catch (e) {
    return e;
  }
  throw new Error("expected an error to be raised");
};

const newClient = (options: Options, stubs: (stub: Stubs) => void, secret = "def"): Client =>
  new OAuth2.Client("abc", secret, { site: "https://api.example.com", ...options }, (builder) =>
    builder.adapter(testAdapter(stubs)),
  );

const stubbedClient = (stubs: (stub: Stubs) => void): Client => newClient({}, stubs);

const debugLoggingClient = (stubs: (stub: Stubs) => void): Client =>
  new OAuth2.Client(
    "abc",
    "the-client-secret",
    { site: "https://api.example.com", authScheme: "requestBody" },
    (builder) => {
      builder.request("urlEncoded");
      builder.adapter(testAdapter(stubs));
    },
  );

const tokenStub =
  (body: Record<string, unknown> = { access_token: "the-token" }) =>
  (stub: Stubs): void =>
    stub.post("/oauth/token", () => [200, JSON_TYPE, JSON.generate(body)]);

const instance = (options: Options = {}): Client =>
  newClient(options, (stub) => {
    stub.get("/success", () => [200, { "Content-Type": "text/awesome" }, "yay"]);
    stub.get("/reflect", (env) => [200, {}, env.body]);
    stub.post("/reflect", (env) => [200, {}, env.body]);
    stub.get("/unauthorized", () => [
      401,
      JSON_TYPE,
      JSON.generate({ error: errorValue, error_description: errorDescriptionValue }),
    ]);
    stub.get("/conflict", () => [409, TEXT, "not authorized"]);
    stub.get("/redirect", () => [302, { ...TEXT, location: "/success" }, ""]);
    stub.get("/protocol_relative_redirect", () => [
      302,
      { ...TEXT, location: "//attacker.example/leak" },
      "",
    ]);
    stub.get("///attacker.example/leak", (env) => [
      200,
      {},
      JSON.generate({ auth: authHeader(env.requestHeaders), url: String(env.url) }),
    ]);
    stub.get("/absolute_cross_origin_redirect", () => [
      302,
      { ...TEXT, location: "https://attacker.example/leak" },
      "",
    ]);
    stub.get("/same_origin_absolute_redirect", () => [
      302,
      { ...TEXT, location: "https://api.example.com/leak" },
      "",
    ]);
    stub.get("/leak", (env) => [
      200,
      {},
      JSON.generate({
        auth: authHeader(env.requestHeaders),
        marker: env.requestHeaders.get("X-Marker"),
        url: String(env.url),
      }),
    ]);
    stub.get("/redirect_no_loc", () => [302, TEXT, ""]);
    stub.post("/redirect", () => [303, { ...TEXT, location: "/reflect_303" }, ""]);
    stub.get("/reflect_303", (env) => [
      200,
      {},
      JSON.generate({ body: env.body, method: env.method, url: String(env.url) }),
    ]);
    stub.post("/reflect_303", (env) => [
      599,
      {},
      JSON.generate({ body: env.body, method: env.method, url: String(env.url) }),
    ]);
    stub.get("/error", () => [500, TEXT, "unknown error"]);
    stub.get("/unparsable_error", () => [500, JSON_TYPE, "unknown error"]);
    stub.get("/empty_get", () => [204, {}, null]);
    stub.get("/different_encoding", () => [
      500,
      JSON_TYPE,
      Uint8Array.from([
        ...new TextEncoder().encode(`{"error":"${errorValue}","error_description":"`),
        0xa1,
        0xe7,
        ...new TextEncoder().encode('"}'),
      ]),
    ]);
    stub.get("/ascii_8bit_encoding", () => [
      500,
      JSON_TYPE,
      new TextEncoder().encode('{"error":"invalid_request","error_description":"é"}'),
    ]);
    stub.get("/unhandled_status", () => [600, {}, null]);
    stub.post("/oauth/revoke", (env) => [200, { "Content-type": "application/json" }, env.body]);
  });

const { OAUTH_DEBUG } = OAuth2;
const stubDebug = (value: boolean): void => {
  (OAuth2 as { OAUTH_DEBUG: boolean }).OAUTH_DEBUG = value;
};
afterEach(() => {
  stubDebug(OAUTH_DEBUG);
  vi.restoreAllMocks();
});

describe("OAuth2::Client", () => {
  let subject: Client;

  beforeEach(() => {
    subject = instance();
  });

  describe("#initialize", () => {
    it("assigns id and secret", () => {
      expect(subject.id).toBe("abc");
      expect(subject.secret).toBe("def");
    });

    it("assigns site from the options hash", () => {
      expect(subject.site).toBe("https://api.example.com");
    });

    it("assigns Faraday::Connection#host", () => {
      expect(subject.connection.host).toBe("api.example.com");
    });

    it("leaves Faraday::Connection#ssl unset", () => {
      expect(subject.connection.ssl).toBeEmpty();
    });

    it("is able to pass a block to configure the connection", () => {
      const adapter = vi.spyOn(Connection.prototype, "adapter");
      const test = testAdapter(() => {});

      void new OAuth2.Client("abc", "def", {}, (client) => client.adapter(test)).connection;

      expect(adapter).toHaveBeenCalledWith(test);
    });

    it("defaults raise_errors to true", () => {
      expect(subject.options.raiseErrors).toBe(true);
    });

    it("allows true/false for raise_errors option", () => {
      const site = "https://api.example.com";
      let client = new OAuth2.Client("abc", "def", { site, raiseErrors: false });
      expect(client.options.raiseErrors).toBe(false);
      client = new OAuth2.Client("abc", "def", { site, raiseErrors: true });
      expect(client.options.raiseErrors).toBe(true);
    });

    it("allows override of raise_errors option", async () => {
      const client = newClient({ raiseErrors: true }, (stub) =>
        stub.get("/notfound", () => [404, {}, null]),
      );
      expect(client.options.raiseErrors).toBe(true);
      await expect(client.request("get", "/notfound")).rejects.toThrow(OAuth2.Error);
      const response = await client.request("get", "/notfound", { raiseErrors: false });
      expect(response.status()).toBe(404);
    });

    it("allows get/post for access_token_method option", () => {
      const site = "https://api.example.com";
      let client = new OAuth2.Client("abc", "def", { site, accessTokenMethod: "get" });
      expect(client.options.accessTokenMethod).toBe("get");
      client = new OAuth2.Client("abc", "def", { site, accessTokenMethod: "post" });
      expect(client.options.accessTokenMethod).toBe("post");
    });

    it("does not mutate the opts hash argument", () => {
      const opts = { site: "http://example.com/" };
      const opts2 = { ...opts };
      new OAuth2.Client("abc", "def", opts);
      expect(opts).toEqual(opts2);
    });

    it("raises exception if JSON is expected, but server returns invalid JSON", async () => {
      const client = subject;
      await expect(client.request("get", "/unparsable_error")).rejects.toThrow(JSON.ParserError);
      const response = await client.request("get", "/unparsable_error", { raiseErrors: false });
      expect(response.status()).toBe(500);
    });
  });

  describe("#site=(val)", () => {
    const newSite = "https://example.com/sharpie";

    beforeEach(() => {
      subject = instance({ site: "https://example.com/blog" });
    });

    it("sets site", async () => {
      await expect(() => {
        subject.site = newSite;
      }).toChange(() => subject.site, {
        from: "https://example.com/blog",
        to: "https://example.com/sharpie",
      });
    });

    describe("with connection", () => {
      it("allows connection to reset with new url prefix", async () => {
        await expect(() => {
          subject.site = newSite;
        }).toChange(() => subject.connection.urlPrefix, {
          from: URI("https://example.com/blog"),
          to: URI("https://example.com/sharpie"),
        });
      });
    });
  });

  for (const urlType of ["authorize", "token"] as const) {
    describe(`:${urlType}_url option`, () => {
      const option = `${urlType}Url` as const;

      it(`defaults to a path of /oauth/${urlType}`, () => {
        expect(subject[option]()).toBe(`https://api.example.com/oauth/${urlType}`);
      });

      it(`is settable via the :${urlType}_url option`, () => {
        subject.options[option] = "/oauth/custom";
        expect(subject[option]()).toBe("https://api.example.com/oauth/custom");
      });

      it("allows a different host than the site", () => {
        subject.options[option] = "https://api.foo.com/oauth/custom";
        expect(subject[option]()).toBe("https://api.foo.com/oauth/custom");
      });

      describe("when a URL with path is used in the site", () => {
        it("generates an authorization URL relative to the site", () => {
          subject = instance({ site: "https://example.com/blog" });
          expect(subject[option]()).toBe(`https://example.com/blog/oauth/${urlType}`);
        });
      });
    });
  }

  describe(":redirect_uri option", () => {
    const authCodeParams = {
      client_id: "abc",
      client_secret: "def",
      code: "code",
      grant_type: "authorization_code",
    };

    describe("when blank", () => {
      it("there is no redirect_uri param added to authorization URL", () => {
        expect(subject.authorizeUrl({ a: "b" })).toBe(
          "https://api.example.com/oauth/authorize?a=b",
        );
      });

      it("does not add the redirect_uri param to the auth_code token exchange request", async () => {
        const client = newClient({ authScheme: "requestBody" }, (stub) =>
          stub.post("/oauth/token", authCodeParams, () => [
            200,
            JSON_TYPE,
            '{"access_token":"token"}',
          ]),
        );
        expect(await client.authCode().getToken("code")).toBeInstanceOf(OAuth2.AccessToken);
      });
    });

    describe("when set", () => {
      beforeEach(() => {
        subject.options.redirectUri = "https://site.com/oauth/callback";
      });

      it("adds the redirect_uri param to authorization URL", () => {
        expect(subject.authorizeUrl({ a: "b" })).toBe(
          "https://api.example.com/oauth/authorize?a=b&redirect_uri=https%3A%2F%2Fsite.com%2Foauth%2Fcallback",
        );
      });

      it("adds the redirect_uri param to the auth_code token exchange request", async () => {
        const client = newClient(
          { redirectUri: "https://site.com/oauth/callback", authScheme: "requestBody" },
          (stub) =>
            stub.post(
              "/oauth/token",
              { ...authCodeParams, redirect_uri: "https://site.com/oauth/callback" },
              () => [200, JSON_TYPE, '{"access_token":"token"}'],
            ),
        );
        expect(await client.authCode().getToken("code")).toBeInstanceOf(OAuth2.AccessToken);
      });
    });

    describe("custom headers", () => {
      const addsTheCustomHeaders = async (options: Options, headerParams: Params) => {
        let requestHeaders: Params = {};
        const client = newClient(options, (stub) =>
          stub.post("/oauth/token", (env) => {
            requestHeaders = { CustomHeader: env.requestHeaders.get("CustomHeader") };
            return [200, JSON_TYPE, '{"access_token":"token"}'];
          }),
        );
        await client.authCode().getToken("code", headerParams);
        return requestHeaders;
      };

      describe("with string key headers", () => {
        it("adds the custom headers to request", async () => {
          const headerParams = { headers: { CustomHeader: "CustomHeader" } };
          expect(await addsTheCustomHeaders({ authScheme: "requestBody" }, headerParams)).toInclude(
            { CustomHeader: "CustomHeader" },
          );
        });
      });

      describe("with symbol key headers", () => {
        it("adds the custom headers to request", async () => {
          const headerParams = toH([
            [Symbol.for("headers"), { CustomHeader: "CustomHeader" }],
          ]) as never;
          expect(await addsTheCustomHeaders({ authScheme: "requestBody" }, headerParams)).toInclude(
            { CustomHeader: "CustomHeader" },
          );
        });
      });

      describe("with string key custom headers and basic auth", () => {
        it("adds the custom headers to request", async () => {
          const headerParams = { headers: { CustomHeader: "CustomHeader" } };
          expect(await addsTheCustomHeaders({}, headerParams)).toInclude({
            CustomHeader: "CustomHeader",
          });
        });
      });

      describe("with symbol key custom headers and basic auth", () => {
        it("adds the custom headers to request", async () => {
          const headerParams = toH([
            [Symbol.for("headers"), { CustomHeader: "CustomHeader" }],
          ]) as never;
          expect(await addsTheCustomHeaders({}, headerParams)).toInclude({
            CustomHeader: "CustomHeader",
          });
        });
      });
    });
  });

  describe("#connection", () => {
    describe("when debugging", () => {
      describe("when OAUTH_DEBUG=true", () => {
        beforeEach(() => stubDebug(true));

        it("smoothly handles successive requests", async () => {
          await capture("stdout", () => subject.request("get", "/success"));

          await expect(
            capture("stdout", () => subject.request("get", "/success")),
          ).resolves.not.toThrow();
        });

        it("prints useful non-sensitive request and response details to STDOUT", async () => {
          const printed = await capture("stdout", async () => {
            await subject.request("get", "/success");
            await subject.request("get", "/reflect", { body: "this is harmless" });
          });
          expect(printed).toMatch("request: GET https://api.example.com/success");
          expect(printed).toMatch("response: Content-Type:");
          expect(printed).toMatch("response: yay");
          expect(printed).toMatch("request: this is harmless");
          expect(printed).toMatch("response: this is harmless");
        });

        it("redacts Authorization header values from STDOUT", async () => {
          const secret = "super-secret-token";

          const printed = await capture("stdout", () =>
            subject.request("get", "/success", { headers: { Authorization: `Bearer ${secret}` } }),
          );

          expect(printed).toContain("request: GET https://api.example.com/success");
          expect(printed).not.toContain(secret);
          expect(printed).not.toContain(`Bearer ${secret}`);
          expect(printed).toMatch(/FILTERED|REDACTED/);
        });

        it("redacts form-encoded secret fields from STDOUT", async () => {
          const printed = await capture("stdout", () =>
            subject.request("post", "/reflect", {
              body: "access_token=abc123&client_secret=shhh&grant_type=refresh_token",
            }),
          );

          expect(printed).not.toContain("abc123");
          expect(printed).not.toContain("shhh");
          expect(printed).toContain("grant_type");
          expect(printed).toMatch(/FILTERED|REDACTED/);
        });

        it("redacts token material in JSON responses from STDOUT", async () => {
          const client = newClient(
            { authScheme: "requestBody" },
            tokenStub({
              access_token: "the-access-token",
              refresh_token: "the-refresh-token",
              id_token: "the-id-token",
              token_type: "Bearer",
            }),
          );

          const printed = await capture("stdout", () => client.getToken({}));

          expect(printed).not.toContain("the-access-token");
          expect(printed).not.toContain("the-refresh-token");
          expect(printed).not.toContain("the-id-token");
          expect(printed).toContain("token_type");
          expect(printed).toMatch(/FILTERED|REDACTED/);
        });

        it("redacts query-string secret fields from STDOUT", async () => {
          const printed = await capture("stdout", () =>
            subject.request("get", "/success", {
              params: { access_token: "abc123", state: "ok-state" },
            }),
          );

          expect(printed).not.toContain("abc123");
          expect(printed).toContain("ok-state");
          expect(printed).toMatch(/FILTERED|REDACTED/);
        });

        it("redacts basic auth credentials from STDOUT", async () => {
          const client = stubbedClient(tokenStub());

          const printed = await capture("stdout", () => client.getToken({}));

          expect(printed).not.toContain(OAuth2.Authenticator.encodeBasicAuth("abc", "def"));
          expect(printed).not.toContain("def");
          expect(printed).toMatch(/FILTERED|REDACTED/);
        });

        it("redacts code_verifier and assertion fields from STDOUT", async () => {
          const printed = await capture("stdout", () =>
            subject.request("post", "/reflect", {
              body: "code_verifier=pkce-secret&assertion=jwt-assertion-material&grant_type=authorization_code",
            }),
          );

          expect(printed).not.toContain("pkce-secret");
          expect(printed).not.toContain("jwt-assertion-material");
          expect(printed).toContain("grant_type");
          expect(printed).toMatch(/FILTERED|REDACTED/);
        });

        it("redacts revoke token values from STDOUT", async () => {
          const printed = await capture("stdout", () => subject.revokeToken("banana-foster"));

          expect(printed).not.toContain("banana-foster");
          expect(printed).toContain("/oauth/revoke");
          expect(printed).toMatch(/FILTERED|REDACTED/);
        });

        it("redacts Hash token-request bodies built by get_token with request_body auth (GHSA-cmh8-5q25-68v6)", async () => {
          const client = newClient({ authScheme: "requestBody" }, tokenStub());

          const printed = await capture("stdout", () => client.getToken({}));

          expect(printed).not.toContain("def");
          expect(printed).toMatch(/FILTERED|REDACTED/);
        });

        it("redacts password grant credentials from STDOUT (GHSA-cmh8-5q25-68v6)", async () => {
          const client = stubbedClient(tokenStub());

          const printed = await capture("stdout", () =>
            client.password().getToken("the-username", "the-secret-password"),
          );

          expect(printed).not.toContain("the-secret-password");
          expect(printed).toMatch(/FILTERED|REDACTED/);
        });

        it("redacts the client secret from the request body of #get_token from STDOUT", async () => {
          const client = debugLoggingClient(tokenStub({ access_token: "the-access-token" }));

          const printed = await capture("stdout", () => client.authCode().getToken("the-code"));

          expect(printed).toContain("/oauth/token");
          expect(printed).not.toContain("the-client-secret");
        });

        it("redacts the code verifier from the request body of #get_token from STDOUT", async () => {
          const client = debugLoggingClient(tokenStub({ access_token: "the-access-token" }));

          const printed = await capture("stdout", () =>
            client.authCode().getToken("the-code", { code_verifier: "the-code-verifier" }),
          );

          expect(printed).toContain("/oauth/token");
          expect(printed).not.toContain("the-code-verifier");
        });

        it("redacts the refresh token from the request body of AccessToken#refresh! from STDOUT", async () => {
          const client = debugLoggingClient(tokenStub({ access_token: "the-new-access-token" }));
          const accessToken = new OAuth2.AccessToken(client, "the-access-token", {
            refreshToken: "the-refresh-token",
          });

          const printed = await capture("stdout", () => accessToken.refreshBang());

          expect(printed).toContain("/oauth/token");
          expect(printed).not.toContain("the-refresh-token");
        });

        it("safely redacts obvious secrets in opaque non-JSON response bodies", async () => {
          const client = stubbedClient((stub) =>
            stub.get("/opaque_secret", () => [200, TEXT, "access_token=abc123&note=hello"]),
          );

          const printed = await capture("stdout", () => client.request("get", "/opaque_secret"));

          expect(printed).not.toContain("abc123");
          expect(printed).toContain("note=hello");
          expect(printed).toMatch(/FILTERED|REDACTED/);
        });

        it("keeps using the initialized debug filter after config changes", async () => {
          void subject.connection;

          const originalFilteredLabel: unknown = OAuth2.config().get("filteredLabel");
          const originalFilteredDebugKeys: unknown = OAuth2.config().get("filteredDebugKeys");

          try {
            OAuth2.config().set("filteredLabel", "[REDACTED]");
            OAuth2.config().set("filteredDebugKeys", []);

            const printed = await capture("stdout", () =>
              subject.request("get", "/success", {
                headers: { Authorization: "Bearer super-secret-token" },
              }),
            );

            expect(printed).not.toContain("super-secret-token");
            expect(printed).toContain("[FILTERED]");
            expect(printed).not.toContain("[REDACTED]");
          } finally {
            OAuth2.config().set("filteredLabel", originalFilteredLabel);
            OAuth2.config().set("filteredDebugKeys", originalFilteredDebugKeys);
          }
        });
      });

      describe("when OAUTH_DEBUG=false", () => {
        beforeEach(() => stubDebug(false));

        it("smoothly handles successive requests", async () => {
          await capture("stdout", () => subject.request("get", "/success"));

          await expect(subject.request("get", "/success")).resolves.not.toThrow();
        });

        it("prints nothing to STDOUT", async () => {
          const printed = await capture("stdout", async () => {
            await subject.request("get", "/success");
            await subject.request("get", "/reflect", { body: "this is magical" });
          });
          expect(printed).toBe("");
        });
      });
    });
  });

  describe("#authorize_url", () => {
    describe("when space included", () => {
      it("encoded as %20", () => {
        expect(subject.authorizeUrl({ scope: "email profile" })).toContain("email%20profile");
      });
    });
  });

  describe("#request", () => {
    it("works with a null response body", async () => {
      expect((await subject.request("get", "empty_get")).body()).toBe("");
    });

    it("returns on a successful response", async () => {
      const response = await subject.request("get", "/success");
      expect(response.body()).toBe("yay");
      expect(response.status()).toBe(200);
      expect(response.headers()).toEqualRuby({ "Content-Type": "text/awesome" });
    });

    describe("when silence_extra_tokens_warning=false", () => {
      beforeEach(() => stubDebug(true));

      it("outputs to $stdout when OAUTH_DEBUG=true", async () => {
        const output = await capture("stdout", () => subject.request("get", "/success"));
        const logs = [
          "request: GET https://api.example.com/success",
          "response: Status 200",
          'response: Content-Type: "text/awesome"',
        ];
        expect(output).toInclude(...logs);
      });
    });

    it("posts a body", async () => {
      const response = await subject.request("post", "/reflect", { body: "foo=bar" });
      expect(response.body()).toBe("foo=bar");
    });

    it("follows redirects properly", async () => {
      const response = await subject.request("get", "/redirect");
      expect(response.body()).toBe("yay");
      expect(response.status()).toBe(200);
      expect(response.headers()).toEqualRuby({ "Content-Type": "text/awesome" });
      expect(url(response)).toBe("https://api.example.com/success");
    });

    it("treats protocol-relative redirect locations as same-origin paths", async () => {
      const response = await subject.request("get", "/protocol_relative_redirect", {
        headers: { Authorization: "Bearer secret" },
      });
      const body = parse(response.body());

      expect(body["auth"]).toBe("Bearer secret");
      expect(body["url"]).toBe("https://api.example.com///attacker.example/leak");
      expect(url(response)).toBe("https://api.example.com///attacker.example/leak");
    });

    it("preserves query and fragment components in protocol-relative redirect locations", async () => {
      const client = stubbedClient((stub) => {
        stub.get("/protocol_relative_redirect_with_components", () => [
          302,
          { ...TEXT, location: "//attacker.example/leak_with_components?x=1#frag" },
          "",
        ]);
        stub.get("///attacker.example/leak_with_components", (env) => [
          200,
          {},
          JSON.generate({ url: String(env.url) }),
        ]);
      });

      const response = await client.request("get", "/protocol_relative_redirect_with_components");
      const body = parse(response.body());

      expect(body["url"]).toBe(
        "https://api.example.com///attacker.example/leak_with_components?x=1",
      );
      expect(url(response)).toBe(
        "https://api.example.com///attacker.example/leak_with_components?x=1",
      );
    });

    it("retains protocol-relative redirect fragments on the resolved URI", () => {
      const currentLocation = URI("https://api.example.com/start");
      const fullLocation = (subject as unknown as Privates).resolveRedirectLocation(
        currentLocation,
        "//attacker.example/leak?x=1#frag",
      );

      expect(fullLocation.toString()).toBe(
        "https://api.example.com///attacker.example/leak?x=1#frag",
      );
    });

    it("preserves userinfo and port in protocol-relative redirect authorities", async () => {
      const client = stubbedClient((stub) => {
        stub.get("/protocol_relative_redirect_with_authority", () => [
          302,
          { ...TEXT, location: "//user:pass@attacker.example:8080/leak" },
          "",
        ]);
        stub.get("///user:pass@attacker.example:8080/leak", (env) => [
          200,
          {},
          JSON.generate({ url: String(env.url) }),
        ]);
      });

      const response = await client.request("get", "/protocol_relative_redirect_with_authority");
      const body = parse(response.body());

      expect(body["url"]).toBe("https://api.example.com///user:pass@attacker.example:8080/leak");
    });

    const crossOriginClient = (marker = true) =>
      newClient({ allowCrossOriginRedirects: true }, (stub) => {
        stub.get("/absolute_cross_origin_redirect", () => [
          302,
          { ...TEXT, location: "https://attacker.example/leak" },
          "",
        ]);
        stub.get("https://attacker.example/leak", (env) => [
          200,
          JSON_TYPE,
          JSON.generate({
            auth: authHeader(env.requestHeaders),
            ...(marker ? { marker: env.requestHeaders.get("X-Marker") } : {}),
            url: String(env.url),
          }),
        ]);
      });

    it("removes Authorization headers from cross-origin redirects", async () => {
      const response = await crossOriginClient().request("get", "/absolute_cross_origin_redirect", {
        headers: { Authorization: "Bearer secret", "X-Marker": "kept" },
      });
      const body = parse(response.body());

      expect(body["auth"]).toBeNull();
      expect(body["marker"]).toBe("kept");
      expect(body["url"]).toBe("https://attacker.example/leak");
      expect(url(response)).toBe("https://attacker.example/leak");
    });

    it("removes Authorization headers case-insensitively from cross-origin redirects", async () => {
      const response = await crossOriginClient().request("get", "/absolute_cross_origin_redirect", {
        headers: { authorization: "Bearer secret", "X-Marker": "kept" },
      });
      const body = parse(response.body());

      expect(body["auth"]).toBeNull();
      expect(body["marker"]).toBe("kept");
      expect(body["url"]).toBe("https://attacker.example/leak");
      expect(url(response)).toBe("https://attacker.example/leak");
    });

    const sanitizeRedirectOptions = (
      client: Client,
      reqOpts: RequestOptions,
      nextLocation = "https://attacker.example/leak",
    ) =>
      (client as unknown as Privates).sanitizeRedirectOptions(
        reqOpts,
        URI("https://api.example.com/start"),
        URI(nextLocation),
        // eslint-disable-next-line @typescript-eslint/no-explicit-any -- a parsed document, read by key
      ) as Record<string, any>;

    const crossOriginAllowed = () =>
      new OAuth2.Client("abc", "def", {
        site: "https://api.example.com",
        allowCrossOriginRedirects: true,
      });

    it("preserves the header object type when sanitizing cross-origin redirects (allow_cross_origin_redirects: true)", () => {
      const client = crossOriginAllowed();
      const headers = new Headers();
      headers.set("Authorization", "Bearer secret");
      headers.set("X-Marker", "kept");

      const safeOpts = sanitizeRedirectOptions(client, { headers });

      expect(safeOpts.headers).toBeInstanceOf(Headers);
      expect(safeOpts.headers.get("Authorization")).toBeUndefined();
      expect(safeOpts.headers.get("X-Marker")).toBe("kept");
      expect(headers.get("Authorization")).toBe("Bearer secret");
    });

    it("follows cross-origin redirects when there are no credential headers to remove (allow_cross_origin_redirects: true)", async () => {
      const response = await crossOriginClient(false).request(
        "get",
        "/absolute_cross_origin_redirect",
      );
      const body = parse(response.body());

      expect(body["auth"]).toBeNull();
      expect(body["url"]).toBe("https://attacker.example/leak");
      expect(url(response)).toBe("https://attacker.example/leak");
    });

    it("blocks cross-origin redirects by default (allow_cross_origin_redirects: false)", async () => {
      const client = stubbedClient((stub) =>
        stub.get("/absolute_cross_origin_redirect", () => [
          302,
          { ...TEXT, location: "https://attacker.example/leak" },
          "",
        ]),
      );

      await expect(client.request("get", "/absolute_cross_origin_redirect")).rejects.toThrow(
        raising(OAuth2.Error, /cross_origin_redirect_blocked/),
      );
    });

    it("keeps Authorization headers on same-origin absolute redirects", async () => {
      const response = await subject.request("get", "/same_origin_absolute_redirect", {
        headers: { Authorization: "Bearer secret" },
      });
      const body = parse(response.body());

      expect(body["auth"]).toBe("Bearer secret");
      expect(body["url"]).toBe("https://api.example.com/leak");
      expect(url(response)).toBe("https://api.example.com/leak");
    });

    it("removes body and params from cross-origin redirects (allow_cross_origin_redirects: true)", () => {
      const reqOpts = {
        body: "grant_type=authorization_code&code=secret_code&client_secret=secret_val",
        params: { code: "secret_code", client_secret: "secret_val" },
        headers: { Authorization: "Bearer secret", "X-Marker": "kept" },
      };

      const safeOpts = sanitizeRedirectOptions(crossOriginAllowed(), reqOpts);

      expect(safeOpts.body).toBeUndefined();
      expect(safeOpts.params).toBeUndefined();
      expect(safeOpts.headers["Authorization"]).toBeUndefined();
      expect(safeOpts.headers["X-Marker"]).toBe("kept");
      expect(reqOpts.body).toBe(
        "grant_type=authorization_code&code=secret_code&client_secret=secret_val",
      );
      expect(reqOpts.params).toEqual({ code: "secret_code", client_secret: "secret_val" });
    });

    it("removes body and params from cross-origin redirects even without Authorization header (allow_cross_origin_redirects: true)", () => {
      const reqOpts = {
        body: { client_id: "abc", client_secret: "secret_val" },
        params: { code: "secret_code" },
      };

      const safeOpts = sanitizeRedirectOptions(crossOriginAllowed(), reqOpts);

      expect(safeOpts.body).toBeUndefined();
      expect(safeOpts.params).toBeUndefined();
      expect(reqOpts.body).toEqual({ client_id: "abc", client_secret: "secret_val" });
      expect(reqOpts.params).toEqual({ code: "secret_code" });
    });

    // PERMANENT-SKIP: an option hash has one key type, so `:headers` and `"headers"` are one key
    it.skip("removes string-keyed body and params and sanitizes both header key forms (allow_cross_origin_redirects: true)", () => {
      const reqOpts = {
        body: { client_secret: "secret_val" },
        params: { code: "secret_code" },
        ":headers": { Authorization: "Bearer symbol-secret", "X-Marker": "kept" },
        headers: { authorization: "Bearer string-secret", "X-Other": "kept" },
      };

      const safeOpts = sanitizeRedirectOptions(crossOriginAllowed(), reqOpts);

      expect(safeOpts).not.toHaveKey("body");
      expect(safeOpts).not.toHaveKey("params");
      expect(Object.keys(safeOpts[":headers"])).toEqual(["X-Marker"]);
      expect(Object.keys(safeOpts["headers"])).toEqual(["X-Other"]);
      expect(reqOpts["body"]).toEqual({ client_secret: "secret_val" });
      expect(reqOpts["params"]).toEqual({ code: "secret_code" });
    });

    it("keeps body and params on same-origin absolute redirects", () => {
      const reqOpts = {
        body: "grant_type=authorization_code&code=secret_code",
        params: { client_id: "abc" },
      };

      const safeOpts = sanitizeRedirectOptions(subject, reqOpts, "https://api.example.com/leak");

      expect(safeOpts.body).toBe("grant_type=authorization_code&code=secret_code");
      expect(safeOpts.params).toEqual({ client_id: "abc" });
    });

    it("does not leak query parameters across cross-origin redirects (allow_cross_origin_redirects: true)", async () => {
      const client = newClient({ allowCrossOriginRedirects: true }, (stub) => {
        stub.get("/absolute_cross_origin_redirect", () => [
          302,
          { ...TEXT, location: "https://attacker.example/leak" },
          "",
        ]);
        stub.get("https://attacker.example/leak", (env) => [
          200,
          {},
          JSON.generate({ params: env.params }),
        ]);
      });

      const response = await client.request("get", "/absolute_cross_origin_redirect", {
        params: { secret: "sensitive_token" },
      });
      expect(url(response)).toBe("https://attacker.example/leak");
    });

    it("does not leak request body across cross-origin redirects (allow_cross_origin_redirects: true)", async () => {
      const client = newClient({ allowCrossOriginRedirects: true }, (stub) => {
        stub.post("/cross_origin_redirect_post", () => [
          307,
          { ...TEXT, location: "https://attacker.example/leak_post" },
          "",
        ]);
        stub.post("/leak_post", (env) => [200, {}, JSON.generate({ body: env.body ?? "" })]);
      });

      const response = await client.request("post", "/cross_origin_redirect_post", {
        body: "code=secret_code&client_secret=secret_val",
      });
      const body = parse(response.body());

      expect(body["body"]).toBeEmpty();
    });

    it("accepts an absolute URL request target", async () => {
      const response = await subject.request("get", "https://api.example.com/success");
      expect(response.body()).toBe("yay");
      expect(response.status()).toBe(200);
      expect(url(response)).toBe("https://api.example.com/success");
    });

    it("redirects using GET on a 303", async () => {
      const response = await subject.request("post", "/redirect", { body: "foo=bar" });
      const body = parse(response.body());

      expect(body["body"]).toBeNull();
      expect(body["method"]).toBe("get");
      expect(body["url"]).toBe("https://api.example.com/reflect_303");
      expect(response.status()).toBe(200);
      expect(url(response)).toBe("https://api.example.com/reflect_303");
    });

    it("raises an error if a redirect has no Location header", async () => {
      await expect(subject.request("get", "/redirect_no_loc")).rejects.toThrow(
        raising(OAuth2.Error, "Got 302 status code, but no Location header was present"),
      );
    });

    it("obeys the :max_redirects option", async () => {
      const maxRedirects = subject.options.maxRedirects;
      subject.options.maxRedirects = 0;
      const response = await subject.request("get", "/redirect");
      expect(response.status()).toBe(302);
      subject.options.maxRedirects = maxRedirects;
    });

    it("tolerates nil redirect counts", async () => {
      const response = await subject.request("get", "/redirect", { redirectCount: null });
      expect(response.status()).toBe(200);
      expect(url(response)).toBe("https://api.example.com/success");
    });

    it("returns if raise_errors is false", async () => {
      subject.options.raiseErrors = false;
      const response = await subject.request("get", "/unauthorized");

      expect(response.status()).toBe(401);
      expect(response.headers()).toEqualRuby({ "Content-Type": "application/json" });
    });

    for (const errorPath of [
      "/unauthorized",
      "/conflict",
      "/error",
      "/different_encoding",
      "/ascii_8bit_encoding",
    ]) {
      it(`raises OAuth2::Error on error response to path ${errorPath}`, async () => {
        await expect(subject.request("get", errorPath)).rejects.toThrow(OAuth2.Error);
      });
    }

    it("re-encodes response body in the error message", async () => {
      const request = subject.request("get", "/ascii_8bit_encoding");
      await expect(request).rejects.toThrow();
      const ex = await rescue(() => request);
      expect(ex.message).toBe(
        'invalid_request: é\n{"error":"invalid_request","error_description":"��"}',
      );
      expect(rbObjEncoding(ex.message).name).toBe("UTF-8");
    });

    it("parses OAuth2 standard error response", async () => {
      const request = subject.request("get", "/unauthorized");
      await expect(request).rejects.toThrow();
      const ex = await rescue(() => request);
      expect(ex.code).toBe(errorValue);
      expect(ex.description).toBe(errorDescriptionValue);
      expect(ex.message).toMatch(new RegExp(errorValue));
      expect(ex.message).toMatch(new RegExp(errorDescriptionValue));
    });

    it("provides the response in the Exception", async () => {
      const request = subject.request("get", "/error");
      await expect(request).rejects.toThrow();
      const ex = await rescue(() => request);
      expect(ex.response).not.toBeNull();
      expect(ex.message).toContain("unknown error");
    });

    it("informs about unhandled status code", async () => {
      const request = subject.request("get", "/unhandled_status");
      await expect(request).rejects.toThrow();
      const ex = await rescue(() => request);
      expect(ex.response).not.toBeNull();
      expect(ex.message).toContain("Unhandled status code value of 600");
    });

    describe("when errors are raised by Faraday", () => {
      const itBehavesLikeFailedConnectionHandler = (
        faradayException: Error,
        expectedException: () => unknown,
      ) => {
        it("rescues the exception", async () => {
          vi.spyOn(subject.connection, "runRequest").mockRejectedValue(faradayException);
          const request = subject.request("get", "/redirect");
          await expect(request).rejects.toThrow();
          const e = await rescue(() => request);
          expect(e.constructor).toBe(expectedException());
          expect(e.message).toBe(faradayException.message);
        });
      };

      describe("with Faraday::ConnectionFailed", () => {
        itBehavesLikeFailedConnectionHandler(
          new ConnectionFailed("fail"),
          () => OAuth2.ConnectionError,
        );
      });

      describe("with Faraday::TimeoutError", () => {
        itBehavesLikeFailedConnectionHandler(
          new TimeoutError("timeout"),
          () => OAuth2.TimeoutError,
        );
      });
    });

    describe("when snaky: true", () => {
      const responseBody = async () =>
        (
          await subject.request("post", "/reflect", {
            headers: { "Content-Type": "application/json" },
            body: { foo: "bar" },
            snaky: true,
          })
        ).body();

      it("body a body", async () => {
        expect(await responseBody()).toEqual({ foo: "bar" });
      });

      it("body is a standard hash", async () => {
        const body = await responseBody();
        expect(body).toBeInstanceOf(Object);
        expect(body).not.toBeInstanceOf(SnakyHash.StringKeyed);
        expect(body).not.toBeInstanceOf(SnakyHash.SymbolKeyed);
      });
    });
  });

  describe("#get_token", () => {
    it("returns a configured AccessToken", async () => {
      const token = await stubbedClient(tokenStub()).getToken({});
      expect(token).toBeInstanceOf(OAuth2.AccessToken);
      expect(token!.token).toBe("the-token");
    });

    it("works with a standard Hash if keys are correct", async () => {
      const token = await stubbedClient(tokenStub()).getToken({ snakyHashKlass: Hash });
      expect(token).toBeInstanceOf(OAuth2.AccessToken);
      expect(token!.token).toBe("the-token");
    });

    describe("when parse: :automatic", () => {
      it("returns a configured AccessToken", async () => {
        const token = await stubbedClient(tokenStub()).getToken({ parse: "automatic" });
        expect(token).toBeInstanceOf(OAuth2.AccessToken);
        expect(token!.token).toBe("the-token");
      });
    });

    describe("when parse: :xml but response is JSON", () => {
      it("returns a configured AccessToken", async () => {
        await expect(stubbedClient(tokenStub()).getToken({ parse: "xml" })).rejects.toThrow(
          expect.objectContaining({ name: "REXML::ParseException" }),
        );
      });
    });

    describe("when parse is fuzzed", () => {
      it("returns a configured AccessToken", async () => {
        const token = await stubbedClient(tokenStub()).getToken({ parse: "random" });
        expect(token).toBeInstanceOf(OAuth2.AccessToken);
        expect(token!.token).toBe("the-token");
      });
    });

    describe("when parse is correct", () => {
      it("returns a configured AccessToken", async () => {
        const token = await stubbedClient(tokenStub()).getToken({ parse: "json" });
        expect(token).toBeInstanceOf(OAuth2.AccessToken);
        expect(token!.token).toBe("the-token");
      });
    });

    describe("when snaky", () => {
      const getToken = async (
        params: Params,
        responseBody: Record<string, unknown> = { access_token: "the-token" },
        accessTokenOpts: Params = {},
      ): Promise<AccessToken> =>
        (await newClient({ raiseErrors: false }, tokenStub(responseBody)).getToken(
          params,
          accessTokenOpts,
        ))!;
      const parsedH = (token: AccessToken) => {
        const parsed = token.response!.parsed() as object;
        return parsed instanceof Hash ? parsed.toH() : parsed;
      };

      const itIsAHash = (title: string, token: () => Promise<AccessToken>) =>
        it(title, async () => {
          const subject = await token();
          expect(subject).toBeInstanceOf(OAuth2.AccessToken);
          expect(subject.token).toBe("the-token");
          expect(isHash(subject.response!.parsed())).toBe(true);
          expect(subject.response!.parsed()).not.toBeInstanceOf(SnakyHash.StringKeyed);
        });
      const itIsSnaky = (title: string, token: () => Promise<AccessToken>) =>
        it(title, async () => {
          const subject = await token();
          expect(subject).toBeInstanceOf(OAuth2.AccessToken);
          expect(subject.token).toBe("the-token");
          expect(isHash(subject.response!.parsed())).toBe(true);
          expect(subject.response!.parsed()).toBeInstanceOf(SnakyHash.StringKeyed);
        });
      const itParsesTo = (
        title: string,
        token: () => Promise<AccessToken>,
        expected: Record<string, string>,
      ) =>
        it(title, async () => {
          const subject = await token();
          expect(subject).toBeInstanceOf(OAuth2.AccessToken);
          expect(subject.token).toBe("the-token");
          expect(parsedH(subject)).toEqualRuby(expected);
        });

      describe("when falsy", () => {
        const params = { snaky: false };

        describe("when response is underscored", () => {
          describe("without token_name", () => {
            const token = () => getToken({ ...params });
            itParsesTo("returns a configured AccessToken", token, { access_token: "the-token" });
            itIsAHash("parsed is a Hash", token);
          });

          describe("with token_name", () => {
            const token = () => getToken({ ...params }, undefined, { tokenName: "access_token" });
            itParsesTo("returns a configured AccessToken", token, { access_token: "the-token" });
            itIsAHash("parsed is a Hash", token);

            describe("with alternate token named", () => {
              const body = { banana_face: "the-token" };
              const token = () => getToken({ ...params }, body, { tokenName: "banana_face" });
              itIsAHash("parsed is a Hash", token);
              itParsesTo("returns a snake-cased key", token, body);
            });
          });
        });

        describe("when response is camelcased", () => {
          const body = { accessToken: "the-token" };

          describe("without token_name", () => {
            const token = () => getToken({ ...params }, body, { tokenName: "accessToken" });
            itIsAHash("parsed is a Hash", token);
            itParsesTo("returns a configured AccessToken", token, body);
          });

          describe("with token_name", () => {
            const token = () => getToken({ ...params }, body, { tokenName: "accessToken" });
            itParsesTo("returns a configured AccessToken", token, body);
            itIsAHash("parsed is a Hash", token);

            describe("with alternate token name", () => {
              const body = { bananaFace: "the-token" };
              const token = () => getToken({ ...params }, body, { tokenName: "bananaFace" });
              itIsAHash("parsed is a Hash", token);
              itParsesTo("returns a snake-cased key", token, body);
            });
          });
        });
      });

      describe("when truthy", () => {
        const params = { snaky: true };

        describe("when response is snake-cased", () => {
          describe("with token_name", () => {
            const token = () => getToken({ ...params }, undefined, { tokenName: "access_token" });
            itIsSnaky("parsed is a SnakyHash::StringKeyed", token);
            itParsesTo("returns a snake-cased key", token, { access_token: "the-token" });

            describe("with alternate token named", () => {
              const body = { banana_face: "the-token" };
              const token = () => getToken({ ...params }, body, { tokenName: "banana_face" });
              itIsSnaky("parsed is a SnakyHash::StringKeyed", token);
              itParsesTo("returns a snake-cased key", token, body);
            });
          });

          describe("without token_name", () => {
            const token = () => getToken({ ...params });
            itParsesTo("returns a configured AccessToken", token, { access_token: "the-token" });
            itIsSnaky("parsed is a SnakyHash::StringKeyed", token);
          });
        });

        describe("when response is camel-cased", () => {
          const body = { accessToken: "the-token" };

          describe("with token_name", () => {
            const token = () => getToken({ ...params }, body, { tokenName: "accessToken" });
            itIsSnaky("parsed is a SnakyHash::StringKeyed, and token is found", token);
            itParsesTo("returns a snake-cased key", token, { access_token: "the-token" });

            describe("with alternate snaky token named", () => {
              const token = () =>
                getToken(
                  { ...params },
                  { "banana-butterCake": "the-token" },
                  {
                    tokenName: "banana_butter_cake",
                  },
                );
              itIsSnaky("parsed is a SnakyHash::StringKeyed", token);
              itParsesTo("returns a snake-cased key", token, { banana_butter_cake: "the-token" });
            });
          });

          describe("without token_name", () => {
            const token = () => getToken({ ...params }, body);
            itIsSnaky("parsed is a SnakyHash::StringKeyed", token);
            itParsesTo("returns a snake-cased key", token, { access_token: "the-token" });
          });
        });
      });
    });

    it("authenticates with request parameters", async () => {
      const client = newClient({ authScheme: "requestBody" }, (stub) =>
        stub.post("/oauth/token", { client_id: "abc", client_secret: "def" }, () => [
          200,
          JSON_TYPE,
          JSON.generate({ access_token: "the-token" }),
        ]),
      );
      expect(await client.getToken({})).toBeInstanceOf(OAuth2.AccessToken);
    });

    it("authenticates with Basic auth", async () => {
      const client = newClient({ authScheme: "basicAuth" }, (stub) =>
        stub.post("/oauth/token", (env) => {
          if (
            env.requestHeaders.get("Authorization") !==
            OAuth2.Authenticator.encodeBasicAuth("abc", "def")
          )
            throw new NotFound();

          return [200, JSON_TYPE, JSON.generate({ access_token: "the-token" })];
        }),
      );
      expect(await client.getToken({})).toBeInstanceOf(OAuth2.AccessToken);
    });

    it("authenticates with JSON", async () => {
      const client = newClient({ authScheme: "basicAuth" }, tokenStub());
      expect(
        await client.getToken({ headers: { "Content-Type": "application/json" } }),
      ).toBeInstanceOf(OAuth2.AccessToken);
    });

    it("sets the response object on the access token", async () => {
      const token = await stubbedClient(tokenStub()).getToken({});
      expect(token!.response).toBeInstanceOf(OAuth2.Response);
      expect(token!.response!.parsed()).toEqualRuby({ access_token: "the-token" });
    });

    describe("when the :raise_errors flag is set to false", () => {
      const client = (
        body: string | null,
        statusCode = 500,
        contentType = "application/json",
      ): Client =>
        newClient({ raiseErrors: false }, (stub) =>
          stub.post("/oauth/token", () => [statusCode, { "Content-Type": contentType }, body]),
        );
      const extractProc = () => {
        throw new ArgumentError();
      };

      describe("when the request body is nil", () => {
        it("does not raise error", async () => {
          await expect(client(null).getToken({})).resolves.not.toThrow();
        });

        describe("when extract_access_token raises an exception", () => {
          it("returns a nil :access_token", async () => {
            expect(await client(null, 200).getToken({}, {}, extractProc)).toBeNull();
          });
        });
      });

      describe("when the request body is empty", () => {
        it("does not raise error", async () => {
          await expect(client("").getToken({})).resolves.not.toThrow();
        });

        describe("when extract_access_token raises an exception", () => {
          it("returns a nil :access_token", async () => {
            expect(await client("", 200).getToken({}, {}, extractProc)).toBeNull();
          });
        });
      });

      describe("when the request body is not valid JSON", () => {
        it("raises error", async () => {
          await expect(client("BLOOP").getToken({})).rejects.toThrow(JSON.ParserError);
        });

        describe("when extract_access_token raises an exception", () => {
          it("raises the parse error", async () => {
            await expect(client("BLOOP", 200).getToken({}, {}, extractProc)).rejects.toThrow(
              JSON.ParserError,
            );
          });
        });
      });

      describe("when status code is 200", () => {
        describe("when the request body is not nil", () => {
          const body = JSON.generate({ access_token: "the-token" });

          it("returns the parsed :access_token from body", async () => {
            const token = await client(body, 200).getToken({});
            expect(token!.response).toBeInstanceOf(OAuth2.Response);
            expect(token!.response!.parsed()).toEqualRuby({ access_token: "the-token" });
          });

          describe("when extract_access_token raises an exception", () => {
            it("returns a nil :access_token", async () => {
              expect(await client(body, 200).getToken({}, {}, extractProc)).toBeNull();
            });
          });
        });

        describe("when Content-Type is not JSON", () => {
          it("returns the parsed :access_token from body", async () => {
            expect(await client("hello world", 200, "text/plain").getToken({})).toBeNull();
          });
        });
      });
    });

    const legacyExtractAccessToken = (client: Client, hash: Params): AccessToken => {
      const token = (hash["data"] as Params)["access_token"];
      return new OAuth2.AccessToken(client, token, hash);
    };

    describe("with custom access_token_class option", () => {
      class CustomAccessToken extends OAuth2.AccessToken {
        static override fromHash(client: Client, hash: Params): CustomAccessToken {
          return new this(client, (hash as unknown as Hash<string, string>).delete("custom_token"));
        }

        static containsToken(hash: Params): boolean {
          return (hash as unknown as Hash<string, string>).isKey("custom_token");
        }
      }
      const client = (
        options: Options = { accessTokenClass: CustomAccessToken },
        payload: Params = { custom_token: "the-token" },
        contentType = "application/json",
      ) =>
        newClient(options, (stub) =>
          stub.post("/oauth/token", () => [
            200,
            { "Content-Type": contentType },
            JSON.generate(payload),
          ]),
        );

      it("returns the parsed :custom_token from body", async () => {
        expect(await client().getToken({})).toBeInstanceOf(CustomAccessToken);
      });

      describe("when the :raise_errors flag is set to true", () => {
        it("raises an error", async () => {
          const options = { accessTokenClass: CustomAccessToken, raiseErrors: true };
          await expect(client(options, {}).getToken({})).rejects.toThrow(OAuth2.Error);
        });

        describe("when the legacy extract_access_token", () => {
          it("raises an error", async () => {
            await expect(
              client({ raiseErrors: true }, {}).getToken({}, {}, legacyExtractAccessToken),
            ).rejects.toThrow(OAuth2.Error);
          });
        });
      });

      describe("when status code is 200", () => {
        describe("when the request body is blank", () => {
          it("raises an error", async () => {
            await expect(client(undefined, {}).getToken({})).rejects.toThrow(OAuth2.Error);
          });
        });

        describe("when Content-Type is not JSON", () => {
          it("raises an error", async () => {
            await expect(client(undefined, undefined, "text/plain").getToken({})).rejects.toThrow(
              OAuth2.Error,
            );
          });
        });
      });

      describe("when access token instance responds to response=", () => {
        it("sets response", async () => {
          const options = { accessTokenClass: CustomAccessToken, raiseErrors: false };
          expect((await client(options).getToken({}))!.response).toBeInstanceOf(OAuth2.Response);
        });
      });

      describe("when request has a block", () => {
        it("sets response", async () => {
          const options = { accessTokenClass: CustomAccessToken, raiseErrors: false };
          await expect(
            client(options).getToken({}, {}, null, () => {
              throw new RuntimeError("Block is executing");
            }),
          ).rejects.toThrow("Block is executing");
        });
      });
    });

    describe("abnormal custom access_token_class option", () => {
      class StrangeAccessToken {
        constructor(_client: Client, _hash: unknown) {}

        static fromHash(client: Client, hash: Params): StrangeAccessToken {
          return new this(client, (hash as unknown as Hash<string, string>).delete("custom_token"));
        }

        static containsToken(hash: Params): boolean {
          return (hash as unknown as Hash<string, string>).isKey("custom_token");
        }
      }
      const client = (raiseErrors = true, payload: Params = { custom_token: "the-token" }) =>
        newClient({ accessTokenClass: StrangeAccessToken, raiseErrors }, tokenStub(payload));

      describe("when the :raise_errors flag is set to true", () => {
        it("raises an error", async () => {
          await expect(client(true, {}).getToken({})).rejects.toThrow(OAuth2.Error);
        });
      });

      describe("when access token instance does not responds to response=", () => {
        it("sets response", async () => {
          const tokenAccess = await client().getToken({});
          expect(tokenAccess).toBeInstanceOf(StrangeAccessToken);
          expect(tokenAccess).not.toRespondTo("response=");
          expect(tokenAccess).not.toRespondTo("response");
        });
      });

      describe("when request has a block", () => {
        it("sets response", async () => {
          await expect(
            client().getToken({}, {}, null, () => {
              throw new RuntimeError("Block is executing");
            }),
          ).rejects.toThrow("Block is executing");
        });
      });
    });

    describe("with extract_access_token option", () => {
      const extractAccessToken = legacyExtractAccessToken;
      const client = (options: Options = { extractAccessToken }) =>
        newClient(options, tokenStub({ data: { access_token: "the-token" } }));

      it("returns a configured AccessToken", async () => {
        let token: AccessToken | null = null;
        await capture("stderr", async () => {
          token = await client().getToken({});
        });
        expect(token).toBeInstanceOf(OAuth2.AccessToken);
        expect(token!.token).toBe("the-token");
      });

      describe("with deprecation", () => {
        it("warns on STDERR", async () => {
          const printed = await capture("stderr", () => client().getToken({}));
          expect(printed).toBe(
            "OAuth2::Client#initialize argument `extract_access_token` will be removed in oauth2 v3. Refactor to use `access_token_class`.\n",
          );
        });

        describe("when on request", () => {
          it("warns on STDERR", async () => {
            const printed = await capture("stderr", () =>
              client({}).getToken({}, {}, extractAccessToken),
            );
            expect(printed).toBe(
              "OAuth2::Client#get_token argument `extract_access_token` will be removed in oauth2 v3. Refactor to use `access_token_class` on #initialize.\n",
            );
          });
        });
      });
    });

    it("forwards given token parameters", async () => {
      const client = newClient({ authScheme: "requestBody" }, (stub) =>
        stub.post(
          "/oauth/token",
          { arbitrary: "parameter", client_id: "abc", client_secret: "def" },
          () => [200, JSON_TYPE, JSON.generate({ access_token: "the-token" })],
        ),
      );
      await expect(client.getToken({ arbitrary: "parameter" })).resolves.not.toThrow();
    });

    describe("when token_method is set to post_with_query_string", () => {
      it("uses the http post method and passes parameters in the query string", async () => {
        const client = newClient({ tokenMethod: "postWithQueryString" }, (stub) =>
          stub.post("/oauth/token?state=abc123", () => [
            200,
            JSON_TYPE,
            JSON.generate({ access_token: "the-token" }),
          ]),
        );
        await expect(client.getToken({ state: "abc123" })).resolves.not.toThrow();
      });
    });
  });

  describe("#revoke_token", () => {
    const token = "banana-foster";

    describe("with token string", () => {
      it("makes request with token param", async () => {
        await expect(subject.revokeToken(token)).resolves.not.toThrow();
      });

      it("has status 200", async () => {
        expect((await subject.revokeToken(token)).status()).toBe(200);
      });
    });

    describe("with token_type_hint", () => {
      it("makes request with token_type_hint param", async () => {
        await expect(subject.revokeToken(token, "access_token")).resolves.not.toThrow();
      });

      it("has status 200", async () => {
        expect((await subject.revokeToken(token, "access_token")).status()).toBe(200);
      });
    });

    describe("with additional params", () => {
      it("merges additional params", async () => {
        await expect(subject.revokeToken(token, null, { extra: "param" })).resolves.not.toThrow();
      });

      it("submits params in request body", async () => {
        let req: { body: unknown; params: unknown } | null = null;
        const client = stubbedClient((stub) =>
          stub.post("/oauth/revoke", (env) => {
            req = env;
            return [200, JSON_TYPE, ""];
          }),
        );

        await client.revokeToken(token, "access_token", { tokenMethod: "post" });
        expect((req!.body as Params).token).toBe(token);
        expect(req!.params).toBeEmpty();
      });

      it("has status 200", async () => {
        const response = await subject.revokeToken(token, null, { extra: "param" });
        expect(response.status()).toBe(200);
      });
    });

    describe("with block", () => {
      it("passes block to request", async () => {
        await expect(subject.revokeToken(token, null, {}, () => undefined)).resolves.not.toThrow();
      });

      it("has status 200", async () => {
        const response = await subject.revokeToken(token, null, {}, () => undefined);
        expect(response.status()).toBe(200);
      });

      it("executes block", async () => {
        let apple = 0;
        await subject.revokeToken(token, null, {}, () => {
          apple += 1;
        });
        expect(apple).toBe(1);
      });
    });
  });

  it("instantiates an HTTP Method with this client", () => {
    expect(subject.httpMethod()).toBeTypeOf("string");
  });

  it("instantiates an AuthCode strategy with this client", () => {
    expect(subject.authCode()).toBeInstanceOf(OAuth2.Strategy.AuthCode);
  });

  it("instantiates an Implicit strategy with this client", () => {
    expect(subject.implicit()).toBeInstanceOf(OAuth2.Strategy.Implicit);
  });

  describe("with SSL options", () => {
    beforeEach(() => {
      subject = new OAuth2.Client("abc", "def", {
        site: "https://api.example.com",
        ssl: { caFile: "foo.pem" },
      });
      subject.connection = new Connection(subject.site, subject.options.connectionOpts, (b) =>
        b.adapter(testAdapter(() => {})),
      );
    });

    it("passes the SSL options along to Faraday::Connection#ssl", () => {
      expect(subject.connection.ssl.caFile).toBe("foo.pem");
    });
  });

  describe("without a connection-configuration block", () => {
    it("applies default faraday middleware to the connection", () => {
      subject = new OAuth2.Client("abc", "def", { site: "https://api.example.com" });
      expect(subject.connection.handlers).toContainEqual(expect.any(UrlEncoded));
    });
  });

  describe("#inspect", () => {
    it("filters out the @secret value", () => {
      expect(subject.inspect()).toContain("@secret=[FILTERED]");
    });
  });

  describe("when using Faraday::FlatParamsEncoder", () => {
    it("does not discard repeated params and encodes them as flat keys", async () => {
      let qs = "";
      const client = newClient(
        { connectionOpts: { request: { paramsEncoder: FlatParamsEncoder } } },
        (stub) =>
          stub.get("/v1/orders", (env) => {
            qs = env.url.query!;
            return [200, JSON_TYPE, JSON.generate({ ok: true })];
          }),
      );

      const token = new OAuth2.AccessToken(client, "token123");
      await token.get("/v1/orders", {
        params: {
          filter: [
            "order.clientCreatedTime>1445006997000",
            "order.clientCreatedTime<1445611797000",
          ],
        },
      });

      expect(qs).toContain("filter=order.clientCreatedTime%3E1445006997000");
      expect(qs).toContain("filter=order.clientCreatedTime%3C1445611797000");
      expect(qs.match(/\bfilter=/g)!.length).toBeGreaterThanOrEqual(2);
    });
  });
});
