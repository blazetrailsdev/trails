import { readFileSync } from "node:fs";
import { join } from "node:path";
import { OpenSSL } from "@blazetrails/ruby-compat/openssl";
import { Warning } from "@blazetrails/ruby-compat/kernel-warn";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { describe, expect, expectTypeOf, it, vi } from "vitest";
import {
  Base64,
  Ecdsa,
  EncodeError,
  EncodedToken,
  ExpiredSignature,
  ImmatureSignature,
  IncorrectAlgorithm,
  InvalidAudError,
  InvalidIssuerError,
  JWK,
  JWT,
  KeyFinder,
  MalformedTokenError,
  MissingRequiredClaim,
  SignatureError,
  VerificationError,
} from "../lib/jwt.js";

describe("HMAC keys that hold public key material", () => {
  const openssh = "ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIGb9 user@host";

  it("refuses them as bytes", () => {
    const key = new TextEncoder().encode(openssh);
    expect(() => JWT.encode({ pay: "load" }, key, "HS256")).toThrow(
      new EncodeError("HMAC key cannot be a public key or certificate"),
    );
  });

  it("separates the OpenSSH key type with ASCII whitespace only", () => {
    const secret = `\u00a0${openssh}`;
    const token = JWT.encode({ pay: "load" }, secret, "HS256");
    expect(JWT.decode(token, secret, true, { algorithm: "HS256" })[0]).toEqual({ pay: "load" });
  });
});

describe("JWT.decode with a Symbol issuer", () => {
  it("matches it by its name", () => {
    const token = JWT.encode({ iss: "me" }, "secret", "HS256");
    const iss = Symbol.for("me");
    expect(JWT.decode(token, "secret", true, { verifyIss: true, iss })[0]).toEqual({ iss: "me" });
  });
});

describe("JWT.encode with a Symbol in the payload", () => {
  it("writes it by its name", () => {
    const admin = Symbol.for("admin");
    const token = JWT.encode({ role: admin, scopes: [admin] }, "secret", "HS256");
    expect(JWT.decode(token, "secret", true, { algorithm: "HS256" })[0]).toEqual({
      role: "admin",
      scopes: ["admin"],
    });
  });
});

describe("JWT.encode ES256", () => {
  it("produces a token whose signature verifies against the key", () => {
    const key = OpenSSL.PKey.read(
      readFileSync(join(import.meta.dirname, "fixtures", "keys", "ec256-private.pem"), "utf8"),
    );
    const token = JWT.encode(
      { aud: "https://push.example", exp: 1, sub: "mailto:a@b" },
      key,
      "ES256",
      {
        typ: "JWT",
        alg: "ES256",
      },
    );
    const [header, payload, signature] = token.split(".");
    expect(JSON.parse(new TextDecoder().decode(Base64.urlDecode(header)))).toEqual({
      typ: "JWT",
      alg: "ES256",
    });
    expect(JSON.parse(new TextDecoder().decode(Base64.urlDecode(payload)))).toEqual({
      aud: "https://push.example",
      exp: 1,
      sub: "mailto:a@b",
    });
    const raw = Base64.urlDecode(signature);
    expect(raw).toHaveLength(64);
    expect(
      new Ecdsa("ES256", "sha256").verify({
        data: `${header}.${payload}`,
        signature: raw,
        verificationKey: key,
      }),
    ).toBe(true);
  });

  it("reports a non-UTF-8 payload as an invalid segment encoding", () => {
    const token = new EncodedToken(
      `${Base64.urlEncode('{"alg":"HS256"}')}.${Base64.urlEncode(new Uint8Array([0xff, 0xfe]))}.sig`,
    );
    expect(() => token.unverifiedPayload).toThrow(
      new MalformedTokenError("Invalid segment encoding"),
    );
  });
});

