import { Builder, MockRequest, type RackApp, type RackEnv } from "@blazetrails/rack";
import { describe, expect, it } from "vitest";
import { OpenID } from "../../../lib/rack/openid.js";
import { SimpleAuth } from "../../../lib/rack/openid/simple-auth.js";
import { signedAssertion } from "../../support/assertion.js";

const IDENTIFIER = "http://simple.example/me";
const inner: RackApp = async () => [200, {}, ["hello"]];

function env(uri: string, session: object | null = {}): RackEnv {
  const env = MockRequest.envFor(uri);
  if (session != null) env["rack.session"] = session;
  return env;
}

describe("Rack::OpenID::SimpleAuth", () => {
  it("is wrapped in Rack::OpenID by new, as a middleware is built", () => {
    const app = new Builder(null, {}, (b) => {
      b.use(SimpleAuth, IDENTIFIER);
      b.run(inner);
    }).toApp();
    expect(app).toBeInstanceOf(OpenID);
    expect((app as unknown as OpenID)._app).toMatchObject({ app: inner, identifier: IDENTIFIER });
  });

  it("calls the app once the session is authenticated", async () => {
    const app = new SimpleAuth(inner, IDENTIFIER);
    const response = await app.call(env("http://example.org/", { authenticated: true }));
    expect(response).toEqual([200, {}, ["hello"]]);
  });

  it("requires a session", async () => {
    await expect(
      new SimpleAuth(inner, IDENTIFIER).call(env("http://example.org/", null)),
    ).rejects.toThrow("Rack::OpenID::SimpleAuth requires a session");
  });

  it.each([
    [IDENTIFIER, 303, true, "http://example.org/a"],
    ["http://simple.example/other", 401, undefined, undefined],
  ])(
    "authenticates only its own identifier: %s",
    async (claimedId, status, authenticated, location) => {
      const middleware = new SimpleAuth(inner, IDENTIFIER) as unknown as OpenID;
      middleware.beginAuthentication = async () => [401, {}, []];
      const query = await signedAssertion(middleware._store, "http://example.org/a", claimedId);
      const session: Record<string, unknown> = {};

      const response = await middleware.call(env(`http://example.org/a?${query}`, session));

      expect(response[0]).toBe(status);
      expect(session["authenticated"]).toBe(authenticated);
      expect((response[1] as Record<string, string>)["Location"]).toBe(location);
    },
  );
});
