import { Builder, type MockResponse, type RackApp } from "@blazetrails/rack";
import { Cookie } from "@blazetrails/rack-session";
import { Session } from "@blazetrails/rack-test";
import { SecureRandom } from "@blazetrails/ruby-compat/secure-random";
import { beforeEach, describe, expect, it } from "vitest";
import { OpenID } from "../../../lib/omniauth-openid.js";
import "../../helper.js";

describe("OmniAuth::Strategies::OpenID", () => {
  let lastResponse: MockResponse;

  function app(): RackApp {
    const strat = OpenID;
    return new Builder(null, {}, (b) => {
      b.use(Cookie, { secret: SecureRandom.hex(64) });
      b.use(strat);
      b.run((async (env: Record<string, unknown>) => [
        404,
        { "Content-Type": "text/plain" },
        [String("omniauth.auth" in env)],
      ]) as RackApp);
    }).toApp() as RackApp;
  }

  describe("/auth/open_id without an identifier URL", () => {
    beforeEach(async () => {
      lastResponse = await new Session(app()).post("/auth/open-id");
    });

    it("responds with OK", () => {
      expect(lastResponse.isOk).toBeTruthy();
    });

    it("responds with HTML", () => {
      expect(lastResponse.contentType).toEqual("text/html");
    });

    it("renders an identifier URL input", () => {
      expect(lastResponse.body).toMatch(/<input[^>]*openid_url/);
    });
  });

  describe("followed by /auth/open_id/callback", () => {
    describe("successful", () => {
      it.todo("should set provider to open_id");
      it.todo("should create auth_hash based on sreg");
      it.todo("should create auth_hash based on ax");
    });

    describe("unsuccessful", () => {
      describe("returning with expired credentials", () => {
        // PERMANENT-SKIP: the spec marks this example `pending` and never issues a request
        it.skip("redirects to invalid credentials", () => {
          expect(lastResponse.isRedirect).toBeTruthy();
          expect(lastResponse).toMatch(/invalid-credentials/);
        });
      });
    });
  });
});
