import { describe, expect, it } from "vitest";
import { OpenID } from "../../lib/rack/openid.js";

describe("Rack::OpenID", () => {
  describe(".sanitize_params!", () => {
    function call(params: Record<string, unknown>): void {
      new OpenID(null!, null).sanitizeParamsBang(params);
    }

    it("stops the base64 encoded nonce and sig from having its +'s transformed into spaces by Rack::Request", () => {
      const params: Record<string, unknown> = {
        "openid.sig": "a string with spaces",
        "openid.response_nonce": "again with spaces!",
      };

      call(params);

      expect(params["openid.sig"]).toEqual("a+string+with+spaces");
      expect(params["openid.response_nonce"]).toEqual("again+with+spaces!");
    });
  });
});
