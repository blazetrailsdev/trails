import { readFileSync } from "node:fs";
import { join } from "node:path";
import { OpenSSL } from "@blazetrails/ruby-compat/openssl";
import { describe, expect, it } from "vitest";
import { Base64, Ecdsa, JWT } from "../lib/jwt.js";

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
    expect(JSON.parse(Base64.urlDecode(header))).toEqual({ typ: "JWT", alg: "ES256" });
    expect(JSON.parse(Base64.urlDecode(payload))).toEqual({
      aud: "https://push.example",
      exp: 1,
      sub: "mailto:a@b",
    });
    const raw = Uint8Array.from(Base64.urlDecode(signature), (c) => c.charCodeAt(0));
    expect(raw).toHaveLength(64);
    expect(
      new Ecdsa("ES256", "sha256").verify({
        data: `${header}.${payload}`,
        signature: raw,
        verificationKey: key,
      }),
    ).toBe(true);
  });
});
