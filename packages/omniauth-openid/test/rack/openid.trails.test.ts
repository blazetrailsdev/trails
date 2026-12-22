import openid from "openid";
import { afterEach, describe, expect, it } from "vitest";
import { MockRequest, type RackEnv } from "@blazetrails/rack";
import { Memory, OpenID } from "../../lib/rack/openid.js";
import { signedAssertion } from "../support/assertion.js";

type Authenticate = (...args: unknown[]) => void;
type Npm = {
  authenticate: Authenticate;
  saveAssociation: (...args: unknown[]) => void;
};
const npm = openid as unknown as Npm;
const authenticate = npm.authenticate;

afterEach(() => {
  npm.authenticate = authenticate;
});

function middleware(store: Memory): OpenID {
  return new OpenID(
    async () => [
      401,
      { "WWW-Authenticate": OpenID.buildHeader({ identifier: "http://example.com/" }) },
      [],
    ],
    store,
  );
}

function env(): RackEnv {
  const env = MockRequest.envFor("http://example.org/login");
  env["rack.session"] = {};
  return env;
}

describe("Rack::OpenID store", () => {
  it("keeps each instance's association in its own store across an await", async () => {
    let handle = 0;
    npm.authenticate = (_identifier, returnUrl, _realm, _immediate, _stateless, callback) => {
      const mine = `handle-${++handle}`;
      setTimeout(
        () =>
          npm.saveAssociation({}, "sha256", mine, "secret", 60, () =>
            (callback as (e: null, url: string) => void)(
              null,
              `http://provider/?return_to=${String(returnUrl)}`,
            ),
          ),
        5,
      );
    };
    const [a, b] = [new Memory(), new Memory()];

    const [ra, rb] = await Promise.all([middleware(a).call(env()), middleware(b).call(env())]);

    expect(ra[0]).toBe(303);
    expect(rb[0]).toBe(303);
    expect([...a.associations.keys()]).toEqual(["handle-1"]);
    expect([...b.associations.keys()]).toEqual(["handle-2"]);
  });

  it("escapes and sorts the message after the endpoint's own query", async () => {
    npm.authenticate = (...args) =>
      (args[5] as (e: null, url: string) => void)(
        null,
        "http://p/?z=1%20*&y=2&openid.mode=checkid_setup&openid.realm=http://*.b&openid.claimed_id=a%20b",
      );

    const [, headers] = await middleware(new Memory()).call(env());

    expect((headers as Record<string, string>)["Location"]).toBe(
      "http://p/?z=1%20*&y=2&openid.claimed_id=a+b&openid.mode=checkid_setup&openid.realm=http%3A%2F%2F%2A.b",
    );
  });

  it("answers a MissingResponse when discovery fails", async () => {
    npm.authenticate = (...args) =>
      (args[5] as (e: object) => void)({ message: "No providers found" });
    const e = env();
    let seen: unknown;
    const app = new OpenID(async (inner) => {
      seen = inner[OpenID.RESPONSE];
      return seen
        ? [200, {}, []]
        : [401, { "WWW-Authenticate": 'OpenID identifier="http://x/"' }, []];
    });

    const response = await app.call(e);

    expect(response[0]).toBe(200);
    expect(seen).toBeInstanceOf(OpenID.MissingResponse);
  });
});

describe("Rack::OpenID headers", () => {
  it("round-trips build_header and parse_header", () => {
    const header = OpenID.buildHeader({
      identifier: "http://josh.openid.com/",
      required: ["nickname", "email"],
    });

    expect(header).toBe('OpenID identifier="http://josh.openid.com/", required="nickname,email"');
    expect(OpenID.parseHeader(header)).toEqual({
      identifier: "http://josh.openid.com/",
      required: ["nickname", "email"],
    });
  });

  it("parses an empty or trailing-comma value the way Ruby's split does", () => {
    expect(OpenID.parseHeader('OpenID identifier="", required="a,b,"')).toEqual({
      identifier: null,
      required: ["a", "b"],
    });
  });
});

describe("Rack::OpenID default store", () => {
  it("drops an association once it expires", () => {
    const store = new Memory();
    store.saveAssociation({}, "sha256", "live", "s", 60);
    store.saveAssociation({}, "sha256", "dead", "s", 0);

    expect(store.loadAssociation("live")).not.toBeNull();
    expect(store.loadAssociation("dead")).toBeNull();
  });
});

describe("Rack::OpenID#call", () => {
  it.each(["GET", "POST"])(
    "verifies a %s signature and nonce whose + arrived as a space",
    async (method) => {
      const store = new Memory();
      const url = `http://example.org/plus-${method}`;
      const query = await signedAssertion(store, url, `http://plus.example/${method}`);
      const e =
        method === "GET"
          ? MockRequest.envFor(`${url}?${query}`)
          : MockRequest.envFor(url, { ":method": "POST", ":input": query });
      e["rack.session"] = {};

      await new OpenID(async () => [200, {}, []], store).call(e);

      expect(e[OpenID.RESPONSE]).toMatchObject({
        status: "success",
        displayIdentifier: `http://plus.example/${method}`,
      });
    },
  );
});
