import { readFileSync } from "node:fs";
import { beforeEach, describe, expect, it } from "vitest";
import { SignedRequest } from "../lib/omniauth/facebook/signed-request.js";

const fixture = (name: string): string =>
  readFileSync(new URL(`./fixtures/${name}`, import.meta.url), "utf8");

describe("SignedRequestTest", () => {
  let value: string;
  let secret: string;
  let expectedPayload: unknown;

  beforeEach(() => {
    value = fixture("signed_request.txt").trim();
    secret = "897z956a2z7zzzzz5783z458zz3z7556";
    expectedPayload = JSON.parse(fixture("payload.json"));
  });

  it("signed request payload", () => {
    const signedRequest = new SignedRequest(value, secret);
    expect(signedRequest.payload()).toEqual(expectedPayload);
  });

  it("signed request parse", () => {
    const payload = SignedRequest.parse(value, secret);
    expect(payload).toEqual(expectedPayload);
  });
});
