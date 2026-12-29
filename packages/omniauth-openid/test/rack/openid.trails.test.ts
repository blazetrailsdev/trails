import { setFetcher, type HTTPResponse } from "../support/fetcher.js";
import openid from "openid";
import { afterEach, describe, expect, it } from "vitest";
import { MockRequest, type RackEnv } from "@blazetrails/rack";
import { Base64 } from "@blazetrails/ruby-compat/base64";
import { Digest } from "@blazetrails/ruby-compat/digest";
import {
  Consumer,
  DiffieHellman,
  InvalidOpenIDNamespace,
  Memory,
  OpenID,
  OpenIDError,
  type FailureResponse,
} from "../../lib/rack/openid.js";
import { signedAssertion } from "../support/assertion.js";
import { ServerApp, type Storage } from "../support/rots.js";

const OPENID2_NS = "http://specs.openid.net/auth/2.0";
const PROVIDER = { version: OPENID2_NS, endpoint: "http://provider.example/server" };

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
          npm.saveAssociation(PROVIDER, "sha256", mine, "secret", 60, () =>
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
    expect([...a.associations.get(PROVIDER.endpoint)!.keys()]).toEqual(["handle-1"]);
    expect([...b.associations.get(PROVIDER.endpoint)!.keys()]).toEqual(["handle-2"]);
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
    store.saveAssociation(PROVIDER, "sha256", "live", "s", 60);
    store.saveAssociation(PROVIDER, "sha256", "dead", "s", 0);

    expect(store.loadAssociation("live", PROVIDER)).not.toBeNull();
    expect(store.loadAssociation("dead", PROVIDER)).toBeNull();
  });

  it("keeps two providers' associations apart when they share a handle", () => {
    const store = new Memory();
    const other = { ...PROVIDER, endpoint: "http://other.example/server" };
    store.saveAssociation(PROVIDER, "sha256", "handle", "mine", 60);
    store.saveAssociation(other, "sha256", "handle", "theirs", 60);

    expect(store.loadAssociation("handle", PROVIDER)).toMatchObject({ secret: "mine" });
    expect(store.removeAssociation("handle", other)).toBe(true);
    expect(store.loadAssociation("handle", other)).toBeNull();
    expect(store.loadAssociation("handle", PROVIDER)).toMatchObject({ secret: "mine" });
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

  it.each(["GET", "POST"])("refuses a %s parameter that is not on return_to", async (method) => {
    const store = new Memory();
    const url = `http://example.org/extra-${method}`;
    const query = await signedAssertion(store, url, `http://extra.example/${method}`);
    const e =
      method === "GET"
        ? MockRequest.envFor(`${url}?${query}&extra=1`)
        : MockRequest.envFor(url, { ":method": "POST", ":input": `${query}&extra=1` });
    e["rack.session"] = {};

    await new OpenID(async () => [200, {}, []], store).call(e);

    expect(e[OpenID.RESPONSE]).toMatchObject({
      status: "failure",
      message: "Invalid return URL",
    });
  });
});

