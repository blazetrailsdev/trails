import { setFetcher } from "../support/fetcher.js";
import openid from "openid";
import { describe, expect, it } from "vitest";
import { MockRequest } from "@blazetrails/rack";
import { IdentityPageApp, ServerApp } from "../support/rots.js";

describe("rots", () => {
  const config = { identity: "john.doe", sreg: {} };
  const identityPageApp = new IdentityPageApp(config, {});
  const serverApp = new ServerApp(config, { storage: new Map() });
  const modes: (string | null)[] = [];

  setFetcher({
    async fetch(url, body = null) {
      const env = MockRequest.envFor(
        url,
        body == null ? {} : { ":method": "POST", ":input": body },
      );
      if (body != null) modes.push(new URLSearchParams(body).get("openid.mode"));
      const app = new URL(url).pathname === "/john.doe" ? identityPageApp : serverApp;
      const [code, headers, responseBody] = app.call(env);
      return {
        code,
        headers: headers as Record<string, string>,
        body: [...(responseBody as Iterable<string>)].join(""),
      };
    },
  });

  it("answers check_authentication once for an assertion signed without an association", async () => {
    const returnTo = "http://example.org/complete";
    const rp = new openid.RelyingParty(returnTo, "http://example.org", true, false, []);
    const authUrl = await new Promise<string>((resolve, reject) =>
      rp.authenticate(
        "http://localhost:9292/john.doe?openid.success=true",
        false,
        (error, authUrl) =>
          authUrl == null ? reject(new Error(error?.message)) : resolve(authUrl),
      ),
    );
    const [, headers] = serverApp.call(MockRequest.envFor(authUrl));
    const location = (headers as Record<string, string>)["Location"];

    const result = await new Promise((resolve) =>
      rp.verifyAssertion(location, (_error, result) => resolve(result)),
    );
    expect(result).toMatchObject({ authenticated: true });
    expect(modes).toEqual(["check_authentication"]);

    const query = location.slice(location.indexOf("?") + 1);
    const [, , body] = serverApp.call(
      MockRequest.envFor("http://localhost:9292/server/", {
        ":method": "POST",
        ":input": `${query.replace("openid.mode=id_res", "openid.mode=check_authentication")}&openid.invalidate_handle=gone`,
      }),
    );
    expect([...(body as Iterable<string>)].join("")).toContain(
      "is_valid:false\ninvalidate_handle:gone\n",
    );
  });
});
