import openid from "openid";
import { MockRequest, type RackEnv, type RackResponse } from "@blazetrails/rack";
import { OmniAuth, Strategies } from "@blazetrails/omniauth";
import { afterEach, describe, expect, it, vi } from "vitest";
import { OpenID } from "../../../lib/omniauth-openid.js";
import { AXError, Memory, NamespaceError } from "../../../lib/rack/openid.js";
import { signedAssertion } from "../../support/assertion.js";
import "../../helper.js";

const CALLBACK = "http://example.org/auth/open-id/callback";
const AX_NS = "http://openid.net/srv/ax/1.0";
const SREG_NS = "http://openid.net/extensions/sreg/1.1";
type Auth = { uid: unknown; provider: unknown; info: { toHash(): Map<string, unknown> } };
type Authenticate = (...args: unknown[]) => void;
const npm = openid as unknown as { authenticate: Authenticate };

afterEach(() => {
  vi.restoreAllMocks();
});

async function callback(
  claimedId: string,
  extension: Record<string, string> = {},
  unsigned: Record<string, string> = {},
) {
  const store = new Memory();
  const strategy = new OpenID(async () => [200, {}, ["app"]], { store });
  const env = MockRequest.envFor(
    `${CALLBACK}?${await signedAssertion(store, CALLBACK, claimedId, extension, unsigned)}`,
  );
  env["rack.session"] = {};
  const response = await (
    strategy as unknown as { call(env: RackEnv): Promise<RackResponse> }
  ).call(env);
  return { response, env, auth: env["omniauth.auth"] as Auth | undefined };
}

async function request(uri: string, options: Record<string, unknown> = {}) {
  const env = MockRequest.envFor(uri, { ":method": "POST" });
  env["rack.session"] = {};
  const strategy = new OpenID(async () => [404, {}, []], options);
  const response = await (
    strategy as unknown as { call(env: RackEnv): Promise<RackResponse> }
  ).call(env);
  return { response, env };
}

describe("OmniAuth::Strategies::OpenID", () => {
  it("resolves from each provider name", () => {
    expect(OmniAuth.Utils.camelize("openid")).toBe("OpenID");
    expect(OmniAuth.Utils.camelize("open_id")).toBe("OpenID");
    expect(OmniAuth.Utils.camelize("open-id")).toBe("OpenID");
    expect(Strategies.OpenID).toBe(OpenID);
  });

  it("redirects to the provider with the callback URL and trust root", async () => {
    const seen: unknown[] = [];
    vi.spyOn(npm, "authenticate").mockImplementation((...args) => {
      seen.push(...args.slice(0, 4));
      (args[5] as (e: null, url: string) => void)(null, "http://provider/");
    });
    const uri = "http://example.org/auth/open-id?openid_url=http://me.example/";

    const { response } = await request(uri);

    expect(response[0]).toBe(303);
    expect(seen).toEqual([
      "http://me.example/",
      `${CALLBACK}?openid_url=http://me.example/&_method=post`,
      "http://example.org",
      false,
    ]);

    seen.length = 0;
    await request(uri, { trustRoot: async (root: string) => `${root}trusted` });
    expect(seen[2]).toBe("http://example.org/trusted");
  });

  it("fails with connection-failed when discovery fails", async () => {
    vi.spyOn(npm, "authenticate").mockImplementation((...args) =>
      (args[5] as (e: object) => void)({ message: "none" }),
    );
    const { env } = await request("http://example.org/auth/open-id?openid_url=http://me.example/");
    expect(env["omniauth.error.type"]).toBe("connection-failed");
  });

  it("builds the auth hash from signed sreg and ax fields", async () => {
    const { auth } = await callback("http://ax.example/me#frag", {
      "ns.sreg": SREG_NS,
      "sreg.email": "sreg@example.com",
      "sreg.postcode": "12345",
      "ns.ext1": AX_NS,
      "ext1.mode": "fetch_response",
      "ext1.type.e": OpenID.AX.email,
      "ext1.value.e": "ax@example.com",
      "ext1.type.first-name": OpenID.AX.firstName,
      "ext1.count.first-name": "1",
      "ext1.value.first-name.1": "Ada",
      "ext1.type.l": OpenID.AX.lastName,
      "ext1.value.l": "Lovelace",
      "ext1.type.w": OpenID.AX.website,
      "ext1.value.w": "http://ada.example/",
    });
    expect(auth!.provider).toBe("open-id");
    expect(auth!.uid).toBe("http://ax.example/me");
    expect(Object.fromEntries(auth!.info.toHash())).toEqual({
      email: "ax@example.com",
      firstName: "Ada",
      lastName: "Lovelace",
      name: "Ada Lovelace",
      location: "12345",
      urls: ["Website", "http://ada.example/"],
    });
  });

  it("ignores extension fields the provider did not sign", async () => {
    const { auth } = await callback(
      "http://unsigned.example/me",
      { "ns.sreg": SREG_NS, "sreg.nickname": "ada" },
      {
        "sreg.email": "admin@example.com",
        "ns.ax": AX_NS,
        "ax.mode": "fetch_response",
        "ax.type.e": OpenID.AX.email,
        "ax.value.e": "admin@example.com",
      },
    );
    expect(auth!.uid).toBe("http://unsigned.example/me");
    expect(auth!.info.toHash().get("email")).toBeUndefined();
    expect(auth!.info.toHash().get("nickname")).toBeUndefined();
  });

  it("fails when a declared ax type has no value", async () => {
    const { env } = await callback("http://missing.example/me", {
      "ns.ax": AX_NS,
      "ax.mode": "fetch_response",
      "ax.type.email": OpenID.AX.email,
    });
    expect(env["omniauth.error.type"]).toBe("Missing value.email in FetchResponse");
  });

  it("fails when the sreg alias names another extension", async () => {
    const { env } = await callback("http://alias.example/me", { "ns.sreg": "http://other/" });
    expect(env["omniauth.error"]).toBeInstanceOf(NamespaceError);
  });

  it("fails when an ax type has more than one value", async () => {
    const { env } = await callback("http://many.example/me", {
      "ns.ax": AX_NS,
      "ax.mode": "fetch_response",
      "ax.type.email": OpenID.AX.email,
      "ax.count.email": "2",
      "ax.value.email.1": "a@example.com",
      "ax.value.email.2": "b@example.com",
    });
    expect(env["omniauth.error"]).toBeInstanceOf(AXError);
  });

  it("fails with invalid-credentials without a successful response", async () => {
    const env = MockRequest.envFor(`${CALLBACK}?openid.mode=cancel`);
    env["rack.session"] = {};
    const strategy = new OpenID(async () => [200, {}, []]);
    await (strategy as unknown as { call(env: RackEnv): Promise<unknown> }).call(env);
    expect(env["omniauth.error.type"]).toBe("invalid-credentials");
  });
});