describe("Consumer#complete", () => {
  const OPENID1 = "http://openid.net/signon/1.1";
  const OPENID2 = OPENID2_NS;
  const RETURN_TO = "http://example.org/complete";
  const FIELDS: Record<string, string[]> = {
    [OPENID1]: ["return_to", "assoc_handle", "sig", "signed", "identity"],
    [OPENID2]: ["return_to", "assoc_handle", "sig", "signed", "op_endpoint"],
  };
  const SIGS: Record<string, string[]> = {
    [OPENID1]: ["return_to", "identity"],
    [OPENID2]: [
      "return_to",
      "identity",
      "response_nonce",
      "claimed_id",
      "assoc_handle",
      "op_endpoint",
    ],
  };

  function complete(query: Record<string, string>): Promise<FailureResponse> {
    return new Consumer({}, new Memory()).complete(query, RETURN_TO) as Promise<FailureResponse>;
  }

  function message(ns: string, fields: string[], signed: string[]): Record<string, string> {
    const query: Record<string, string> = { "openid.ns": ns, "openid.mode": "id_res" };
    for (const field of fields) query[`openid.${field}`] = "x";
    if (fields.includes("signed")) query["openid.signed"] = signed.join(",");
    return query;
  }

  it.each([OPENID1, OPENID2])("refuses a %s assertion missing a required field", async (ns) => {
    for (const field of FIELDS[ns]) {
      const fields = FIELDS[ns].filter((f) => f !== field);
      const response = await complete(message(ns, fields, SIGS[ns]));
      expect(response.status).toBe("failure");
      expect(response.message).toBe(`Missing required field ${field}`);
    }
  });

  it.each([OPENID1, OPENID2])("refuses a %s assertion with an unsigned field", async (ns) => {
    for (const field of SIGS[ns]) {
      const signed = SIGS[ns].filter((f) => f !== field);
      const response = await complete(message(ns, [...FIELDS[ns], ...SIGS[ns]], signed));
      expect(response.status).toBe("failure");
      expect(response.message).toBe(`"${field}" not signed`);
    }
  });

  it.each(["id_res", "cancel"])("raises for an unknown namespace in %s mode", async (mode) => {
    const error = await complete({ "openid.ns": "http://bogus/", "openid.mode": mode }).catch(
      (e: unknown) => e,
    );
    expect(error).toBeInstanceOf(InvalidOpenIDNamespace);
    expect((error as Error).message).toBe("Invalid null namespace: http://bogus/");
  });

  it("refuses a mode other than id_res", async () => {
    expect((await complete({ "openid.mode": "bogus" })).message).toBe("Invalid openid.mode: bogus");
    expect((await complete({ "openid.mode": "error", "openid.error": "no" })).message).toBe("no");
  });

  it("answers setup_needed only where ruby-openid does", async () => {
    const setup = { "openid.user_setup_url": "http://p/setup" };
    const needed = { status: "setup_needed", setupUrl: "http://p/setup" };
    expect(
      await complete({ ...setup, "openid.ns": OPENID2, "openid.mode": "setup_needed" }),
    ).toMatchObject(needed);
    expect(await complete({ ...setup, "openid.mode": "id_res" })).toMatchObject(needed);
    expect((await complete({ ...setup, "openid.mode": "setup_needed" })).message).toBe(
      "Invalid openid.mode: setup_needed",
    );
  });

  it("refuses a validly signed assertion whose claimed_id is not signed", async () => {
    const store = new Memory();
    const claimedId = "http://unsigned.example/";
    const query = Object.fromEntries(
      new URLSearchParams(
        (await signedAssertion(store, RETURN_TO, claimedId, {}, {}, ["claimed_id"])).replaceAll(
          "+",
          "%2B",
        ),
      ),
    );
    const consumer = new Consumer({}, store);

    expect(await consumer.complete(query, RETURN_TO)).toMatchObject({
      status: "failure",
      message: '"claimed_id" not signed',
    });

    delete query["openid.ns"];
    expect((await consumer.complete(query, RETURN_TO)).status).toBe("failure");
  });
});

describe("Rack::OpenID association failures", () => {
  function provider(respond: () => HTTPResponse): (string | null)[] {
    const seen: (string | null)[] = [];
    setFetcher({
      async fetch(_url, body = null) {
        if (body == null) {
          const link = '<link rel="openid2.provider" href="http://localhost:9292/server/" />';
          return { code: 200, headers: {}, body: `<html><head>${link}</head></html>` };
        }
        seen.push(new URLSearchParams(body).get("openid.session_type"));
        return respond();
      },
    });
    return seen;
  }

  const VALID: Record<string, string> = {
    ns: OPENID2_NS,
    assoc_type: "HMAC-SHA256",
    session_type: "DH-SHA256",
    assoc_handle: "h",
    expires_in: "60",
    dh_server_public: new DiffieHellman().public,
    enc_mac_key: Base64.strictEncode64(new Uint8Array(32)),
  };
  const kv = (args: Record<string, string>) =>
    Object.entries(args)
      .map(([k, v]) => `${k}:${v}\n`)
      .join("");

  async function begin(store: Memory): Promise<unknown> {
    return new Consumer({}, store)
      .begin("http://example.com/")
      .redirectUrl("http://example.org/", "http://example.org/complete");
  }

  it.each<[string, Record<string, string>]>([
    ["assoc_type", { assoc_type: "" }],
    ["session_type", { session_type: "no-encryption", mac_key: "AAAA" }],
    ["assoc_handle", { assoc_handle: "" }],
    ["expires_in", { expires_in: "soon" }],
    ["dh_server_public", { dh_server_public: "" }],
    ["enc_mac_key", { enc_mac_key: "AAAA" }],
  ])("does not save or retry a weaker session on a bad %s", async (_name, override) => {
    const store = new Memory();
    const seen = provider(() => ({ code: 200, headers: {}, body: kv({ ...VALID, ...override }) }));

    await expect(begin(store)).rejects.toThrow(OpenIDError);
    expect(seen).toEqual(["DH-SHA256"]);
    expect(store.associations.size).toBe(0);
  });

  it("does not retry a weaker session on another error", async () => {
    const body = kv({ ns: OPENID2_NS, error: "no" });
    const seen = provider(() => ({ code: 400, headers: {}, body }));

    await expect(begin(new Memory())).rejects.toThrow(OpenIDError);
    expect(seen).toEqual(["DH-SHA256"]);
  });

  it("rejects when the store throws", async () => {
    provider(() => ({ code: 200, headers: {}, body: kv(VALID) }));
    const store = new Memory();
    store.saveAssociation = () => {
      throw new Error("store is down");
    };

    await expect(begin(store)).rejects.toThrow(OpenIDError);
  });
});

