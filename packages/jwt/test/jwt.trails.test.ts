import { readFileSync } from "node:fs";
import { join } from "node:path";
import { OpenSSL } from "@blazetrails/ruby-compat/openssl";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { describe, expect, it } from "vitest";
import { Base64, Ecdsa, EncodedToken, JWT, MalformedTokenError } from "../lib/jwt.js";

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

  it("raises for an array of promised keys", () => {
    const token = JWT.encode({ pay: "load" }, "secret", "HS256");
    expect(() =>
      JWT.decode(token, null, true, { algorithm: "HS256" }, () => [Promise.resolve("secret")]),
    ).toThrow(new ArgumentError("keyfinder must return the key, not a Promise"));
  });
});