describe("JWT.decode with an async keyfinder", () => {
  it("raises rather than using the promise as the key", () => {
    const token = JWT.encode({ pay: "load" }, "secret", "HS256");
    expect(() =>
      JWT.decode(token, null, true, { algorithm: "HS256" }, () => Promise.resolve("secret")),
    ).toThrow(new ArgumentError("keyfinder must return the key, not a Promise"));
  });

  it("leaves nothing unhandled when the promise rejects", async () => {
    const token = JWT.encode({ pay: "load" }, "secret", "HS256");
    const unhandled = await unhandledRejections(() => {
      expect(() =>
        JWT.decode(token, null, true, { algorithm: "HS256" }, () => Promise.reject(new Error("x"))),
      ).toThrow(new ArgumentError("keyfinder must return the key, not a Promise"));
    });
    expect(unhandled).toEqual([]);
  });

  it("raises for an array of promised keys", () => {
    const token = JWT.encode({ pay: "load" }, "secret", "HS256");
    expect(() =>
      JWT.decode(token, null, true, { algorithm: "HS256" }, () => [Promise.resolve("secret")]),
    ).toThrow(new ArgumentError("keyfinder must return the key, not a Promise"));
  });
});

describe("JWT.decode with an async jwks loader", () => {
  type LoaderOptions = { invalidate?: boolean; kidNotFound?: boolean; kid?: string };

  const now = Math.floor(Date.now() / 1000);
  const claims = { iss: "issuer", aud: "app", sub: "1", exp: now + 3600, nbf: now - 60 };
  const signingKey = OpenSSL.PKey.RSA.generate(2048);
  const jwk = JWK.new(signingKey, { kid: "current" });
  const jwks = { keys: [jwk.export()] };
  const sign = (payload: object = claims, kid = "current", key: unknown = signingKey) =>
    JWT.encode(payload, key, "RS256", { kid });
  const options = {
    algorithms: ["RS256"],
    requiredClaims: ["iss", "aud", "exp", "sub"],
    iss: "issuer",
    verifyIss: true,
    aud: "app",
    verifyAud: true,
    verifyNotBefore: true,
  };
  const decode = (token: string, loader: (options: LoaderOptions) => Promise<unknown>) =>
    JWT.decode(token, null, true, { ...options, jwks: loader });

  it("resolves with the payload and header", async () => {
    const loader = vi.fn(async (_options: LoaderOptions): Promise<unknown> => jwks);
    const decoded = decode(sign(), loader);
    expectTypeOf(decoded).toEqualTypeOf<Promise<[unknown, Record<string, unknown>]>>();
    expect(decoded).toBeInstanceOf(Promise);
    expect(await decoded).toEqual([claims, { alg: "RS256", kid: "current" }]);
    expect(loader.mock.calls).toEqual([[{ kid: "current" }]]);
  });

  it("stays synchronous without verification", () => {
    const loader = vi.fn(async (_options: LoaderOptions): Promise<unknown> => jwks);
    const decoded = JWT.decode(sign(), null, false, { ...options, jwks: loader });
    expectTypeOf(decoded).toEqualTypeOf<[unknown, Record<string, unknown>]>();
    expect(decoded).toEqual([claims, { alg: "RS256", kid: "current" }]);
    expect(loader).not.toHaveBeenCalled();
  });

  it("stays synchronous for a loader that does not return a promise", () => {
    const decoded = JWT.decode(sign(), null, true, { ...options, jwks: () => jwks });
    expectTypeOf(decoded).toEqualTypeOf<[unknown, Record<string, unknown>]>();
    expect(decoded).toEqual([claims, { alg: "RS256", kid: "current" }]);
  });

  it("asks the loader again for an unknown kid and uses the key it finds", async () => {
    const loader = vi.fn(async (opts: LoaderOptions) => (opts.invalidate ? jwks : { keys: [] }));
    expect((await decode(sign(), loader))[0]).toEqual(claims);
    expect(loader.mock.calls).toEqual([
      [{ kid: "current" }],
      [{ invalidate: true, kidNotFound: true, kid: "current" }],
    ]);
  });

  it("waits for the second call when only that one is async", async () => {
    const loader = (opts: LoaderOptions) =>
      opts.invalidate ? Promise.resolve(jwks) : { keys: [] };
    const decoded: unknown = JWT.decode(sign(), null, true, { ...options, jwks: loader });
    expect(decoded).toBeInstanceOf(Promise);
    expect(await decoded).toEqual([claims, { alg: "RS256", kid: "current" }]);
  });

  const stranger = OpenSSL.PKey.RSA.generate(2048);
  const { exp: _exp, ...withoutExp } = claims;

  it.each<[string, () => string, unknown, new () => Error]>([
    ["a bad signature", () => sign(claims, "current", stranger), jwks, VerificationError],
    ["a kid neither call knows", () => sign(claims, "other"), jwks, SignatureError],
    ["an empty key set", () => sign(), { keys: [] }, SignatureError],
    ["a wrong issuer", () => sign({ ...claims, iss: "evil" }), jwks, InvalidIssuerError],
    ["a wrong audience", () => sign({ ...claims, aud: "other" }), jwks, InvalidAudError],
    ["an expired token", () => sign({ ...claims, exp: now - 60 }), jwks, ExpiredSignature],
    ["a token not yet valid", () => sign({ ...claims, nbf: now + 60 }), jwks, ImmatureSignature],
    ["a missing required claim", () => sign(withoutExp), jwks, MissingRequiredClaim],
  ])("rejects %s as the synchronous path raises it", async (_name, token, keys, klass) => {
    const jwt = token();
    let raised: Error | undefined;
    try {
      JWT.decode(jwt, null, true, { ...options, jwks: () => keys });
    } catch (e) {
      raised = e as Error;
    }
    expect(raised).toBeInstanceOf(klass);
    const rejected = await decode(jwt, async () => keys).then(
      () => null,
      (e: Error) => e,
    );
    expect(rejected).toBeInstanceOf(klass);
    expect(rejected!.message).toBe(raised!.message);
  });

  it("refuses a disallowed algorithm before it asks the loader", async () => {
    const loader = vi.fn(async () => jwks);
    const signingInput = [{ alg: "HS256", kid: "current" }, claims]
      .map((part) => Base64.urlEncode(JSON.stringify(part)))
      .join(".");
    const signature = OpenSSL.HMAC.digest("SHA256", signingKey.publicKey.toPem(), signingInput);
    const token = `${signingInput}.${Base64.urlEncode(signature)}`;
    await expect(async () => await decode(token, loader)).rejects.toThrow(
      new IncorrectAlgorithm("Expected a different algorithm"),
    );
    expect(loader).not.toHaveBeenCalled();
  });

  it.each([1, 2])("rejects with the loader's own error on call %i", async (failing) => {
    const error = new Error("key endpoint unreachable");
    let calls = 0;
    const loader = async () => {
      if (++calls === failing) throw error;
      return { keys: [] };
    };
    await expect(decode(sign(), loader)).rejects.toBe(error);
    expect(calls).toBe(failing);
  });

  it.each<[string, () => Promise<unknown>]>([
    ["resolves", async () => jwks],
    ["finds no key", async () => ({ keys: [] })],
    ["rejects", () => Promise.reject(new Error("key endpoint unreachable"))],
  ])(
    "is refused by EncodedToken, with nothing left unhandled when it %s",
    async (_name, loader) => {
      const unhandled = await unhandledRejections(() => {
        expect(() =>
          new EncodedToken(sign()).verifySignatureBang({
            algorithm: "RS256",
            keyFinder: new KeyFinder({ jwks: loader }),
          }),
        ).toThrow(new ArgumentError("key_finder must return the key, not a Promise"));
      });
      expect(unhandled).toEqual([]);
    },
  );
});

async function unhandledRejections(block: () => void): Promise<unknown[]> {
  const reasons: unknown[] = [];
  const warned = vi.spyOn(Warning, "warn").mockReturnValue(null as never);
  const existing = process.listeners("unhandledRejection");
  process.removeAllListeners("unhandledRejection");
  process.on("unhandledRejection", (reason) => reasons.push(reason));
  try {
    block();
    await new Promise((resolve) => setTimeout(resolve, 10));
  } finally {
    process.removeAllListeners("unhandledRejection");
    warned.mockRestore();
    for (const listener of existing) process.on("unhandledRejection", listener);
  }
  return reasons;
}