describe("Rack::OpenID Diffie-Hellman association", () => {
  it("hashes a shared secret with a leading zero byte in its shortest form", () => {
    const consumer = new DiffieHellman(1021n);
    const server = new DiffieHellman(227n);
    const secret = (size: number) => Base64.strictEncode64(new Uint8Array(size).fill(0x6b));
    const hex = (s: string) =>
      Array.from(Base64.decode64(s), (b) => b.toString(16).padStart(2, "0")).join("");

    expect(hex(consumer.xorSecret(Digest.SHA1, server.public, secret(20)))).toBe(
      "21bf014241de4835ad62b746d7da6bb18f148965",
    );
    expect(hex(consumer.xorSecret(Digest.SHA256, server.public, secret(32)))).toBe(
      "95eeffaf5b90208aaab4e919b7a9bca62ad1a762fbad67795299b3f07a8c909f",
    );
  });

  it.each(["DH-SHA256", "DH-SHA1"])(
    "saves the provider's MAC key when a %s shared secret has a leading zero byte",
    async (sessionType) => {
      const q = DiffieHellman.MODULUS;
      const storage: Storage = new Map();
      const seen: (string | null)[] = [];
      const server = new ServerApp(
        { identity: "john.doe", sreg: {} },
        {
          storage,
          dhPrivate(consumerPubkey) {
            let priv = 1n;
            const base = Base64.decode64(consumerPubkey).reduce(
              (n, x) => (n << 8n) | BigInt(x),
              0n,
            );
            let shared = base;
            while (shared >> 1015n !== 0n || shared >> 1008n === 0n) {
              shared = (shared * base) % q;
              priv += 1n;
            }
            return priv;
          },
        },
      );
      setFetcher({
        async fetch(url, body = null) {
          if (body == null) {
            const link = '<link rel="openid2.provider" href="http://localhost:9292/server/" />';
            return { code: 200, headers: {}, body: `<html><head>${link}</head></html>` };
          }
          const requested = new URLSearchParams(body).get("openid.session_type");
          seen.push(requested);
          if (requested !== sessionType)
            return {
              code: 400,
              headers: {},
              body: `ns:${OPENID2_NS}\nerror_code:unsupported-type\n`,
            };
          const env = MockRequest.envFor(url, { ":method": "POST", ":input": body });
          const [code, , responseBody] = server.call(env);
          return { code, headers: {}, body: [...(responseBody as Iterable<string>)].join("") };
        },
      });
      const store = new Memory();

      const response = await middleware(store).call(env());

      expect(response[0]).toBe(303);
      expect(seen.at(-1)).toBe(sessionType);
      const [association] = storage.values();
      expect(
        store.loadAssociation(association.handle, {
          version: OPENID2_NS,
          endpoint: "http://localhost:9292/server/",
        }),
      ).toMatchObject({
        secret: btoa(String.fromCharCode(...association.secret)),
      });
    },
  );
});
