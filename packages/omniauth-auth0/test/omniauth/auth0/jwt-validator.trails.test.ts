import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { Time } from "@blazetrails/date";
import { DecodeError, JWT, VerificationError } from "@blazetrails/jwt";
import { Base64 } from "@blazetrails/ruby-compat/base64";
import { Errno } from "@blazetrails/ruby-compat/errno";
import { JSON as RbJSON } from "@blazetrails/ruby-compat/json";
import { OpenSSL } from "@blazetrails/ruby-compat/openssl";
import { StandardError } from "@blazetrails/ruby-compat/standard-error";
import { TypeError as RbTypeError } from "@blazetrails/ruby-compat/type-error";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { JWTValidator, TokenValidationError } from "../../../lib/omniauth-auth0.js";
import { makeJwks, makeRs256Token, validJwksKid } from "../../support/jwks.js";

const clientId = "CLIENT_ID";
const clientSecret = "CLIENT_SECRET";
const key = OpenSSL.PKey.RSA.generate(2048);
const otherKey = OpenSSL.PKey.RSA.generate(2048);
const jwks = makeJwks(key);

describe("OmniAuth::Auth0::JWTValidator", () => {
  let server: Server;
  let site: string;
  let reply: { status: number; body: string };
  let paths: string[];
  let validator: JWTValidator;

  beforeEach(async () => {
    reply = { status: 200, body: JSON.stringify(jwks) };
    paths = [];
    server = createServer((req, res) => {
      paths.push(req.url!);
      res.writeHead(reply.status);
      res.end(reply.body);
    });
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    site = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    validator = new JWTValidator({ domain: site, clientId, clientSecret });
  });

  afterEach(() => new Promise<void>((resolve) => void server.close(() => resolve())));

  const claims = (overrides: object = {}) => ({
    iss: `${site}/`,
    sub: "sub",
    aud: clientId,
    exp: Time.now().toI() + 60,
    iat: Time.now().toI(),
    ...overrides,
  });
  const segment = (value: object) =>
    Base64.urlsafeEncode64(JSON.stringify(value), { padding: false });
  const hs256 = (
    overrides: object = {},
    secret: string | Uint8Array = clientSecret,
    header: object = {},
  ) => {
    const input = `${segment({ alg: "HS256", ...header })}.${segment(claims(overrides))}`;
    const signature = OpenSSL.HMAC.digest(OpenSSL.Digest.SHA256.new(), secret, input);
    return `${input}.${Base64.urlsafeEncode64(signature, { padding: false })}`;
  };
  const fails = (jwt: string, message: string, params: object = {}) =>
    expect(validator.verify(jwt, params)).rejects.toThrow(new TokenValidationError(message));

  const refuses = async (jwt: string, error: unknown) => {
    await expect(validator.decode(jwt)).rejects.toThrow(error);
    await expect(validator.verifySignature(jwt)).rejects.toThrow(error);
    await expect(validator.verify(jwt)).rejects.toThrow(error);
  };

  it("fetches the key set once from the domain and accepts a token it signs", async () => {
    const token = makeRs256Token(claims(), key);
    expect((await validator.verify(token)).sub).toBe("sub");
    expect((await validator.decode(token))[1]).toMatchObject({ alg: "RS256", kid: validJwksKid });
    expect(paths).toEqual(["/.well-known/jwks.json"]);
  });

  describe("signature", () => {
    it("refuses an RS256 token another key signed under the same kid", async () => {
      await refuses(makeRs256Token(claims(), otherKey), VerificationError);
    });

    it("refuses a payload changed after signing", async () => {
      for (const token of [makeRs256Token(claims(), key), hs256()]) {
        const [head, , signature] = token.split(".");
        const forged = [head, segment(claims({ sub: "admin" })), signature].join(".");
        await refuses(forged, new VerificationError("Signature verification failed"));
      }
    });

    it("refuses an unknown kid, and a token without one", async () => {
      await refuses(
        makeRs256Token(claims(), key, "other"),
        new TokenValidationError("Could not find a public key for Key ID (kid) 'other'"),
      );
      await refuses(
        JWT.encode(claims(), key, "RS256"),
        new TokenValidationError("Could not find a public key for Key ID (kid) ''"),
      );
    });

    it("refuses every alg but RS256 and HS256", async () => {
      const unsupported = (alg: string) =>
        new TokenValidationError(
          `Signature algorithm of ${alg} is not supported. Expected the ID token to be signed with RS256 or HS256`,
        );
      await refuses(
        JWT.encode(claims(), key, "RS512", { kid: validJwksKid }),
        unsupported("RS512"),
      );
      for (const alg of ["none", "None", "rs256"]) {
        const token = [segment({ alg, kid: validJwksKid }), segment(claims()), "c2ln"].join(".");
        await refuses(token, unsupported(alg));
      }
      await refuses([segment({}), segment(claims()), "c2ln"].join("."), unsupported(""));
      const unsigned = JWT.encode(claims(), null, "none");
      await expect(validator.decode(unsigned)).rejects.toThrow(unsupported("none"));
      await fails(unsigned, "ID token could not be decoded");
    });

    it("refuses an HS256 token signed with the RSA public key as the secret", async () => {
      const publicKey = key.publicKey as unknown as { toPem(): string; toDer(): Uint8Array };
      for (const secret of [publicKey.toPem(), publicKey.toDer()]) {
        const token = hs256({}, secret, { kid: validJwksKid });
        await refuses(token, VerificationError);
      }
    });

    it("refuses an HS256 token when there is no client secret", async () => {
      for (const clientSecret of [null, ""]) {
        validator = new JWTValidator({ domain: site, clientId, clientSecret });
        await refuses(hs256({}, ""), DecodeError);
      }
    });

    it("checks the signature before any claim", async () => {
      const token = JWT.encode({}, "bad_secret", "HS256");
      await expect(validator.verify(token)).rejects.toThrow(VerificationError);
    });
  });

  describe("key set", () => {
    const token = () => makeRs256Token(claims(), key);

    it("raises when it cannot be reached", async () => {
      const domain = "http://127.0.0.1:1";
      validator = new JWTValidator({ domain, clientId, clientSecret });
      await refuses(token(), Errno.ECONNREFUSED);
    });

    it("raises when it is not JSON", async () => {
      reply = { status: 500, body: "<h1>Internal Server Error</h1>" };
      await refuses(token(), RbJSON.ParserError);
      reply = { status: 200, body: "" };
      await refuses(token(), RbJSON.ParserError);
    });

    it.each([
      "{}",
      "[]",
      "null",
      '"keys"',
      '{"keys":[]}',
      '{"keys":{"kid":1}}',
      '{"keys":[null]}',
      `{"keys":[{"kid":"${validJwksKid}"}]}`,
      `{"keys":[{"kid":"${validJwksKid}","x5c":[]}]}`,
      `{"keys":[{"kid":"${validJwksKid}","x5c":["bm90IGEgY2VydA=="]}]}`,
    ])("raises for %s", async (body) => {
      reply = { status: 200, body };
      await refuses(token(), Error);
    });
  });

  describe("claims", () => {
    it("compares iss with the issuer option when there is one", async () => {
      const issuer = "https://issuer.example";
      validator = new JWTValidator({ domain: site, issuer, clientId, clientSecret });
      expect((await validator.verify(hs256({ iss: `${issuer}/` }))).sub).toBe("sub");
      await fails(
        hs256(),
        `Issuer (iss) claim mismatch in the ID token, expected (${issuer}/), found (${site}/)`,
      );
    });

    it("compares iss with its trailing slash", async () => {
      await fails(
        hs256({ iss: site }),
        `Issuer (iss) claim mismatch in the ID token, expected (${site}/), found (${site})`,
      );
    });

    it("refuses an aud array that does not name the client", async () => {
      await fails(
        hs256({ aud: ["a", "b"], azp: clientId }),
        "Audience (aud) claim mismatch in the ID token; expected CLIENT_ID but was not one of a, b",
      );
      expect((await validator.verify(hs256({ aud: [clientId] }))).aud).toEqual([clientId]);
    });

    it.each([
      ["sub", 1, "Subject (sub) claim must be a string present in the ID token"],
      [
        "aud",
        1,
        "Audience (aud) claim must be a string or array of strings present in the ID token",
      ],
      ["exp", "9999999999", "Expiration time (exp) claim must be a number present in the ID token"],
      ["exp", 1.5, "Expiration time (exp) claim must be a number present in the ID token"],
      ["iat", null, "Issued At (iat) claim must be a number present in the ID token"],
    ])("refuses %s when it is %j", async (claim, value, message) => {
      await fails(hs256({ [claim]: value }), message);
    });

    it("uses the leeway given, zero included", async () => {
      const token = hs256({ exp: Time.now().toI() - 5 });
      expect((await validator.verify(token)).sub).toBe("sub");
      await expect(validator.verify(token, { leeway: 0 })).rejects.toThrow(/after expiration time/);
      expect((await validator.verify(token, { leeway: 10 })).sub).toBe("sub");
    });

    it("checks auth_time for a max_age of zero", async () => {
      await fails(
        hs256(),
        "Authentication Time (auth_time) claim must be a number present in the ID token when Max Age (max_age) is specified",
        { max_age: 0 },
      );
    });

    it("raises for a max_age or a leeway that is a String", async () => {
      const token = hs256({ auth_time: 1 });
      await expect(validator.verify(token, { max_age: "60" })).rejects.toThrow(RbTypeError);
      await expect(validator.verify(token, { leeway: "60" })).rejects.toThrow(RbTypeError);
    });

    it("compares an org_ value with org_id only, and any other with org_name only", async () => {
      await fails(
        hs256({ org_name: "org_1" }),
        "Organization Id (org_id) claim must be a string present in the ID token",
        { organization: "org_1" },
      );
      await fails(
        hs256({ org_id: "acme" }),
        "Organization Name (org_name) claim must be a string present in the ID token",
        { organization: "acme" },
      );
      await fails(
        hs256(),
        "Organization Name (org_name) claim must be a string present in the ID token",
        { organization: "" },
      );
    });

    it("checks them in the gem's order", async () => {
      const params = { nonce: "n", max_age: 0, leeway: 0, organization: "org_1" };
      const good: Record<string, unknown> = {
        iss: `${site}/`,
        sub: "sub",
        aud: [clientId, "other"],
        exp: Time.now().toI() + 60,
        iat: 1,
        nonce: "n",
        azp: clientId,
        auth_time: Time.now().toI() + 60,
        org_id: "org_1",
      };
      const token: Record<string, unknown> = {};
      for (const [claim, value] of Object.entries(good)) {
        await expect(
          validator.verify(JWT.encode(token, clientSecret, "HS256"), params),
        ).rejects.toThrow(`(${claim}) claim`);
        token[claim] = value;
      }
      expect(await validator.verify(JWT.encode(token, clientSecret, "HS256"), params)).toEqual(
        good,
      );
    });
  });

  it("raises an error that carries its message as the reason", async () => {
    const error = await validator.verify(null).catch((e: unknown) => e as TokenValidationError);
    expect(error).toBeInstanceOf(TokenValidationError);
    expect(error).toBeInstanceOf(StandardError);
    expect((error as TokenValidationError).errorReason).toBe("ID token is required but missing");
  });
});
