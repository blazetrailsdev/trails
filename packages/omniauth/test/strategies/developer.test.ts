import type {} from "@blazetrails/vitest-matchers";
import { Builder, MockRequest } from "@blazetrails/rack";
import { Cookie } from "@blazetrails/rack-session";
import { SecureRandom } from "@blazetrails/ruby-compat/secure-random";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { AuthHash } from "../../lib/auth-hash.js";
import { OmniAuth, Strategies } from "../../lib/omniauth.js";
import { Developer } from "../../lib/strategies/developer.js";
import "../helper.js";

type Env = Record<string, unknown>;

describe("OmniAuth::Strategies::Developer", () => {
  let app: () => unknown = () =>
    new Builder(null, {}, (b) => {
      b.freezeApp();
      b.use(Cookie, { secret: SecureRandom.hex(32) });
      b.use(Developer);
      b.run((_env: Env) => [200, {}, ["Not Found"]]);
    }).toApp();
  const defaultApp = app;
  let lastResponse: { status: number; headers: Record<string, string>; body: string };
  let lastRequestEnv: Env;

  afterEach(() => {
    app = defaultApp;
  });

  async function request(method: string, uri: string, params: Record<string, string> = {}) {
    lastRequestEnv = MockRequest.envFor(uri, { ":method": method, ":params": params });
    const [status, headers, body] = (await (app() as { call(env: Env): unknown }).call(
      lastRequestEnv,
    )) as [number, Record<string, string>, Iterable<string>];
    lastResponse = { status, headers, body: [...body].join("") };
  }
  const post = (uri: string) => request("POST", uri);
  const get = (uri: string, params: Record<string, string>) => request("GET", uri, params);

  const formHead = [
    "      <!DOCTYPE html>",
    "      <html>",
    "      <head>",
    '        <meta http-equiv="Content-Type" content="text/html; charset=utf-8">',
    "        <title>User Info</title>",
    "        ",
    "<style type='text/css'>body { color: red; }</style>",
    "        ",
    "      </head>",
    "      <body>",
    "      <h1>User Info</h1>",
    "      <form method='get' action='/auth/developer/callback' noValidate='noValidate'>\n",
  ].join("\n");

  function formPage(fields: [string, string][]): string {
    const inputs = fields.map(
      ([label, name]) =>
        `\n<label for='${name}'>${label}:</label>\n<input type='text' id='${name}' name='${name}'/>`,
    );
    return `${formHead}${inputs.join("")}\n<button type='submit'>Sign In</button>      </form>\n      </body>\n      </html>\n`;
  }

  describe("request phase", () => {
    let originalCss: string;
    beforeEach(() => {
      originalCss = OmniAuth.config().formCss;
      OmniAuth.config().formCss = "body { color: red; }";
    });
    afterEach(() => {
      OmniAuth.config().formCss = originalCss;
    });

    it("displays a form with a text field for each of the fields", async () => {
      await post("/auth/developer");

      expect(lastResponse.status).toBe(200);
      expect(lastResponse.headers["content-type"]).toBe("text/html");
      expect(lastResponse.body).toBe(
        formPage([
          ["Name", "name"],
          ["Email", "email"],
        ]),
      );
    });

    describe("with custom fields", () => {
      beforeEach(() => {
        app = () =>
          new Builder(null, {}, (b) => {
            b.use(Cookie, { secret: SecureRandom.hex(32) });
            b.use(Developer, { fields: ["first_name", "last_name"] });
            b.run((_env: Env) => [200, {}, ["Not Found"]]);
          }).toApp();
      });

      it("humanizes the labels", async () => {
        await post("/auth/developer");

        expect(lastResponse.body).toBe(
          formPage([
            ["First name", "first_name"],
            ["Last name", "last_name"],
          ]),
        );
      });
    });

    it("uses OmniAuth::Form even if a strategy is named Form", async () => {
      (Strategies as unknown as Env)["Form"] = class {};
      try {
        await post("/auth/developer");
      } finally {
        delete (Strategies as unknown as Env)["Form"];
      }

      expect(lastResponse.body).toBe(
        formPage([
          ["Name", "name"],
          ["Email", "email"],
        ]),
      );
    });
  });

  describe("callback phase", () => {
    const authHash = () => lastRequestEnv["omniauth.auth"] as AuthHash;

    describe("with default options", () => {
      beforeEach(async () => {
        await get("/auth/developer/callback", { name: "Example User", email: "user@example.com" });
      });

      it("sets the name in the auth hash", () => {
        expect(authHash().info.name).toBe("Example User");
      });

      it("sets the email in the auth hash", () => {
        expect(authHash().info.email).toBe("user@example.com");
      });

      it("sets the uid to the email", () => {
        expect(authHash().uid).toBe("user@example.com");
      });
    });

    describe("with custom options", () => {
      beforeEach(async () => {
        app = () =>
          new Builder(null, {}, (b) => {
            b.freezeApp();
            b.use(Cookie, { secret: SecureRandom.hex(32) });
            b.use(Developer, { fields: ["firstName", "lastName"], uidField: "lastName" });
            b.run((_env: Env) => [200, {}, ["Not Found"]]);
          }).toApp();
        await get("/auth/developer/callback", { firstName: "Example", lastName: "User" });
      });

      it("sets info fields properly", () => {
        expect(authHash().info.name).toBe("Example User");
      });

      it("sets the uid properly", () => {
        expect(authHash().uid).toBe("User");
      });
    });
  });
});
