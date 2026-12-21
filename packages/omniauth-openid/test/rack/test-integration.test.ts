import { setFetcher, type Fetcher, type HTTPResponse } from "../support/fetcher.js";
import { Builder, MockRequest, MockResponse, type RackApp, type RackEnv } from "@blazetrails/rack";
import { Pool } from "@blazetrails/rack-session";
import { URI } from "@blazetrails/ruby-compat/uri";
import { describe, expect, it } from "vitest";
import { OpenID, type Response } from "../../lib/rack/openid.js";
import { SimpleAuth } from "../../lib/rack/openid/simple-auth.js";
import { IdentityPageApp, ServerApp, type Storage } from "../support/rots.js";

describe("integration", () => {
  class MockFetcher implements Fetcher {
    private app: Builder;

    constructor(app: Builder) {
      this.app = app;
    }

    async fetch(
      url: string,
      body: string | null = null,
      headers: object | null = null,
    ): Promise<HTTPResponse> {
      const opts: Record<string, unknown> = { ...headers };
      opts[":input"] = body;
      if (body != null) opts[":method"] = "POST";
      const env = MockRequest.envFor(url, opts);

      const [status, responseHeaders, responseBody] = await this.app.call(env);

      const buf: string[] = [];
      for (const part of responseBody as Iterable<string>) buf.push(part);

      return {
        code: status,
        headers: responseHeaders as Record<string, string>,
        body: buf.join(""),
      };
    }
  }

  const RotsServerUrl = "http://localhost:9292";

  const storage: Storage = new Map();

  const RotsApp = new Builder(null, {}, (b) => {
    const config = {
      identity: "john.doe",
      sreg: {
        nickname: "jdoe",
        fullname: "John Doe",
        email: "jhon@doe.com",
        dob: "1985-09-21",
        gender: "M",
      },
    };

    b.map(`/${config.identity}`, (b) => {
      b.run(new IdentityPageApp(config, {}) as unknown as RackApp);
    });

    b.map("/server", (b) => {
      b.run(new ServerApp(config, { storage }) as unknown as RackApp);
    });
  });

  setFetcher(new MockFetcher(RotsApp));

  let app: Pool;
  let response: MockResponse;

  async function process(...args: [string, Record<string, unknown>?]): Promise<void> {
    const env = MockRequest.envFor(...args);
    response = await MockResponse.new(...(await app.call(env)));
  }

  async function followRedirectBang(): Promise<void> {
    expect(response).toBeTruthy();
    expect(response.status).toEqual(303);

    const env = MockRequest.envFor(response.getHeader("Location"));
    const [_status, headers, _body] = await RotsApp.call(env);

    const uri = URI.parse((headers as Record<string, string>)["Location"]);
    await process(`${uri.path}?${uri.query}`);
  }

  describe("headers", () => {
    it("builds header", () => {
      expect(OpenID.buildHeader({ identity: "http://example.com/" })).toEqual(
        'OpenID identity="http://example.com/"',
      );
      expect(OpenID.buildHeader({ identity: "http://example.com/?foo=bar" })).toEqual(
        'OpenID identity="http://example.com/?foo=bar"',
      );

      let header = OpenID.buildHeader({
        identity: "http://example.com/",
        return_to: "http://example.org/",
      });
      expect(header).toMatch(/OpenID /);
      expect(header).toMatch(/identity="http:\/\/example\.com\/"/);
      expect(header).toMatch(/return_to="http:\/\/example\.org\/"/);

      header = OpenID.buildHeader({
        identity: "http://example.com/",
        required: ["nickname", "email"],
      });
      expect(header).toMatch(/OpenID /);
      expect(header).toMatch(/identity="http:\/\/example\.com\/"/);
      expect(header).toMatch(/required="nickname,email"/);
    });

    it("parses header", () => {
      expect(OpenID.parseHeader('OpenID identity="http://example.com/"')).toEqual({
        identity: "http://example.com/",
      });
      expect(OpenID.parseHeader('OpenID identity="http://example.com/?foo=bar"')).toEqual({
        identity: "http://example.com/?foo=bar",
      });
      expect(
        OpenID.parseHeader(
          'OpenID identity="http://example.com/", return_to="http://example.org/"',
        ),
      ).toEqual({ identity: "http://example.com/", return_to: "http://example.org/" });
      expect(
        OpenID.parseHeader('OpenID identity="http://example.com/", required="nickname,email"'),
      ).toEqual({ identity: "http://example.com/", required: ["nickname", "email"] });

      expect(OpenID.parseHeader('Realm="Example"')).toEqual({});
    });
  });

  describe("openid", () => {
    it("with_get", async () => {
      app = buildApp();
      await process("/", { ":method": "GET" });
      await followRedirectBang();
      expect(response.status).toEqual(200);
      expect(response.getHeader("X-Method")).toEqual("GET");
      expect(response.getHeader("X-Path")).toEqual("/");
      expect(response.body).toEqual("success");
    });

    it("with_deprecated_identity", async () => {
      app = buildApp();
      await process("/", {
        ":method": "GET",
        ":identity": `${RotsServerUrl}/john.doe?openid.success=true`,
      });
      await followRedirectBang();
      expect(response.status).toEqual(200);
      expect(response.getHeader("X-Method")).toEqual("GET");
      expect(response.getHeader("X-Path")).toEqual("/");
      expect(response.body).toEqual("success");
    });

    it("with_post_method", async () => {
      app = buildApp();
      await process("/", { ":method": "POST" });
      await followRedirectBang();
      expect(response.status).toEqual(200);
      expect(response.getHeader("X-Method")).toEqual("POST");
      expect(response.getHeader("X-Path")).toEqual("/");
      expect(response.body).toEqual("success");
    });

    it("with_custom_return_to", async () => {
      app = buildApp({ return_to: "http://example.org/complete" });
      await process("/", { ":method": "GET" });
      await followRedirectBang();
      expect(response.status).toEqual(200);
      expect(response.getHeader("X-Method")).toEqual("GET");
      expect(response.getHeader("X-Path")).toEqual("/complete");
      expect(response.body).toEqual("success");
    });

    it("with_get_nested_params_custom_return_to", async () => {
      const url = "http://example.org/complete?user[remember_me]=true";
      app = buildApp({ return_to: url });
      await process("/", { ":method": "GET" });
      await followRedirectBang();
      expect(response.status).toEqual(200);
      expect(response.getHeader("X-Method")).toEqual("GET");
      expect(response.getHeader("X-Path")).toEqual("/complete");
      expect(response.body).toEqual("success");
      expect(response.getHeader("X-Query-String")).toMatch(/remember_me/);
    });

    it("with_post_nested_params_custom_return_to", async () => {
      const url = "http://example.org/complete?user[remember_me]=true";
      app = buildApp({ return_to: url });
      await process("/", { ":method": "POST" });

      expect(response.status).toEqual(303);
      const env = MockRequest.envFor(response.getHeader("Location"));
      const [_status, headers, _body] = await RotsApp.call(env);

      const location = (headers as Record<string, string>)["Location"];
      const input = location.slice(location.indexOf("?") + 1);
      await process("http://example.org/complete?user[remember_me]=true", {
        ":method": "POST",
        ":input": input,
      });

      expect(response.status).toEqual(200);
      expect(response.getHeader("X-Method")).toEqual("POST");
      expect(response.getHeader("X-Path")).toEqual("/complete");
      expect(response.body).toEqual("success");
      expect(response.getHeader("X-Query-String")).toMatch(/remember_me/);
    });

    it("with_post_method_custom_return_to", async () => {
      app = buildApp({ return_to: "http://example.org/complete" });
      await process("/", { ":method": "POST" });
      await followRedirectBang();
      expect(response.status).toEqual(200);
      expect(response.getHeader("X-Method")).toEqual("GET");
      expect(response.getHeader("X-Path")).toEqual("/complete");
      expect(response.body).toEqual("success");
    });

    it("with_custom_return_method", async () => {
      app = buildApp({ method: "put" });
      await process("/", { ":method": "GET" });
      await followRedirectBang();
      expect(response.status).toEqual(200);
      expect(response.getHeader("X-Method")).toEqual("PUT");
      expect(response.getHeader("X-Path")).toEqual("/");
      expect(response.body).toEqual("success");
    });

    it("with_simple_registration_fields", async () => {
      app = buildApp({ required: ["nickname", "email"], optional: "fullname" });
      await process("/", { ":method": "GET" });
      await followRedirectBang();
      expect(response.status).toEqual(200);
      expect(response.getHeader("X-Method")).toEqual("GET");
      expect(response.getHeader("X-Path")).toEqual("/");
      expect(response.body).toEqual("success");
    });

    it("with_attribute_exchange", async () => {
      app = buildApp({
        required: ["http://axschema.org/namePerson/friendly", "http://axschema.org/contact/email"],
        optional: "http://axschema.org/namePerson",
      });
      await process("/", { ":method": "GET" });
      await followRedirectBang();
      expect(response.status).toEqual(200);
      expect(response.getHeader("X-Method")).toEqual("GET");
      expect(response.getHeader("X-Path")).toEqual("/");
      expect(response.body).toEqual("success");
    });

    it("with_oauth", async () => {
      app = buildApp({
        "oauth[consumer]": "www.example.com",
        "oauth[scope]": ["http://docs.google.com/feeds/", "http://spreadsheets.google.com/feeds/"],
      });
      await process("/", { ":method": "GET" });

      const location = response.getHeader("Location");
      expect(location).toMatch(/openid.oauth.consumer/);
      expect(location).toMatch(/openid.oauth.scope/);

      await followRedirectBang();
      expect(response.status).toEqual(200);
      expect(response.getHeader("X-Method")).toEqual("GET");
      expect(response.getHeader("X-Path")).toEqual("/");
      expect(response.body).toEqual("success");
    });

    it("with_pape", async () => {
      app = buildApp({
        "pape[preferred_auth_policies]": ["test_policy1", "test_policy2"],
        "pape[max_auth_age]": 600,
      });
      await process("/", { ":method": "GET" });

      const location = response.getHeader("Location");
      expect(location).toMatch(/pape\.preferred_auth_policies=test_policy1\+test_policy2/);
      expect(location).toMatch(/pape\.max_auth_age=600/);

      await followRedirectBang();
      expect(response.status).toEqual(200);
      expect(response.getHeader("X-Method")).toEqual("GET");
      expect(response.getHeader("X-Path")).toEqual("/");
      expect(response.body).toEqual("success");
    });

    // PERMANENT-SKIP: vendor/rack-openid/v1.4.2/test/test_integration.rb:264 wraps the body in `skip`, because rots never sends a user_setup_url
    it.skip("with_immediate_mode_setup_needed", async () => {
      app = buildApp({
        identifier: `${RotsServerUrl}/john.doe?openid.success=false`,
        immediate: true,
      });
      await process("/", { ":method": "GET" });

      const location = response.getHeader("Location");
      expect(location).toMatch(/openid.mode=checkid_immediate/);

      await followRedirectBang();
      expect(response.status).toEqual(307);
      expect(response.getHeader("X-Method")).toEqual("GET");
      expect(response.getHeader("X-Path")).toEqual("/");
      expect(response.getHeader("Location")).toEqual(RotsServerUrl);
      expect(response.body).toEqual("setup_needed");
    });

    it("with_realm_wildcard", async () => {
      app = buildApp({ realm_domain: "*.example.org" });
      await process("/", { ":method": "GET" });

      const location = response.getHeader("Location");
      expect(location).toMatch(/openid.realm=http%3A%2F%2F%2A.example.org/);

      await followRedirectBang();
      expect(response.status).toEqual(200);
    });

    it("with_inferred_realm", async () => {
      app = buildApp();
      await process("/", { ":method": "GET" });

      const location = response.getHeader("Location");
      expect(location).toMatch(/openid.realm=http%3A%2F%2Fexample.org/);

      await followRedirectBang();
      expect(response.status).toEqual(200);
    });

    it("with_missing_id", async () => {
      app = buildApp({ identifier: `${RotsServerUrl}/john.doe` });
      await process("/", { ":method": "GET" });
      await followRedirectBang();
      expect(response.status).toEqual(400);
      expect(response.getHeader("X-Method")).toEqual("GET");
      expect(response.getHeader("X-Path")).toEqual("/");
      expect(response.body).toEqual("cancel");
    });

    it("with_timeout", async () => {
      app = buildApp({ identifier: RotsServerUrl });
      await process("/", { ":method": "GET" });
      expect(response.status).toEqual(400);
      expect(response.getHeader("X-Method")).toEqual("GET");
      expect(response.getHeader("X-Path")).toEqual("/");
      expect(response.body).toEqual("missing");
    });

    it("sanitize_query_string", async () => {
      app = buildApp();
      await process("/", { ":method": "GET" });
      await followRedirectBang();
      expect(response.status).toEqual(200);
      expect(response.getHeader("X-Path")).toEqual("/");
      expect(response.getHeader("X-Query-String")).toEqual("");
    });

    it("passthrough_standard_http_basic_auth", async () => {
      app = buildApp();
      await process("/", { ":method": "GET", MOCK_HTTP_BASIC_AUTH: "1" });
      expect(response.status).toEqual(401);
    });

    function buildApp(options: Record<string, unknown> = {}): Pool {
      options["identifier"] ??= `${RotsServerUrl}/john.doe?openid.success=true`;

      const app: RackApp = async (env: RackEnv) => {
        const resp = env[OpenID.RESPONSE] as Response | undefined;
        if (resp != null) {
          const headers: Record<string, string> = {
            "X-Path": env["PATH_INFO"] as string,
            "X-Method": env["REQUEST_METHOD"] as string,
            "X-Query-String": env["QUERY_STRING"] as string,
          };
          if (resp.status === "success") {
            return [200, headers, [resp.status]];
          } else if (resp.status === "setup_needed") {
            headers["Location"] = RotsServerUrl;
            return [307, headers, [resp.status]];
          } else {
            return [400, headers, [resp.status]];
          }
        } else if (env["MOCK_HTTP_BASIC_AUTH"] != null) {
          return [401, { [OpenID.AUTHENTICATE_HEADER]: 'Realm="Example"' }, []];
        } else {
          return [401, { [OpenID.AUTHENTICATE_HEADER]: OpenID.buildHeader(options) }, []];
        }
      };
      return new Pool(new OpenID(app) as unknown as RackApp);
    }
  });

  describe("simple auth", () => {
    it("can login", async () => {
      app = buildApp(`${RotsServerUrl}/john.doe?openid.success=true`);

      await process("/dashboard");
      await followRedirectBang();

      expect(response.status).toEqual(303);
      expect(response.getHeader("Location")).toEqual("http://example.org/dashboard");

      const cookie = String(response.getHeader("Set-Cookie")).split(";")[0];
      await process("/dashboard", { HTTP_COOKIE: cookie });
      expect(response.status).toEqual(200);
      expect(response.body).toEqual("Hello");
    });

    it("fails login", async () => {
      app = buildApp(`${RotsServerUrl}/john.doe`);

      await process("/dashboard");
      await followRedirectBang();
      expect(response.getHeader("Location")).toMatch(RotsServerUrl);
    });

    function buildApp(identifier: string): Pool {
      const app: RackApp = async (_env: RackEnv) => [
        200,
        { "Content-Type": "text/html" },
        ["Hello"],
      ];
      return new Pool(new SimpleAuth(app, identifier) as unknown as RackApp);
    }
  });
});
