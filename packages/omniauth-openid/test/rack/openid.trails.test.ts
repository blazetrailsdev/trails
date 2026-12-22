import { setFetcher, type HTTPResponse } from "../support/fetcher.js";
import openid from "openid";
import { afterEach, describe, expect, it } from "vitest";
import { MockRequest, type RackEnv } from "@blazetrails/rack";
import { Base64 } from "@blazetrails/ruby-compat/base64";
import { Digest } from "@blazetrails/ruby-compat/digest";
import {
  AssociationManager,
  Consumer,
  DiffieHellman,
  Memory,
  Message,
  numToBase64,
  OpenID,
  OpenIDError,
  type FailureResponse,
} from "../../lib/rack/openid.js";
import { signedAssertion } from "../support/assertion.js";
import { ServerApp, type Storage } from "../support/rots.js";

const OPENID2_NS = "http://specs.openid.net/auth/2.0";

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

  it("raises for a namespace Message does not allow", async () => {
    await expect(complete(message("http://bogus/", [], []))).rejects.toThrow(
      "Invalid null namespace: http://bogus/",
    );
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

describe("AssociationManager#extract_association", () => {
  const answer = {
    ns: OPENID2_NS,
    assoc_type: "HMAC-SHA1",
    session_type: "DH-SHA1",
    assoc_handle: "h",
    expires_in: "60",
    mac_key: "c2VjcmV0",
  };
  const extract = (args: Record<string, string>) =>
    new AssociationManager(new Memory(), "http://p/").extractAssociation(
      Message.fromOpenidArgs(args),
      AssociationManager.createSession("DH-SHA1"),
    );

  it.each([
    [
      { session_type: "no-encryption" },
      "Session type mismatch. Expected DH-SHA1, got no-encryption",
    ],
    [
      { assoc_type: "HMAC-SHA256" },
      "Unsupported assoc_type for session DH-SHA1 returned: HMAC-SHA256",
    ],
    [{ expires_in: "soon" }, "Invalid expires_in field: soon"],
    [
      {},
      `Malformed response for DH-SHA1 session: <${OPENID2_NS}>dh_server_public not in this message`,
    ],
  ])("refuses %o", (override, message) => {
    expect(() => extract({ ...answer, ...override })).toThrow(message);
  });

  it("accepts an OpenID 1 provider's no-encryption answer", () => {
    const { ns: _ns, session_type: _sessionType, ...openid1 } = answer;
    expect(extract(openid1)).toEqual({
      handle: "h",
      secret: new TextEncoder().encode("secret"),
      expiresIn: 60,
      assocType: "HMAC-SHA1",
    });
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

  const dhAnswer = () => {
    const secret = Base64.strictEncode64(new Uint8Array(32));
    const server = numToBase64(new DiffieHellman().public);
    return `ns:${OPENID2_NS}\nassoc_type:HMAC-SHA256\nsession_type:DH-SHA256\nassoc_handle:h\nexpires_in:60\ndh_server_public:${server}\nenc_mac_key:${secret}\n`;
  };

  async function begin(store: Memory): Promise<unknown> {
    return new Consumer({}, store)
      .begin("http://example.com/")
      .redirectUrl("http://example.org/", "http://example.org/complete");
  }

  it.each([
    ["no assoc_type", 200, `ns:${OPENID2_NS}\nassoc_handle:h\n`],
    ["an unknown ns", 200, "ns:http://bogus/\n"],
    ["another error", 400, `ns:${OPENID2_NS}\nerror:no\n`],
  ])("does not retry a weaker session on %s", async (_name, code, body) => {
    const seen = provider(() => ({ code, headers: {}, body }));

    await expect(begin(new Memory())).rejects.toThrow(OpenIDError);
    expect(seen).toEqual(["DH-SHA256"]);
  });

  it("rejects when the store throws", async () => {
    provider(() => ({ code: 200, headers: {}, body: dhAnswer() }));
    const store = new Memory();
    store.saveAssociation = () => {
      throw new Error("store is down");
    };

    await expect(begin(store)).rejects.toThrow(OpenIDError);
  });

  it("names the network and status errors as ruby-openid does", async () => {
    const request = () =>
      new AssociationManager(new Memory(), "http://p/").requestAssociation(
        "HMAC-SHA256",
        "DH-SHA256",
      );

    provider(() => {
      throw new Error("refused");
    });
    await expect(request()).rejects.toThrow("Unable to contact OpenID server: refused");
    provider(() => ({ code: 500, headers: {}, body: "" }));
    await expect(request()).rejects.toThrow("bad status code from server http://p/: 500");
  });
});

describe("Rack::OpenID Diffie-Hellman association", () => {
  it("hashes a shared secret with a leading zero byte in its shortest form", () => {
    const consumer = new DiffieHellman(null, null, 1021n);
    const server = new DiffieHellman(null, null, 227n);
    const xor = (algorithm: typeof Digest.SHA1, size: number) =>
      Array.from(
        consumer.xorSecret(algorithm, server.public, new Uint8Array(size).fill(0x6b)),
        (b) => b.toString(16).padStart(2, "0"),
      ).join("");

    expect(consumer.getSharedSecret(server.public).toString(2)).toHaveLength(1015);
    expect(xor(Digest.SHA1, 20)).toBe("21bf014241de4835ad62b746d7da6bb18f148965");
    expect(xor(Digest.SHA256, 32)).toBe(
      "95eeffaf5b90208aaab4e919b7a9bca62ad1a762fbad67795299b3f07a8c909f",
    );
  });

  it.each(["DH-SHA256", "DH-SHA1"])(
    "saves the provider's MAC key when a %s shared secret has a leading zero byte",
    async (sessionType) => {
      const q = DiffieHellman.DEFAULT_MOD;
      const storage: Storage = new Map();
      const seen: (string | null)[] = [];
      const server = new ServerApp(
        { identity: "john.doe", sreg: {} },
        {
          storage,
          dhPrivate(consumerPubkey) {
            let priv = 1n;
            let shared = consumerPubkey;
            while (shared >> 1015n !== 0n || shared >> 1008n === 0n) {
              shared = (shared * consumerPubkey) % q;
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
      expect(store.loadAssociation(association.handle)).toMatchObject({
        secret: btoa(String.fromCharCode(...association.secret)),
      });
    },
  );
});
