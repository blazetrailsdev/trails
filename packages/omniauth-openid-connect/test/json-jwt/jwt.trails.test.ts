import { OpenSSL } from "@blazetrails/ruby-compat/openssl";
import { describe, expect, it } from "vitest";
import { JWK, KidNotFound, Set as JWKSet, UnknownAlgorithm } from "../../lib/json-jwt/jwk.js";
import {
  InvalidFormat,
  JsonJWT,
  UnexpectedAlgorithm,
  VerificationFailed,
} from "../../lib/json-jwt/jwt.js";
import { rsaKey, sign, signUnchecked } from "../strategy-test-case.js";

type Params = Record<string, unknown>;

const claims = { iss: "https://op.test", sub: "1" };
const secret = "a-shared-secret-of-enough-length-for-every-hmac-that-is-tested-here!";
const rsa = rsaKey(0);
const ec = (curve: string) => OpenSSL.PKey.EC.generate(curve);
const publicOf = (key: ReturnType<typeof rsaKey>) => key.publicKey;
const segment = (value: unknown) =>
  Buffer.from(typeof value === "string" ? value : JSON.stringify(value)).toString("base64url");
const token = (header: Params, payload: unknown = claims, signature = "") =>
  `${segment(header)}.${segment(payload)}.${signature}`;
const edit = (jwt: string, index: number, value: unknown) =>
  jwt
    .split(".")
    .map((part, i) => (i === index ? segment(value) : part))
    .join(".");
const caught = (block: () => unknown): Error => {
  try {
    block();
  } catch (e) {
    return e as Error;
  }
  throw new Error("nothing was raised");
};

describe("JSON::JWT", () => {
  it.each(["HS256", "HS384", "HS512"])("accepts %s", (alg) => {
    expect(JsonJWT.decode(sign(claims, secret, alg), secret).claims).toEqual(claims);
  });

  it.each(["RS256", "RS384", "RS512", "PS256", "PS384", "PS512"])("accepts %s", (alg) => {
    expect(JsonJWT.decode(sign(claims, rsa, alg), publicOf(rsa)).claims).toEqual(claims);
  });

  it.each([
    ["ES256", "prime256v1"],
    ["ES384", "secp384r1"],
    ["ES512", "secp521r1"],
    ["ES256K", "secp256k1"],
  ])("accepts %s", (alg, curve) => {
    const key = ec(curve);
    expect(JsonJWT.decode(sign(claims, key, alg), key).claims).toEqual(claims);
    expect(JsonJWT.decode(sign(claims, key, alg), new JWK(key)).claims).toEqual(claims);
  });

  it.each([
    { alg: "none" },
    { alg: "None" },
    { alg: "NONE" },
    {},
    { alg: null },
    { alg: "rs256" },
    { alg: "EdDSA" },
    { alg: ["RS256"] },
  ])("rejects the header %j, with and without a signature", (header) => {
    const signature = sign(claims, rsa, "RS256").split(".")[2];
    for (const jwt of [token(header), token(header, claims, signature)]) {
      for (const key of [rsa, secret, "", new JWK(rsa), new JWKSet([rsa]), null]) {
        expect(caught(() => JsonJWT.decode(jwt, key))).toBeInstanceOf(UnexpectedAlgorithm);
      }
    }
  });

  it("rejects an algorithm that is not one of those expected", () => {
    const jwt = JsonJWT.decode(sign(claims, rsa, "RS256"), "skip_verification");
    expect(() => jwt.verifyBang(rsa, ["RS512"])).toThrow(UnexpectedAlgorithm);
    expect(jwt.verifyBang(rsa, ["RS256"])).toBe(true);
  });

  it("rejects an HMAC token signed with the RSA public key", () => {
    const publicKey = publicOf(rsa);
    for (const forged of [publicKey.toPem(), publicKey.toDer()]) {
      const jwt = signUnchecked(claims, forged);
      for (const key of [publicKey, new JWK(publicKey), rsa]) {
        expect(caught(() => JsonJWT.decode(jwt, key))).toBeInstanceOf(VerificationFailed);
      }
      const { kid } = new JWK(publicKey);
      const withKid = signUnchecked(claims, forged, { kid });
      expect(caught(() => JsonJWT.decode(withKid, new JWKSet([publicKey])))).toBeInstanceOf(
        VerificationFailed,
      );
    }
  });

  it("keeps exp, nbf and iat as they were sent", () => {
    const sent = { ...claims, exp: 4102444800.9, iat: "", nbf: "12x" };
    expect(JsonJWT.decode(signUnchecked(sent, secret), secret).claims).toEqual(sent);
  });

  it("rejects an empty HMAC secret and a missing key", () => {
    const { createHmac } = process.getBuiltinModule("node:crypto");
    const input = `${segment({ alg: "HS256" })}.${segment(claims)}`;
    const forged = `${input}.${createHmac("sha256", "").update(input).digest("base64url")}`;
    for (const key of ["", new Uint8Array(), null, undefined]) {
      expect(caught(() => JsonJWT.decode(forged, key))).toBeInstanceOf(VerificationFailed);
    }
  });

  it("rejects an edited token and one signed with another key", () => {
    const jwt = sign(claims, rsa, "RS256");
    const forged = [
      edit(jwt, 1, { ...claims, sub: "2" }),
      edit(jwt, 0, { alg: "RS256", typ: "edited" }),
      sign(claims, rsaKey(1), "RS256"),
      jwt.split(".").slice(0, 2).join(".") + ".",
    ];
    for (const token of forged) {
      expect(caught(() => JsonJWT.decode(token, rsa))).toBeInstanceOf(VerificationFailed);
    }
    const hmac = sign(claims, secret, "HS256");
    expect(caught(() => JsonJWT.decode(edit(hmac, 1, { sub: "2" }), secret))).toBeInstanceOf(
      VerificationFailed,
    );
  });

  it.each([
    "a.b",
    "a.b.c.d.e",
    "",
    null,
    undefined,
    42,
    { a: 1 },
    "!.b.c",
    "YQ.YQ.YQ",
    `${segment([])}.${segment([])}.YQ`,
    `${segment({ alg: "RS256" })}.${segment("null")}.YQ`,
    `${segment({ alg: "RS256" })}.${segment(claims)}.!!!`,
  ])("raises InvalidFormat for %j", (jwt) => {
    expect(caught(() => JsonJWT.decode(jwt, rsa))).toBeInstanceOf(InvalidFormat);
    expect(caught(() => JsonJWT.decode(jwt, "skip_verification"))).toBeInstanceOf(InvalidFormat);
  });
});

