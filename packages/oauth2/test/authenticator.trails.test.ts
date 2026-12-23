import { Hash } from "@blazetrails/ruby-compat/hash";
import { describe, expect, it } from "vitest";
import { OAuth2 } from "../lib/oauth2.js";

describe("OAuth2::Authenticator with Hash params", () => {
  const apply = (mode: string, params: object) =>
    Object.fromEntries(
      Object.entries(
        new OAuth2.Authenticator("id", "secret", mode).apply(new Hash().update(params) as never),
      ),
    );

  it("keeps every pair", () => {
    expect(apply("requestBody", { a: "1" })).toEqual({
      client_id: "id",
      client_secret: "secret",
      a: "1",
    });
    expect(apply("tlsClientAuth", { a: "1" })).toEqual({ client_id: "id", a: "1" });
  });

  it("merges the Hash's own headers", () => {
    const params = new OAuth2.Authenticator("id", "secret", "basicAuth").apply(
      new Hash().update({ a: "1", headers: { "X-A": "b" } }) as never,
    ) as unknown as Hash<string, unknown>;
    expect(params.get("a")).toBe("1");
    expect(params.get("headers")).toEqual({
      Authorization: OAuth2.Authenticator.encodeBasicAuth("id", "secret"),
      "X-A": "b",
    });
  });
});