describe("JSON::JWK::Set", () => {
  const signed = (key: unknown, header: Params = {}, alg = "RS256") =>
    sign(claims, key, alg, header);

  it("picks the key the kid names", () => {
    const set = new JWKSet([
      { ...new JWK(rsaKey(1)).params, kid: "other" },
      { ...new JWK(rsa).params, kid: "current" },
    ]);
    expect(JsonJWT.decode(signed(rsa, { kid: "current" }), set).claims).toEqual(claims);
    expect(() => JsonJWT.decode(signed(rsa, { kid: "other" }), set)).toThrow(VerificationFailed);
    expect(() => JsonJWT.decode(signed(rsa, { kid: "gone" }), set)).toThrow(KidNotFound);
    expect(() => JsonJWT.decode(signed(rsa), set)).toThrow(KidNotFound);
  });

  it("finds a key without a kid by its RFC 7638 thumbprint", () => {
    const jwk = new JWK({
      kty: "RSA",
      n: "0vx7agoebGcQSuuPiLJXZptN9nndrQmbXEps2aiAFbWhM78LhWx4cbbfAAtVT86zwu1RK7aPFFxuhDR1L6tSoc_BJECPebWKRXjBZCiFV4n3oknjhMstn64tZ_2W-5JsGY4Hc5n9yBXArwl93lqt7_RN5w6Cf0h4QyQ5v-65YGjQR0_FDW2QvzqY368QQMicAtaSqzs8KJZgnYb9c7d0zgdAZHzu6qMQvRL5hajrn1n91CbOpbISD08qNLyrdkt-bFTWhAI4vMQFh6WeZu0fM4lFd2NcRwr3XPksINHaQ-G_xBniIqbw0Ls1jF44-csFCur-kEgU8awapJzKnqDKgw",
      e: "AQAB",
    });
    expect(jwk.kid).toBe("NzbLsXh8uDCcd-6MNwXF4W_7noWXFZAfHkxZsRGC9Xs");

    const { kid, ...withoutKid } = new JWK(rsa).params;
    expect(JsonJWT.decode(signed(rsa, { kid }), new JWKSet([withoutKid])).claims).toEqual(claims);
  });

  it("works when it mixes key types and holds one it cannot read", () => {
    const ecKey = ec("prime256v1");
    const set = new JWKSet([
      { kty: "OKP", crv: "Ed25519", x: "11qYAYKxCrfVS_7TyWQHOg7hcvPapiMlrwIaaPcHURo", kid: "ed" },
      { kty: "RSA", kid: "broken" },
      { ...new JWK(ecKey).params, kid: "ec" },
      { ...new JWK(rsa).params, kid: "rsa" },
    ]);
    expect(JsonJWT.decode(signed(rsa, { kid: "rsa" }), set).claims).toEqual(claims);
    expect(JsonJWT.decode(signed(ecKey, { kid: "ec" }, "ES256"), set).claims).toEqual(claims);
    expect(() => JsonJWT.decode(signed(rsa, { kid: "ed" }), set)).toThrow(UnknownAlgorithm);
    expect(() => JsonJWT.decode(signed(rsa, { kid: "broken" }), set)).toThrow(UnknownAlgorithm);
    expect(() => JsonJWT.decode(signed(rsa, { kid: "ec" }), set)).toThrow(UnexpectedAlgorithm);
  });

  it("is empty for a document without keys", () => {
    for (const keys of [null, undefined, "x", {}]) {
      expect(() => JsonJWT.decode(signed(rsa, { kid: "a" }), new JWKSet(keys))).toThrow(
        KidNotFound,
      );
    }
  });
});
